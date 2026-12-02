import test, { afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { makeSlots, type Config, type Schedule, type Store } from "../lib/scheduler";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, self: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, getComputedStyle: dom.window.getComputedStyle, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true });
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
let PrintSchedule: typeof import("../app/print-schedule").PrintSchedule;
let Provider: typeof import("../app/provider").Provider;

before(async () => {
  ({ render, cleanup, screen, within, act } = await import("@testing-library/react"));
  userEvent = (await import("@testing-library/user-event")).default;
  ({ default: SchedulerApp } = await import("../app/scheduler-app"));
  ({ PrintSchedule } = await import("../app/print-schedule"));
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

test("prints the whole snapshot or one employee, including unsaved edits", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  const snapshot: Config = {
    ...config,
    employees: [...config.employees, { id: "e2", name: "Blair", qualifications: [], unavailableShifts: [] }],
    positions: [...config.positions, { ...config.positions[0], id: "p2", name: "Kitchen" }],
  };
  const slots = makeSlots(snapshot, "2026-12");
  const schedule: Schedule = { month: "2026-12", config: snapshot, assignments: Object.fromEntries(slots.map(slot => [slot.id, slot.positionId === "p1" ? "e1" : "e2"])) };
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [schedule] }));
  let printCalls = 0;
  context.mock.method(dom.window, "print", () => { printCalls++; });
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);

  const selector = screen.getByRole("combobox", { name: "Print for" });
  assert.deepEqual(Array.from((selector as HTMLSelectElement).options, option => option.text), ["All employees", "Alex", "Blair"]);
  const printout = document.querySelector(".print-schedule")!;
  assert.match(printout.querySelector("style")!.textContent!, /@page\s*\{\s*size:\s*landscape/);
  assert.equal(printout.querySelectorAll("thead th").length, 7);
  assert.deepEqual(Array.from(printout.querySelectorAll("thead th"), th => th.textContent), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(printout.querySelectorAll("tbody tr").length, 5);
  assert.ok(Array.from(printout.querySelectorAll("tbody tr")).every(row => row.querySelectorAll("td").length === 7));
  assert.ok(printout.querySelector('time[datetime="2026-11-30"]')?.closest("td")?.classList.contains("outside-month"));
  assert.equal(printout.querySelector(".print-legend")?.textContent, "Shifts: Morning: 06:00");
  const firstDay = printout.querySelector('time[datetime="2026-11-30"]')!.closest("td")!;
  assert.deepEqual(Array.from(firstDay.querySelectorAll(".print-position"), position => position.textContent), ["DeskAlex (Morning)", "KitchenBlair (Morning)"]);
  assert.doesNotMatch(firstDay.textContent!, /06:00/);
  assert.equal(printout.querySelector('time[datetime="2026-12-05"]')?.closest("td")?.querySelectorAll(".print-position").length, 0);
  await user.click(screen.getByRole("button", { name: "Print schedule" }));
  assert.equal(printCalls, 1);

  await user.selectOptions(selector, "e2");
  assert.equal(printout.querySelectorAll("tbody tr").length, 5);
  assert.doesNotMatch(firstDay.textContent!, /Alex|Blair|Desk/);
  assert.equal(firstDay.querySelector(".print-position")?.textContent, "KitchenMorning");
  assert.match(printout.textContent!, /Blair/);
  assert.match(printout.textContent!, /Kitchen/);
  await user.selectOptions(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox")[0], "e2");
  assert.deepEqual(Array.from(firstDay.querySelectorAll(".print-position"), position => position.textContent), ["DeskMorning", "KitchenMorning"]);
  assert.match(printout.textContent!, /Includes unsaved changes/);
  await user.selectOptions(selector, "");
  await user.selectOptions(within(screen.getByRole("region", { name: "Schedule calendar" })).getAllByRole("combobox")[0], "");
  assert.match(firstDay.textContent!, /Unassigned \(Morning\)/);
  await user.click(screen.getByRole("button", { name: "Print schedule" }));
  assert.equal(printCalls, 2);
});

test("print calendar groups ordered shifts by position and retains empty six-week months", () => {
  const snapshot: Config = {
    ...config,
    shifts: [{ id: "s2", name: "Evening", start: "14:00" }, ...config.shifts],
    employees: [...config.employees, { id: "e2", name: "Blair", qualifications: [], unavailableShifts: [] }],
    positions: [{ ...config.positions[0], shifts: [{ shiftId: "s2", days: [0] }, { shiftId: "s1", days: [0] }] }],
  };
  const schedule: Schedule = { month: "2026-03", config: snapshot, assignments: { "2026-02-23|p1|s1": "e1", "2026-02-23|p1|s2": "e2" } };
  const { rerender } = render(<Provider><PrintSchedule schedule={schedule} assignments={schedule.assignments} employeeId="" hasDraft={false} /></Provider>);
  const printout = document.querySelector(".print-schedule")!;
  assert.equal(printout.querySelectorAll("tbody tr").length, 6);
  assert.equal(printout.querySelectorAll("tbody td").length, 42);
  assert.equal(printout.querySelector(".print-legend")?.textContent, "Shifts: Evening: 14:00Morning: 06:00");
  const firstDay = printout.querySelector('time[datetime="2026-02-23"]')!.closest("td")!;
  assert.deepEqual(Array.from(firstDay.querySelectorAll(".print-position > div"), row => row.textContent), ["Alex (Morning)", "Blair (Evening)"]);
  rerender(<Provider><PrintSchedule schedule={schedule} assignments={{}} employeeId="e2" hasDraft={false} /></Provider>);
  assert.equal(printout.querySelectorAll("tbody td").length, 42);
  assert.equal(printout.querySelectorAll(".print-position").length, 0);
});

test("print controls follow the selected month and locale", async context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 15, 12) });
  dom.window.localStorage.setItem("smart-scheduler-locale", "el");
  dom.window.localStorage.setItem("smart-scheduler-v1", JSON.stringify({ version: 1, config, schedules: [savedSchedule("2026-12")] }));
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  assert.ok(screen.getByRole("option", { name: "Όλοι οι εργαζόμενοι" }));
  assert.ok(screen.getByRole("button", { name: "Εκτύπωση προγράμματος" }));
  assert.equal(document.querySelector(".print-schedule thead th")?.textContent, "Δευ");
  assert.match(document.querySelector(".print-legend")!.textContent!, /Βάρδιες:/);
  await user.selectOptions(screen.getByRole("combobox", { name: "Εκτύπωση για" }), "e1");
  await user.click(screen.getByRole("button", { name: "Επόμενος μήνας" }));
  assert.equal(screen.queryByRole("button", { name: "Εκτύπωση προγράμματος" }), null);
  assert.equal(document.querySelector(".print-schedule"), null);
  await user.click(screen.getByRole("button", { name: "Προηγούμενος μήνας" }));
  assert.equal((screen.getByRole("combobox", { name: "Εκτύπωση για" }) as HTMLSelectElement).value, "");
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
  dom.window.localStorage.setItem("smart-scheduler-locale", "en");
  const user = userEvent.setup();
  const { unmount } = render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  await user.click(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }));
  assert.equal(document.documentElement.lang, "el");
  assert.equal(dom.window.localStorage.getItem("smart-scheduler-locale"), "el");
  assert.ok(screen.getByRole("link", { name: "Πρόγραμμα" }));
  assert.equal(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }).getAttribute("aria-pressed"), "true");
  unmount();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.click(screen.getByRole("button", { name: "Άνοιγμα πλοήγησης" }));
  assert.equal(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }).getAttribute("aria-pressed"), "true");
  await user.click(screen.getByRole("button", { name: "🇬🇧 English" }));
  assert.equal(document.documentElement.lang, "en");
  assert.equal(dom.window.localStorage.getItem("smart-scheduler-locale"), "en");
  assert.ok(screen.getByRole("link", { name: "Schedule" }));
});

