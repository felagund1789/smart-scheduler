import { createPortal } from "react-dom";
import { makeSlots, monthDays, monthLabel, weekdayLabels, type Schedule } from "@/lib/scheduler";
import { useI18n } from "@/lib/i18n";

export function PrintSchedule({ schedule, assignments, employeeId, hasDraft }: {
  schedule: Schedule;
  assignments: Record<string, string>;
  employeeId: string;
  hasDraft: boolean;
}) {
  const { locale, t } = useI18n();
  const { config, month } = schedule;
  const employee = config.employees.find(item => item.id === employeeId);
  const slots = makeSlots(config, month)
    .filter(slot => !employeeId || assignments[slot.id] === employeeId)
    .sort((a, b) => a.start - b.start);
  const days = monthDays(month).map(date => ({
    date,
    positions: config.positions.map(position => ({
      position,
      slots: slots.filter(slot => slot.date === date && slot.positionId === position.id),
    })).filter(group => group.slots.length > 0),
  }));

  return createPortal(<div className="print-schedule">
    <style>{"@media print { @page { size: landscape; margin: 12mm; } }"}</style>
    <h1>{t("calendarCaption", { month: monthLabel(month, locale) })}</h1>
    <p>{employee?.name ?? t("allEmployees")}</p>
    {hasDraft && <p>{t("printDraft")}</p>}
    <div className="print-legend"><strong>{t("shifts")}:</strong> {config.shifts.map(shift =>
      <span key={shift.id}>{shift.name}: {shift.start}</span>
    )}</div>
    <table>
      <thead><tr>{weekdayLabels(locale).map((day, index) => <th scope="col" key={index}>{day}</th>)}</tr></thead>
      <tbody>{Array.from({ length: days.length / 7 }, (_, week) => <tr key={days[week * 7].date}>
        {days.slice(week * 7, week * 7 + 7).map(day => <td key={day.date} className={!day.date.startsWith(`${month}-`) ? "outside-month" : undefined}>
          <time dateTime={day.date} className="print-date">{Number(day.date.slice(-2))}</time>
          <div className="print-positions">{day.positions.map(({ position, slots }) => <div className="print-position" key={position.id}>
            <strong>{position.name}</strong>
            {slots.map(slot => {
              const shift = config.shifts.find(item => item.id === slot.shiftId);
              const assigned = config.employees.find(item => item.id === assignments[slot.id]);
              return <div key={slot.id}>{employeeId ? shift?.name : <>{assigned?.name ?? t("unassigned")} ({shift?.name})</>}</div>;
            })}
          </div>)}</div>
        </td>)}
      </tr>)}</tbody>
    </table>
  </div>, document.body);
}
