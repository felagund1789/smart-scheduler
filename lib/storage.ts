import { z } from "zod";
import { configErrors, makeSlots, validateSchedule, type Store } from "./scheduler";

const id = z.string().regex(/^[a-zA-Z0-9-]+$/);
const qualification = z.string().trim().min(1).max(100);
const config = z.object({
  qualifications: z.array(qualification),
  shifts: z.array(z.object({ id, name: qualification, start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })),
  employees: z.array(z.object({ id, name: qualification, qualifications: z.array(qualification), unavailableShifts: z.array(id) })),
  positions: z.array(z.object({ id, name: qualification, qualifications: z.array(qualification), shifts: z.array(z.object({ shiftId: id, days: z.array(z.number().int().min(0).max(6)) })) })),
});
const storeSchema = z.object({
  version: z.literal(1),
  config,
  schedules: z.array(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), config, assignments: z.record(z.string(), id) })),
});
function unique<T>(items: T[]) { return new Set(items).size === items.length; }
function checkConfig(c: Store["config"]) {
  if (!unique(c.qualifications) || !unique(c.employees.map(e => e.id)) || !unique(c.positions.map(p => p.id)) || !unique(c.shifts.map(s => s.id))) throw new Error("Duplicate identifiers or qualifications.");
  for (const e of c.employees) {
    if (!unique(e.qualifications) || !unique(e.unavailableShifts) || e.qualifications.some(q => !c.qualifications.includes(q)) || e.unavailableShifts.some(s => !c.shifts.some(t => t.id === s))) throw new Error(`Invalid constraints for ${e.name}.`);
  }
  for (const p of c.positions) {
    if (!unique(p.qualifications) || !unique(p.shifts.map(s => s.shiftId)) || p.qualifications.some(q => !c.qualifications.includes(q)) || p.shifts.some(s => !unique(s.days) || !c.shifts.some(t => t.id === s.shiftId))) throw new Error(`Invalid constraints for ${p.name}.`);
  }
}
export function parseStore(text: string): Store {
  const parsed = storeSchema.parse(JSON.parse(text));
  checkConfig(parsed.config);
  if (!unique(parsed.schedules.map(s => s.month))) throw new Error("Duplicate months in schedule history.");
  for (const schedule of parsed.schedules) {
    checkConfig(schedule.config);
    if (configErrors(schedule.config).length || validateSchedule(schedule).length || !makeSlots(schedule.config, schedule.month).length) throw new Error(`Invalid saved schedule for ${schedule.month}.`);
  }
  return parsed;
}
