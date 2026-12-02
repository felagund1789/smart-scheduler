export type Employee = { id: string; name: string; qualifications: string[]; unavailableShifts: string[] };
export type Shift = { id: string; name: string; start: string };
export type Position = { id: string; name: string; qualifications: string[]; shifts: { shiftId: string; days: number[] }[] };
export type Config = { employees: Employee[]; qualifications: string[]; shifts: Shift[]; positions: Position[] };
export type Slot = { id: string; date: string; positionId: string; shiftId: string; start: number };
export type Schedule = { month: string; config: Config; assignments: Record<string, string> };
export type Store = { version: 1; config: Config; schedules: Schedule[] };
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const emptyConfig = (): Config => ({ employees: [], qualifications: [], shifts: [], positions: [] });

export function monthLabel(month: string, locale: Locale = "en") {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, value - 1, 1)));
}

export function weekdayLabels(locale: Locale) {
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return DAYS.map((_, day) => format.format(new Date(Date.UTC(2024, 0, 1 + day))));
}

function dateString(date: Date) { return date.toISOString().slice(0, 10); }
function addDays(date: Date, count: number) { return new Date(date.getTime() + count * 86400000); }
export function monthDays(month: string): string[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || +month.slice(0, 4) < 100 || +month.slice(0, 4) > 9998) throw new MessageError({ key: "invalidMonth" });
  const first = new Date(`${month}-01T00:00:00Z`);
  const start = addDays(first, -((first.getUTCDay() + 6) % 7));
  const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1));
  const last = addDays(next, -1);
  const end = addDays(last, 6 - ((last.getUTCDay() + 6) % 7));
  const result: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) result.push(dateString(d));
  return result;
}
export function configErrors(c: Config): AppMessage[] {
  const errors: AppMessage[] = [];
  if (!c.employees.length) errors.push({ key: "addEmployeeError" });
  if (!c.positions.length) errors.push({ key: "addPositionError" });
  if (!c.shifts.length) errors.push({ key: "addShiftError" });
  if (c.employees.some(e => !e.name.trim()) || c.positions.some(p => !p.name.trim()) || c.shifts.some(s => !s.name.trim())) errors.push({ key: "emptyNames" });
  if (c.shifts.some(s => !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start))) errors.push({ key: "invalidShiftTimes" });
  for (const p of c.positions) {
    if (!p.shifts.some(s => s.days.length)) errors.push({ key: "noPositionShifts", params: { name: p.name } });
    if (p.shifts.some(s => !c.shifts.some(t => t.id === s.shiftId))) errors.push({ key: "missingPositionShift", params: { name: p.name } });
    if (p.qualifications.some(q => !c.qualifications.includes(q))) errors.push({ key: "missingQualification", params: { name: p.name } });
  }
  return errors;
}
export function makeSlots(c: Config, month: string): Slot[] {
  const slots: Slot[] = [];
  for (const date of monthDays(month)) {
    const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    for (const p of c.positions) for (const rule of p.shifts) {
      if (!rule.days.includes(weekday)) continue;
      const shift = c.shifts.find(s => s.id === rule.shiftId);
      if (!shift) throw new MessageError({ key: "missingShift", params: { name: p.name } });
      const [hour, minute] = shift.start.split(":").map(Number);
      slots.push({ id: `${date}|${p.id}|${shift.id}`, date, positionId: p.id, shiftId: shift.id, start: Date.parse(`${date}T00:00:00Z`) / 60000 + hour * 60 + minute });
    }
  }
  return slots;
}
export function eligible(c: Config, employee: Employee, slot: Slot): boolean {
  const position = c.positions.find(p => p.id === slot.positionId);
  return !!position && !employee.unavailableShifts.includes(slot.shiftId) &&
    (!position.qualifications.length || position.qualifications.some(q => employee.qualifications.includes(q)));
}
export function validateSchedule(schedule: Schedule): AppMessage[] {
  const { config: c, month, assignments } = schedule;
  const errors = configErrors(c);
  if (errors.length) return errors;
  const slots = makeSlots(c, month);
  const slotIds = new Set(slots.map(s => s.id));
  if (Object.keys(assignments).some(id => !slotIds.has(id))) errors.push({ key: "unknownAssignments" });
  for (const slot of slots) {
    const employee = c.employees.find(e => e.id === assignments[slot.id]);
    if (!employee) errors.push({ key: "unassignedShift", params: { date: slot.date } });
    else if (!eligible(c, employee, slot)) errors.push({ key: "ineligible", params: { date: slot.date, employee: employee.name, position: c.positions.find(p => p.id === slot.positionId)?.name ?? "" } });
  }
  const dates = monthDays(month);
  for (const e of c.employees) {
    const assigned = slots.filter(s => assignments[s.id] === e.id).sort((a, b) => a.start - b.start);
    for (let i = 1; i < assigned.length; i++) {
      if (assigned[i].date === assigned[i - 1].date) errors.push({ key: "multipleShifts", params: { employee: e.name, date: assigned[i].date } });
      else if (assigned[i].start <= assigned[i - 1].start + 480) errors.push({ key: "noBreak", params: { employee: e.name, first: assigned[i - 1].date, second: assigned[i].date } });
    }
    for (let i = 0; i < dates.length; i += 7) {
      const count = assigned.filter(s => s.date >= dates[i] && s.date <= dates[i + 6]).length;
      if (count !== 5) errors.push({ key: "weeklyCount", params: { employee: e.name, count, date: dates[i] } });
    }
  }
  return errors;
}

