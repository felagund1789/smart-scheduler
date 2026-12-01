import test, { afterEach, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import type { Config } from "../lib/scheduler";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, getComputedStyle: dom.window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(dom.window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
Object.assign(globalThis, { ResizeObserver: (dom.window as unknown as { ResizeObserver: unknown }).ResizeObserver });

const base = (): Config => ({
  qualifications: ["Cook", "Waiter"],
  shifts: [{ id: "s1", name: "Morning", start: "06:00" }, { id: "s2", name: "Night", start: "22:00" }],
  employees: [{ id: "e1", name: "Ann", qualifications: ["Cook"], unavailableShifts: ["s2"] }],
  positions: [{ id: "p1", name: "Kitchen", qualifications: ["Cook"], shifts: [{ shiftId: "s1", days: [0, 1] }] }],
});

let render: typeof import("@testing-library/react").render;
let cleanup: typeof import("@testing-library/react").cleanup;
let screen: typeof import("@testing-library/react").screen;
let within: typeof import("@testing-library/react").within;
let userEvent: typeof import("@testing-library/user-event").default;
let Management: typeof import("../app/management").Management;
let Provider: typeof import("../app/provider").Provider;

before(async () => {
  ({ render, cleanup, screen, within } = await import("@testing-library/react"));
  userEvent = (await import("@testing-library/user-event")).default;
  ({ Management } = await import("../app/management"));
  ({ Provider } = await import("../app/provider"));
});
afterEach(() => cleanup());

function setup(page: "employees" | "positions", config = base()) {
  const saved: Config[] = [];
  const user = userEvent.setup();
  render(<Provider><Management page={page} config={config} onSave={next => { saved.push(next); return true; }} onEditingChange={() => {}} /></Provider>);
  return { saved, user, config };
}

test("employee pickers add and remove qualifications and unavailable shifts", async () => {
  const { saved, user } = setup("employees");
  await user.click(screen.getByRole("button", { name: "Add new" }));
  await user.type(screen.getByLabelText("Name"), "Bob");
  const qualifications = screen.getByRole("group", { name: "Qualifications" });
  await user.selectOptions(within(qualifications).getByRole("combobox"), "Waiter");
  await user.selectOptions(within(qualifications).getByRole("combobox"), "Cook");
  await user.click(within(qualifications).getByRole("button", { name: "Remove Waiter" }));
  await user.selectOptions(within(screen.getByRole("group", { name: "Cannot work these shifts" })).getByRole("combobox"), "s2");
  await user.click(screen.getByRole("button", { name: "Save" }));
  const added = saved[0].employees.find(e => e.name === "Bob");
  assert.deepEqual(added?.qualifications, ["Cook"]);
  assert.deepEqual(added?.unavailableShifts, ["s2"]);
});

test("position weekday toggles and qualification picker update coverage", async () => {
  const { saved, user } = setup("positions");
  await user.click(screen.getByRole("button", { name: "Add new" }));
  await user.type(screen.getByLabelText("Name"), "Bar");
  const morning = screen.getByRole("group", { name: "Morning days" });
  await user.click(within(morning).getByRole("button", { name: "Tue" }));
  await user.click(within(morning).getByRole("button", { name: "Wed" }));
  await user.click(within(morning).getByRole("button", { name: "Tue" }));
  assert.equal(within(morning).getByRole("button", { name: "Wed" }).getAttribute("aria-pressed"), "true");
  assert.equal(within(morning).getByRole("button", { name: "Tue" }).getAttribute("aria-pressed"), "false");
  await user.selectOptions(within(screen.getByRole("group", { name: "Eligible qualifications (any)" })).getByRole("combobox"), "Waiter");
  await user.click(screen.getByRole("button", { name: "Save" }));
  const added = saved[0].positions.find(p => p.name === "Bar");
  assert.deepEqual(added?.shifts, [{ shiftId: "s1", days: [2] }]);
  assert.deepEqual(added?.qualifications, ["Waiter"]);
});

for (const page of ["employees", "positions"] as const) {
  test(`copying an employee or position (${page.slice(0, -1)}) creates a renamed record with a new id and leaves the original unchanged`, async () => {
    const { saved, user, config } = setup(page);
    const original = structuredClone(config[page][0]);
    await user.click(screen.getByRole("button", { name: new RegExp(`^Copy ${page.slice(0, -1)} `) }));
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    assert.equal(name.value, `${original.name} (copy)`);
    await user.click(screen.getByRole("button", { name: "Save" }));
    const records = saved[0][page];
    assert.equal(records.length, 2);
    assert.deepEqual(records[0], original);
    const copy = records[1];
    assert.notEqual(copy.id, original.id);
    assert.equal(copy.name, `${original.name} (copy)`);
    assert.deepEqual({ ...copy, id: original.id, name: original.name }, original);
  });
}
