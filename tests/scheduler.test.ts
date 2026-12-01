import test from "node:test";
import assert from "node:assert/strict";
import loadHighs from "highs";
import { buildModel, copyName, makeSlots, monthDays, toggle, validateSchedule, type Config, type Schedule } from "../lib/scheduler";
import { parseStore } from "../lib/storage";

const config: Config = {
  qualifications: ["Cook"],
  employees: [{ id: "a", name: "Alex", qualifications: ["Cook"], unavailableShifts: [] }],
  shifts: [{ id: "morning", name: "Morning", start: "06:00" }, { id: "night", name: "Night", start: "22:00" }],
  positions: [{ id: "kitchen", name: "Kitchen", qualifications: ["Cook"], shifts: [{ shiftId: "morning", days: [0, 1, 2, 3, 4] }] }],
};

test("full weeks include both month boundaries", () => {
  const days = monthDays("2026-09");
  assert.equal(days[0], "2026-08-31");
  assert.equal(days.at(-1), "2026-10-04");
  assert.equal(days.length % 7, 0);
});

test("solves a feasible model and validates the assignments", async () => {
  const model = buildModel(config, "2026-09", false);
  const highs = await loadHighs();
  const result = highs.solve(model.lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  const assignments = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
  assert.deepEqual(validateSchedule({ month: "2026-09", config, assignments }), []);
});

test("diagnoses missing eligibility without relaxing it", async () => {
  const c = structuredClone(config); c.employees[0].qualifications = [];
  const highs = await loadHighs();
  assert.equal(highs.solve(buildModel(c, "2026-09", false).lp, { output_flag: false }).Status, "Infeasible");
  const relaxed = buildModel(c, "2026-09", true);
  const result = highs.solve(relaxed.lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  assert.equal(relaxed.shortfalls.filter(s => s.name.startsWith("miss")).reduce((sum, s) => sum + result.Columns[s.name].Primal, 0), 25);
  assert.equal(relaxed.shortfalls.filter(s => s.name.startsWith("under")).reduce((sum, s) => sum + result.Columns[s.name].Primal, 0), 25);
});

test("solver rejects a night shift touching the next day's morning shift", async () => {
  const c = structuredClone(config);
  c.positions[0].shifts = [{ shiftId: "night", days: [0] }, { shiftId: "morning", days: [1, 2, 3, 4] }];
  const highs = await loadHighs();
  assert.equal(highs.solve(buildModel(c, "2026-09", false).lp, { output_flag: false }).Status, "Infeasible");
  const relaxed = buildModel(c, "2026-09", true);
  const result = highs.solve(relaxed.lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  assert.ok(result.ObjectiveValue > 0);
});

test("edits reject ineligible workers, multiple shifts, touching shifts and incorrect weekly totals", () => {
  const c = structuredClone(config);
  c.employees.push({ id: "b", name: "Blair", qualifications: [], unavailableShifts: ["night"] });
  c.positions[0].shifts.push({ shiftId: "night", days: [0] });
  const slots = makeSlots(c, "2026-09");
  const assignments = Object.fromEntries(slots.map(s => [s.id, "a"]));
  const schedule: Schedule = { month: "2026-09", config: c, assignments };
  assert.ok(validateSchedule(schedule).some(e => e.includes("multiple shifts")));
  const mondayNight = slots.find(s => s.shiftId === "night")!;
  const mondayMorning = slots.find(s => s.date === mondayNight.date && s.shiftId === "morning")!;
  assignments[mondayMorning.id] = "b";
  const errors = validateSchedule(schedule);
  assert.ok(errors.some(e => e.includes("not eligible")));
  assert.ok(errors.some(e => e.includes("without a break")));
  assert.ok(errors.some(e => e.includes("must be 5")));
});

test("restore rejects malformed or invalid saved schedules", () => {
  assert.throws(() => parseStore('{"version":1,"config":{},"schedules":[]}'));
  const bad = { version: 1, config, schedules: [{ month: "2026-09", config, assignments: {} }] };
  assert.throws(() => parseStore(JSON.stringify(bad)), /Invalid saved schedule/);
});

test("copy names are distinct, suffixed and within 100 characters", () => {
  assert.equal(copyName("Alex", ["Alex"]), "Alex (copy)");
  assert.equal(copyName("Alex", ["Alex", "Alex (copy)"]), "Alex (copy 2)");
  const long = "x".repeat(100);
  const first = copyName(long, [long]);
  assert.equal(first.length, 100);
  assert.notEqual(first, long);
  const second = copyName(long, [long, first]);
  assert.equal(second.length, 100);
  assert.ok(![long, first].includes(second));
});

test("toggle adds missing values and removes present ones without mutating", () => {
  const values = ["a"];
  assert.deepEqual(toggle(values, "b"), ["a", "b"]);
  assert.deepEqual(toggle(values, "a"), []);
  assert.deepEqual(values, ["a"]);
});
