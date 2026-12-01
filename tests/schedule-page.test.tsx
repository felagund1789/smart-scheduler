import test, { afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { makeSlots, type Config, type Schedule, type Store } from "../lib/scheduler";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, self: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, getComputedStyle: dom.window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(dom.window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
Object.assign(globalThis, { ResizeObserver: (dom.window as unknown as { ResizeObserver: unknown }).ResizeObserver });

const config: Config = {
  qualifications: [],
  shifts: [{ id: "s1", name: "Morning", start: "06:00" }],
  employees: [{ id: "e1", name: "Alex", qualifications: [], unavailableShifts: [] }],
  positions: [{ id: "p1", name: "Desk", qualifications: [], shifts: [{ shiftId: "s1", days: [0, 1, 2, 3, 4] }] }],
};
function savedSchedule(month: string): Schedule {
  return { month, config, assignments: Object.fromEntries(makeSlots(config, month).map(slot => [slot.id, "e1"])) };
}

let render: typeof import("@testing-library/react").render;
let cleanup: typeof import("@testing-library/react").cleanup;
let screen: typeof import("@testing-library/react").screen;
let within: typeof import("@testing-library/react").within;
let act: typeof import("@testing-library/react").act;
let userEvent: typeof import("@testing-library/user-event").default;
let SchedulerApp: typeof import("../app/scheduler-app").default;
let Provider: typeof import("../app/provider").Provider;

before(async () => {
  ({ render, cleanup, screen, within, act } = await import("@testing-library/react"));
  userEvent = (await import("@testing-library/user-event")).default;
  ({ default: SchedulerApp } = await import("../app/scheduler-app"));
  ({ Provider } = await import("../app/provider"));
});
afterEach(() => {
  cleanup();
  dom.window.localStorage.clear();
});

test("calendar browses empty and saved months, including year boundaries and unsaved edits", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  const store: Store = { version: 1, config, schedules: [savedSchedule("2026-11"), savedSchedule("2027-01")] };
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify(store));
  let confirm = false;
  context.mock.method(dom.window, "confirm", () => confirm);
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);

  assert.ok(screen.getByRole("heading", { name: "December 2026" }));
  assert.ok(screen.getByText("No schedule saved for this month."));
  assert.equal(document.querySelector('time[datetime="2026-12-01"]')?.textContent, "1");
  assert.equal(document.querySelector('time[datetime="2026-12-10"]')?.textContent, "10");
  assert.equal(document.querySelector('time[datetime="2026-12-01"]')?.getAttribute("aria-label"), "2026-12-01");
  assert.ok(screen.getByText("Schedule for December 2026 (including adjacent days in full weeks)"));
  assert.ok(document.querySelector('time[datetime="2026-11-30"]')?.closest("td")?.classList.contains("outside-month"));
  assert.ok(!document.querySelector('time[datetime="2026-12-05"]')?.closest("td")?.classList.contains("outside-month"));
  assert.equal(document.querySelectorAll(".calendar .weekend").length, 0);
  assert.equal(within(screen.getByRole("region", { name: "Schedule calendar" })).queryAllByRole("combobox").length, 0);
  assert.equal((screen.getByRole("button", { name: "Generate schedule" }) as HTMLButtonElement).disabled, false);

  await user.click(screen.getByRole("button", { name: "Previous month" }));
  assert.ok(screen.getByRole("heading", { name: "November 2026" }));
  assert.equal((screen.getByRole("button", { name: "Regenerate schedule" }) as HTMLButtonElement).disabled, true);
  assert.ok(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox").length > 0);

  const assignment = within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox")[0];
  await user.selectOptions(assignment, "");
  await user.click(screen.getByRole("button", { name: "Next month" }));
  assert.ok(screen.getByRole("heading", { name: "November 2026" }));
  assert.equal((assignment as HTMLSelectElement).value, "");
  confirm = true;
  await user.click(screen.getByRole("button", { name: "Next month" }));
  assert.ok(screen.getByRole("heading", { name: "December 2026" }));
  await user.click(screen.getByRole("button", { name: "Next month" }));
  assert.ok(screen.getByRole("heading", { name: "January 2027" }));
  assert.equal((screen.getByRole("button", { name: "Regenerate schedule" }) as HTMLButtonElement).disabled, false);
  assert.ok(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox").length > 0);
});

test("deleting a saved schedule leaves its month visible as an empty calendar", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [savedSchedule("2026-12")] }));
  context.mock.method(dom.window, "confirm", () => true);
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.click(screen.getByRole("button", { name: "Delete schedule" }));
  assert.ok(screen.getByRole("heading", { name: "December 2026" }));
  assert.ok(screen.getByText("No schedule saved for this month."));
  assert.equal(within(screen.getByRole("region", { name: "Schedule calendar" })).queryAllByRole("combobox").length, 0);
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem("smart-scheduler-v1")!).schedules, []);
});

