import { Table } from "@chakra-ui/react";
import { DAYS, makeSlots, monthDays, type Schedule } from "@/lib/scheduler";
import { Select } from "./select";

export function ScheduleCalendar({ month, schedule, assignments, onChange }: {
  month: string;
  schedule?: Schedule;
  assignments: Record<string, string>;
  onChange: (slotId: string, employeeId: string) => void;
}) {
  const dates = monthDays(month);
  const slots = schedule ? makeSlots(schedule.config, month) : [];
  const days = dates.map(date => ({
    date,
    positions: (schedule?.config.positions ?? []).map(position => ({
      position,
      slots: slots.filter(slot => slot.date === date && slot.positionId === position.id).sort((a, b) => a.start - b.start),
    })).filter(group => group.slots.length > 0),
  }));
  const maxPositions = Math.max(1, ...days.map(day => day.positions.length));

  return <div className="calendar-wrap" role="region" aria-label="Schedule calendar" tabIndex={0}>
    <Table.Root native className="calendar" style={{ minWidth: `${7 * (schedule ? Math.max(160, maxPositions * 140) : 120)}px` }}>
      <caption>Schedule for {month} (including adjacent days in full weeks)</caption>
      <thead><tr>{DAYS.map((day, index) => <th scope="col" className={index >= 5 ? "weekend" : undefined} key={day}>{day}</th>)}</tr></thead>
      <tbody>{Array.from({ length: days.length / 7 }, (_, week) => <tr key={days[week * 7].date}>
        {days.slice(week * 7, week * 7 + 7).map((day, weekday) => <td key={day.date} className={`${weekday >= 5 ? "weekend" : ""} ${!day.date.startsWith(`${month}-`) ? "outside-month" : ""}`}>
          <time dateTime={day.date} className="calendar-date">{day.date}</time>
          {day.positions.length ? <div className="calendar-positions">{day.positions.map(({ position, slots }) => <div className="calendar-position" key={position.id}>
            <strong>{position.name}</strong>
            {slots.map(slot => {
              const shift = schedule?.config.shifts.find(s => s.id === slot.shiftId);
              return <label className="calendar-shift" key={slot.id}>
                <span>{shift?.name} · {shift?.start}</span>
                <Select aria-label={`${day.date} ${position.name} ${shift?.name}`} value={assignments[slot.id] || ""} onChange={e => onChange(slot.id, e.target.value)}>
                  <option value="">Unassigned</option>
                  {schedule?.config.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
                </Select>
              </label>;
            })}
          </div>)}</div> : schedule && <span className="calendar-empty">No shifts</span>}
        </td>)}
      </tr>)}</tbody>
    </Table.Root>
  </div>;
}