export type Model = { lp: string; slots: Slot[]; variables: { name: string; slotId: string; employeeId: string }[]; shortfalls: { name: string; label: AppMessage }[] };
// Assignments of the previous month's schedule for the week shared with this month's grid.
export function carriedAssignments(schedules: Schedule[], month: string): Record<string, string> {
  const [year, value] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year, value - 2, 1)).toISOString().slice(0, 7);
  const schedule = schedules.find(s => s.month === previous);
  if (!schedule) return {};
  const week = new Set(monthDays(month).slice(0, 7));
  return Object.fromEntries(Object.entries(schedule.assignments).filter(([id]) => week.has(id.slice(0, 10))));
}
export function buildModel(c: Config, month: string, relaxed: boolean, fixed: Record<string, string> = {}): Model {
  const slots = makeSlots(c, month);
  const variables: Model["variables"] = [];
  for (let s = 0; s < slots.length; s++) for (let e = 0; e < c.employees.length; e++) {
    if (eligible(c, c.employees[e], slots[s])) variables.push({ name: `x${s}_${e}`, slotId: slots[s].id, employeeId: c.employees[e].id });
  }
  const rows: string[] = [];
  const shortfalls: Model["shortfalls"] = [];
  const binary = variables.map(v => v.name);
  const generals: string[] = [];
  const expression = (names: string[]) => names.length ? names.join(" + ") : "0 dummy";
  function shortage(name: string, label: AppMessage) { generals.push(name); shortfalls.push({ name, label }); return name; }
  slots.forEach((s, i) => {
    const names = variables.filter(v => v.slotId === s.id).map(v => v.name);
    if (relaxed) names.push(shortage(`miss${i}`, { key: "uncovered", params: { date: s.date, position: c.positions.find(p => p.id === s.positionId)?.name ?? "", shift: c.shifts.find(t => t.id === s.shiftId)?.name ?? "" } }));
    rows.push(` cover${i}: ${expression(names)} = 1`);
  });
  variables.filter(v => fixed[v.slotId] === v.employeeId).forEach((v, i) => rows.push(` fixed${i}: ${v.name} = 1`));
  const dates = monthDays(month);
  c.employees.forEach((e, ei) => {
    const own = variables.filter(v => v.employeeId === e.id);
    for (let i = 0; i < dates.length; i += 7) {
      const week = new Set(slots.filter(s => s.date >= dates[i] && s.date <= dates[i + 6]).map(s => s.id));
      const names = own.filter(v => week.has(v.slotId)).map(v => v.name);
      let expr = expression(names);
      if (relaxed) {
        const under = shortage(`under${ei}_${i}`, { key: "belowFive", params: { employee: e.name, date: dates[i] } });
        const over = shortage(`over${ei}_${i}`, { key: "aboveFive", params: { employee: e.name, date: dates[i] } });
        expr += ` + ${under} - ${over}`;
      }
      rows.push(` week${ei}_${i}: ${expr} = 5`);
    }
    for (let i = 0; i < dates.length; i++) {
      const dayIds = new Set(slots.filter(s => s.date === dates[i]).map(s => s.id));
      const names = own.filter(v => dayIds.has(v.slotId)).map(v => v.name);
      if (names.length > 1) rows.push(` day${ei}_${i}: ${expression(names)} <= 1`);
    }
    const byId = new Map(slots.map(s => [s.id, s]));
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      const a = byId.get(own[i].slotId)!; const b = byId.get(own[j].slotId)!;
      if (a.date !== b.date && Math.abs(a.start - b.start) <= 480) rows.push(` rest${ei}_${i}_${j}: ${own[i].name} + ${own[j].name} <= 1`);
    }
  });
  const objective = relaxed ? expression(generals) : "dummy";
  return { lp: `Minimize\n obj: ${objective}\nSubject To\n${rows.join("\n")}\nBounds\n dummy = 0\n${generals.map(n => ` ${n} >= 0`).join("\n")}\n${binary.length ? `Binary\n ${binary.join(" ")}\n` : ""}${generals.length ? `General\n ${generals.join(" ")}\n` : ""}End\n`, slots, variables, shortfalls };
}

export const toggle = <T,>(values: T[], value: T) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];
// Names are limited to 100 characters, so the original is truncated to make room for the suffix.
export function copyName(name: string, existing: string[]): string {
  const taken = new Set(existing);
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " (copy)" : ` (copy ${n})`;
    const candidate = name.slice(0, 100 - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}
import { MessageError, type AppMessage, type Locale } from "./i18n/messages";