test("help page gives setup guidance in English and Greek", async () => {
  dom.window.localStorage.setItem("smart-scheduler-locale", "en");
  const { unmount } = render(<Provider><SchedulerApp page="help" /></Provider>);

  assert.ok(screen.getByRole("heading", { name: "How to use Smart Scheduler" }));
  assert.ok(screen.getByText(/exactly five shifts in each Monday–Sunday week/));

  unmount();
  dom.window.localStorage.setItem("smart-scheduler-locale", "el");
  render(<Provider><SchedulerApp page="help" /></Provider>);
  assert.ok(await screen.findByRole("heading", { name: "Πώς να χρησιμοποιήσετε το Smart Scheduler" }));
  assert.ok(screen.getByText(/ακριβώς πέντε βάρδιες σε κάθε εβδομάδα Δευτέρας–Κυριακής/));
});

test("palette picker updates the page and persists across reloads and languages", async () => {
  dom.window.localStorage.setItem("smart-scheduler-locale", "en");
  const user = userEvent.setup();
  const { unmount } = render(<Provider><SchedulerApp page="schedule" /></Provider>);
  assert.equal(document.documentElement.dataset.palette, "blue");
  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  const picker = screen.getByRole("combobox", { name: "Color palette" });
  assert.deepEqual(Array.from((picker as HTMLSelectElement).options, option => option.value), ["blue", "forest", "plum", "terracotta"]);
  for (const palette of ["forest", "plum", "terracotta", "blue", "forest", "lime", "sunset"]) {
    await user.selectOptions(picker, palette);
    assert.equal(document.documentElement.dataset.palette, palette);
    assert.equal(dom.window.localStorage.getItem("smart-scheduler-palette"), palette);
  }
  await user.click(screen.getByRole("button", { name: "🇬🇷 Ελληνικά" }));
  assert.equal((screen.getByRole("combobox", { name: "Παλέτα χρωμάτων" }) as HTMLSelectElement).value, "forest");
  unmount();
  render(<Provider><SchedulerApp page="employees" /></Provider>);
  assert.equal(document.documentElement.dataset.palette, "forest");
  await user.click(screen.getByRole("button", { name: "Άνοιγμα πλοήγησης" }));
  assert.equal((screen.getByRole("combobox", { name: "Παλέτα χρωμάτων" }) as HTMLSelectElement).value, "forest");
});

test("palette picker reports a storage failure while applying the selected palette", async context => {
  dom.window.localStorage.setItem("smart-scheduler-locale", "en");
  const setItem = dom.window.Storage.prototype.setItem;
  context.mock.method(dom.window.Storage.prototype, "setItem", function (this: Storage, key: string, value: string) {
    if (key === "smart-scheduler-palette") throw new Error("Storage unavailable");
    return setItem.call(this, key, value);
  });
  const user = userEvent.setup();
  render(<Provider><SchedulerApp page="schedule" /></Provider>);
  await user.click(screen.getByRole("button", { name: "Open navigation" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Color palette" }), "plum");
  assert.equal(document.documentElement.dataset.palette, "plum");
  assert.ok(screen.getByRole("alert", { name: "" }).textContent?.includes("Could not load or save the color palette"));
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