test("generates and displays the selected future month", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [] }));
  let posted: { model: { slots: { date: string }[] } } | undefined;
  class FakeWorker {
    static instances: FakeWorker[] = [];
    onmessage?: (event: { data: { status: string; assignments: Record<string, string> } }) => void;
    constructor() { FakeWorker.instances.push(this); }
    postMessage(data: { model: { slots: { date: string }[] } }) { posted = data; }
    terminate() {}
  }
  const originalWorker = globalThis.Worker;
  Object.defineProperty(globalThis, "Worker", { value: FakeWorker, configurable: true, writable: true });
  try {
    const user = userEvent.setup();
    render(<Provider><SchedulerApp page="schedule" /></Provider>);
    await user.click(screen.getByRole("button", { name: "Next month" }));
    await user.click(screen.getByRole("button", { name: "Generate schedule" }));
    assert.ok(posted?.model.slots.some(slot => slot.date.startsWith("2027-01-")));
    const worker = FakeWorker.instances[0];
    assert.ok(worker?.onmessage);
    await act(async () => worker?.onmessage?.({ data: { status: "success", assignments: savedSchedule("2027-01").assignments } }));
    assert.ok(screen.getByRole("heading", { name: "January 2027" }));
    assert.ok(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox").length > 0);
    assert.equal(JSON.parse(dom.window.localStorage.getItem("smart-scheduler-v1")!).schedules[0].month, "2027-01");
  } finally {
    Object.defineProperty(globalThis, "Worker", { value: originalWorker, configurable: true, writable: true });
  }
});

test("rejects generation if the selected month becomes past while the page is open", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [] }));
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  context.mock.timers.setTime(new Date(2027, 0, 1, 12).getTime());
  await user.click(screen.getByRole("button", { name: "Generate schedule" }));
  assert.ok(screen.getByText("Schedules cannot be generated for past months."));
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem("smart-scheduler-v1")!).schedules, []);
});

test("shows structured schedule validation errors when saving invalid edits", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [savedSchedule("2026-12")] }));
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.selectOptions(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox")[0], "");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  assert.ok(screen.getByText("Changes were not saved. Fix these violations:"));
  assert.match(screen.getByRole("status").textContent!, /a shift is unassigned/);
});

test("language selector updates navigation and persists the selection across reloads", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.click(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }));
  assert.equal(document.documentElement.lang, "el");
  assert.equal(dom.window.localStorage.getItem("smart-scheduler-locale"), "el");
  assert.ok(screen.getByRole("link", { name: "Πρόγραμμα" }));
  assert.equal(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }).getAttribute("aria-pressed"), "true");
  unmount();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  assert.equal(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }).getAttribute("aria-pressed"), "true");
  await user.click(screen.getByRole("button", { name: "🇬🇧 English" }));
  assert.equal(document.documentElement.lang, "en");
  assert.equal(dom.window.localStorage.getItem("smart-scheduler-locale"), "en");
  assert.ok(screen.getByRole("link", { name: "Schedule" }));
});

test("page content and calendar render in Greek", async () => {
  dom.window.localStorage.setItem("smart-scheduler-locale", "el");
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  assert.ok(await screen.findByRole("button", { name: "Δημιουργία προγράμματος" }));
  assert.ok(screen.getByRole("region", { name: "Ημερολόγιο προγράμματος" }));
  assert.ok(screen.getByText("Δευ"));
  assert.ok(screen.getByText("Δεν υπάρχει αποθηκευμένο πρόγραμμα για αυτόν τον μήνα."));
});

test("shows structured solver shortfalls and errors", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [] }));
  class FakeWorker {
    static instances: FakeWorker[] = [];
    onmessage?: (event: { data: unknown }) => void;
    constructor() { FakeWorker.instances.push(this); }
    postMessage() {}
    terminate() {}
  }
  const originalWorker = globalThis.Worker;
  Object.defineProperty(globalThis, "Worker", { value: FakeWorker, configurable: true, writable: true });
  try {
    const user = userEvent.setup();
    render(<Provider><SchedulerApp page="schedule" /></Provider>);
    await user.click(screen.getByRole("button", { name: "Generate schedule" }));
    await act(async () => FakeWorker.instances[0].onmessage?.({ data: {
      status: "infeasible",
      shortfalls: [{ label: { key: "uncovered", params: { date: "2026-12-01", position: "Desk", shift: "Morning" } }, amount: 1 }],
    } }));
    assert.ok(screen.getByText("2026-12-01: uncovered Desk / Morning: 1"));
    await user.click(screen.getByRole("button", { name: "Generate schedule" }));
    await act(async () => FakeWorker.instances[1].onmessage?.({ data: {
      status: "error", message: { key: "solverStopped", params: { status: "Time limit" } },
    } }));
    assert.match(screen.getByRole("status").textContent!, /solver stopped with status: Time limit/);
  } finally {
    Object.defineProperty(globalThis, "Worker", { value: originalWorker, configurable: true, writable: true });
  }
});
