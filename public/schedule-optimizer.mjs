/**
 * Improve assignments by reassigning each day's existing workers together. This
 * preserves days off and weekly totals while allowing swaps involving any number
 * of workers.
 * @param {import("../lib/scheduler").Model} model
 * @param {Record<string, string>} initialAssignments
 * @param {Awaited<ReturnType<typeof import("highs").default>>} highs
 * @returns {Record<string, string>}
 */
export function improveAssignments(model, initialAssignments, highs) {
  const assignments = { ...initialAssignments };
  const dates = [...new Set(model.slots.map(slot => slot.date))];
  const allowed = new Set(model.variables.map(v => JSON.stringify([v.slotId, v.employeeId])));
  const sameCombination = (a, b) => a.positionId === b.positionId && a.shiftId === b.shiftId;
  let improved;
  do {
    improved = false;
    for (const date of dates) {
      const daySlots = model.slots.filter(slot => slot.date === date);
      const employees = daySlots.map(slot => assignments[slot.id]);
      const dayTime = Date.parse(`${date}T00:00:00Z`);
      const dayOfWeek = (new Date(dayTime).getUTCDay() + 6) % 7;
      const weekStart = dayTime - dayOfWeek * 86400000;
      const weekEnd = weekStart + 7 * 86400000;
      const weight = 2 * employees.length + 1;
      const candidates = [];
      for (let e = 0; e < employees.length; e++) {
        const otherSlots = model.slots.filter(slot => slot.date !== date && assignments[slot.id] === employees[e]);
        const weekSlots = otherSlots.filter(slot => {
          const time = Date.parse(`${slot.date}T00:00:00Z`);
          return time >= weekStart && time < weekEnd;
        });
        for (let s = 0; s < daySlots.length; s++) {
          const slot = daySlots[s];
          if (!allowed.has(JSON.stringify([slot.id, employees[e]])) ||
              otherSlots.some(other => Math.abs(slot.start - other.start) <= 480)) continue;
          const counts = new Map();
          for (const item of [...weekSlots, slot]) {
            const key = JSON.stringify([item.positionId, item.shiftId]);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          const dominant = Math.max(...counts.values());
          const changes = weekSlots.filter(other =>
            Math.abs(Date.parse(`${other.date}T00:00:00Z`) - dayTime) === 86400000 && !sameCombination(slot, other)
          ).length;
          candidates.push({ name: `a${e}_${s}`, employee: employees[e], slot, cost: (5 - dominant) * weight + changes });
        }
      }
      const rows = [
        ...employees.map((employee, e) => ` employee${e}: ${candidates.filter(c => c.employee === employee).map(c => c.name).join(" + ")} = 1`),
        ...daySlots.map((slot, s) => ` slot${s}: ${candidates.filter(c => c.slot.id === slot.id).map(c => c.name).join(" + ")} = 1`),
      ];
      const lp = `Minimize\n obj: ${candidates.map(c => `${c.cost} ${c.name}`).join(" + ")}\nSubject To\n${rows.join("\n")}\nEnd\n`;
      const result = highs.solve(lp, { output_flag: false });
      if (result.Status !== "Optimal") throw new Error(`Schedule improvement failed: ${result.Status}`);
      const oldCost = candidates.filter(c => assignments[c.slot.id] === c.employee).reduce((sum, c) => sum + c.cost, 0);
      if (result.ObjectiveValue < oldCost - 0.5) {
        for (const candidate of candidates) {
          if (result.Columns[candidate.name]?.Primal > 0.5) assignments[candidate.slot.id] = candidate.employee;
        }
        improved = true;
      }
    }
  } while (improved);
  return assignments;
}
