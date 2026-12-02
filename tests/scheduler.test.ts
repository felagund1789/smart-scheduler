import test from "node:test";
import assert from "node:assert/strict";
import loadHighs from "highs";
import { improveAssignments } from "../public/schedule-optimizer.mjs";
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

test("keeps employees on the same position and shift throughout each week when possible", async () => {
  const c: Config = {
    qualifications: [],
    employees: ["a", "b", "c", "d"].map(id => ({ id, name: id, qualifications: [], unavailableShifts: [] })),
    shifts: [{ id: "morning", name: "Morning", start: "06:00" }, { id: "evening", name: "Evening", start: "14:00" }],
    positions: ["p1", "p2"].map(id => ({
      id, name: id, qualifications: [],
      shifts: ["morning", "evening"].map(shiftId => ({ shiftId, days: [0, 1, 4, 5, 6] })),
    })),
  };
  const month = "2026-09";
  const model = buildModel(c, month, false);
  const highs = await loadHighs();
  const result = highs.solve(model.lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  const initial = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
  const assignments = improveAssignments(model, initial, highs);
  assert.deepEqual(validateSchedule({ month, config: c, assignments }), []);
  const dates = monthDays(month);
  for (let i = 0; i < dates.length; i += 7) {
    for (const employee of c.employees) {
      const assigned = model.slots.filter(s => s.date >= dates[i] && s.date <= dates[i + 6] && assignments[s.id] === employee.id);
      assert.equal(assigned.length, 5);
      assert.equal(new Set(assigned.map(s => JSON.stringify([s.positionId, s.shiftId]))).size, 1);
    }
  }
});

test("allows necessary position or shift changes", async () => {
  for (const change of ["position", "shift"] as const) {
    const c = structuredClone(config);
    c.shifts.push({ id: "evening", name: "Evening", start: "14:00" });
    c.positions[0].shifts = [{ shiftId: "morning", days: [0, 1, 4, 5] }];
    if (change === "position") {
      c.positions.push({ id: "other", name: "Other", qualifications: [], shifts: [{ shiftId: "morning", days: [6] }] });
    } else {
      c.positions[0].shifts.push({ shiftId: "evening", days: [6] });
    }
    const month = "2026-09";
    const model = buildModel(c, month, false);
    const highs = await loadHighs();
    const result = highs.solve(model.lp, { output_flag: false });
    assert.equal(result.Status, "Optimal");
    const initial = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
    const assignments = improveAssignments(model, initial, highs);
    assert.deepEqual(validateSchedule({ month, config: c, assignments }), []);
    assert.deepEqual(assignments, initial);
  }
});

test("prefers continuity between consecutive days when weekly consistency is tied", async () => {
  const c: Config = {
    qualifications: [],
    employees: ["a", "b"].map(id => ({ id, name: id, qualifications: [], unavailableShifts: [] })),
    shifts: [{ id: "morning", name: "Morning", start: "06:00" }],
    positions: ["p1", "p2", "p3", "p4"].map((id, i) => ({
      id, name: id, qualifications: [],
      shifts: [{ shiftId: "morning", days: i < 2 ? [0, 1] : [2, 3, 4] }],
    })),
  };
  const month = "2026-09";
  const model = buildModel(c, month, false);
  const highs = await loadHighs();
  const dates = monthDays(month);
  const variable = (date: string, positionId: string) => {
    const slot = model.slots.find(s => s.date === date && s.positionId === positionId)!;
    return model.variables.find(v => v.slotId === slot.id && v.employeeId === "a")!.name;
  };
  const monday = variable(dates[0], "p1");
  const tuesdaySwapped = variable(dates[1], "p2");
  const solveWith = (tuesday: string) => highs.solve(model.lp.replace("\nBounds\n", `\n pinMonday: ${monday} = 1\n pinTuesday: ${tuesday} = 1\nBounds\n`), { output_flag: false });
  const result = solveWith(tuesdaySwapped);
  assert.equal(result.Status, "Optimal");
  const initial = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
  const assignments = improveAssignments(model, initial, highs);
  assert.deepEqual(validateSchedule({ month, config: c, assignments }), []);
  for (let i = 0; i < dates.length; i += 7) {
    for (const employee of c.employees) {
      const firstDays = model.slots.filter(s => [dates[i], dates[i + 1]].includes(s.date) && assignments[s.id] === employee.id);
      assert.equal(firstDays.length, 2);
      assert.equal(firstDays[0].positionId, firstDays[1].positionId);
    }
  }
});

test("repairs a three-person position rotation without changing working days", async () => {
  const c: Config = {
    qualifications: ["floor"],
    employees: ["a", "b", "c"].map(id => ({ id, name: id, qualifications: ["floor"], unavailableShifts: [] })),
    shifts: [{ id: "morning", name: "Morning", start: "06:00" }],
    positions: ["p1", "p2", "p3"].map(id => ({
      id, name: id, qualifications: ["floor"], shifts: [{ shiftId: "morning", days: [0, 1, 2, 3, 4] }],
    })),
  };
  const month = "2026-09";
  const model = buildModel(c, month, false);
  const dates = monthDays(month);
  const highs = await loadHighs();
  const pin = (date: string, position: string, employee: string) => {
    const slot = model.slots.find(s => s.date === date && s.positionId === position)!;
    return model.variables.find(v => v.slotId === slot.id && v.employeeId === employee)!.name;
  };
  const pins = [
    pin(dates[0], "p1", "a"), pin(dates[0], "p2", "b"), pin(dates[0], "p3", "c"),
    pin(dates[1], "p1", "c"), pin(dates[1], "p2", "a"), pin(dates[1], "p3", "b"),
  ];
  const lp = model.lp.replace("\nBounds\n", `\n${pins.map((name, i) => ` pinned${i}: ${name} = 1`).join("\n")}\nBounds\n`);
  const result = highs.solve(lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  const initial = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
  const assignments = improveAssignments(model, initial, highs);
  assert.deepEqual(validateSchedule({ month, config: c, assignments }), []);
  for (const employee of c.employees) {
    for (const date of dates) {
      assert.equal(model.slots.some(s => s.date === date && assignments[s.id] === employee.id), model.slots.some(s => s.date === date && initial[s.id] === employee.id));
    }
    const firstDays = model.slots.filter(s => [dates[0], dates[1]].includes(s.date) && assignments[s.id] === employee.id);
    assert.equal(firstDays.length, 2);
    assert.equal(firstDays[0].positionId, firstDays[1].positionId);
  }
});

test("improvement preserves eligibility and rest across week boundaries", async () => {
  const c: Config = {
    qualifications: ["special"],
    employees: [
      { id: "a", name: "A", qualifications: ["special"], unavailableShifts: ["night"] },
      { id: "b", name: "B", qualifications: [], unavailableShifts: [] },
      { id: "c", name: "C", qualifications: [], unavailableShifts: [] },
    ],
    shifts: [{ id: "morning", name: "Morning", start: "06:00" }, { id: "night", name: "Night", start: "22:00" }],
    positions: [
      { id: "special", name: "Special", qualifications: ["special"], shifts: [{ shiftId: "morning", days: [0, 1, 2, 3, 6] }] },
      { id: "floor", name: "Floor", qualifications: [], shifts: [{ shiftId: "morning", days: [0, 1, 2, 3, 6] }, { shiftId: "night", days: [0, 1, 2, 3, 6] }] },
    ],
  };
  const month = "2026-09";
  const model = buildModel(c, month, false);
  const highs = await loadHighs();
  const result = highs.solve(model.lp, { output_flag: false });
  assert.equal(result.Status, "Optimal");
  const initial = Object.fromEntries(model.variables.filter(v => result.Columns[v.name]?.Primal > 0.5).map(v => [v.slotId, v.employeeId]));
  const assignments = improveAssignments(model, initial, highs);
  assert.deepEqual(validateSchedule({ month, config: c, assignments }), []);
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
  assert.ok(validateSchedule(schedule).some(e => e.key === "multipleShifts"));
  const mondayNight = slots.find(s => s.shiftId === "night")!;
  const mondayMorning = slots.find(s => s.date === mondayNight.date && s.shiftId === "morning")!;
  assignments[mondayMorning.id] = "b";
  const errors = validateSchedule(schedule);
  assert.ok(errors.some(e => e.key === "ineligible"));
  assert.ok(errors.some(e => e.key === "noBreak"));
  assert.ok(errors.some(e => e.key === "weeklyCount"));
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
