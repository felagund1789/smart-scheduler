"use client";

import { useState, type FormEvent } from "react";
import { Box, Button, Heading, Input, Table } from "@chakra-ui/react";
import { Select } from "./select";
import { DAYS, copyName, toggle, type Config, type Position } from "@/lib/scheduler";
import type { Page } from "./scheduler-app";

type ManagementPage = Exclude<Page, "schedule">;
type Draft = {
  originalId: string | null;
  name: string;
  start: string;
  qualifications: string[];
  unavailableShifts: string[];
  shifts: Position["shifts"];
};
const emptyDraft = (): Draft => ({ originalId: null, name: "", start: "06:00", qualifications: [], unavailableShifts: [], shifts: [] });
const labels: Record<ManagementPage, string> = { qualifications: "Qualifications", shifts: "Shift types", employees: "Employees", positions: "Positions" };
const singular: Record<ManagementPage, string> = { qualifications: "qualification", shifts: "shift", employees: "employee", positions: "position" };

export function Management({ page, config: c, onSave, onEditingChange }: {
  page: ManagementPage;
  config: Config;
  onSave: (config: Config) => boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  function showForm(next: Draft | null) {
    setDraft(next);
    onEditingChange(next !== null);
    setError("");
  }
  function openForm(next: Draft) {
    if (draft && !window.confirm("Discard the current form?")) return;
    showForm(next);
  }
  function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name || name.length > 100) { setError("Enter a name between 1 and 100 characters."); return; }
    let next: Config;
    if (page === "qualifications") {
      if (c.qualifications.some(q => q === name && q !== draft.originalId)) { setError("That qualification already exists."); return; }
      const old = draft.originalId;
      next = {
        ...c,
        qualifications: old === null ? [...c.qualifications, name] : c.qualifications.map(q => q === old ? name : q),
        employees: c.employees.map(e => ({ ...e, qualifications: e.qualifications.map(q => q === old ? name : q) })),
        positions: c.positions.map(p => ({ ...p, qualifications: p.qualifications.map(q => q === old ? name : q) })),
      };
    } else if (page === "shifts") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.start)) { setError("Choose a valid start time."); return; }
      const shift = { id: draft.originalId ?? crypto.randomUUID(), name, start: draft.start };
      next = { ...c, shifts: draft.originalId === null ? [...c.shifts, shift] : c.shifts.map(s => s.id === draft.originalId ? shift : s) };
    } else if (page === "employees") {
      const employee = { id: draft.originalId ?? crypto.randomUUID(), name, qualifications: draft.qualifications, unavailableShifts: draft.unavailableShifts };
      next = { ...c, employees: draft.originalId === null ? [...c.employees, employee] : c.employees.map(e => e.id === draft.originalId ? employee : e) };
    } else {
      const position = { id: draft.originalId ?? crypto.randomUUID(), name, qualifications: draft.qualifications, shifts: draft.shifts };
      next = { ...c, positions: draft.originalId === null ? [...c.positions, position] : c.positions.map(p => p.id === draft.originalId ? position : p) };
    }
    if (onSave(next)) showForm(null);
  }
  function remove(id: string, name: string) {
    if (!window.confirm(`Remove ${name} from the current configuration? Saved schedules will not change.`)) return;
    let next: Config;
    if (page === "qualifications") {
      next = { ...c, qualifications: c.qualifications.filter(q => q !== id), employees: c.employees.map(e => ({ ...e, qualifications: e.qualifications.filter(q => q !== id) })), positions: c.positions.map(p => ({ ...p, qualifications: p.qualifications.filter(q => q !== id) })) };
    } else if (page === "shifts") {
      next = { ...c, shifts: c.shifts.filter(s => s.id !== id), employees: c.employees.map(e => ({ ...e, unavailableShifts: e.unavailableShifts.filter(s => s !== id) })), positions: c.positions.map(p => ({ ...p, shifts: p.shifts.filter(s => s.shiftId !== id) })) };
    } else if (page === "employees") {
      next = { ...c, employees: c.employees.filter(e => e.id !== id) };
    } else {
      next = { ...c, positions: c.positions.filter(p => p.id !== id) };
    }
    if (onSave(next) && draft?.originalId === id) showForm(null);
  }

  const rows = page === "qualifications" ? c.qualifications.map(name => ({ id: name, name })) : c[page];
  const qualificationItems = c.qualifications.map(q => ({ id: q, name: q }));
  return <Box as="section">
    <Heading as="h2" size="lg">{labels[page]}</Heading>
    {page === "shifts" && <p>All shifts last 8 hours. Start times determine whether consecutive shifts touch or overlap.</p>}
    {page === "employees" && <p>Each employee works exactly five 8-hour shifts per Monday–Sunday week, at most one per day.</p>}
    {page === "positions" && <p>Each selected shift requires one employee. An employee needs any one of the selected qualifications; leave them empty for any employee.</p>}
    <div className="management-actions"><Button type="button" onClick={() => openForm(emptyDraft())}>Add new</Button></div>
    {draft && <form className="item management-form" onSubmit={saveForm}>
      <Heading as="h3" size="md">{draft.originalId === null ? "Add" : "Edit"} {singular[page]}</Heading>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-fields"><label htmlFor="item-name">Name</label><Input id="item-name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} maxLength={100} required />
        {page === "shifts" && <><label htmlFor="shift-start">Start</label><Input id="shift-start" type="time" value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} required /></>}
      </div>
      {(page === "employees" || page === "positions") && <TagPicker label={page === "employees" ? "Qualifications" : "Eligible qualifications (any)"} noun="qualification" items={qualificationItems} selected={draft.qualifications} onToggle={id => setDraft({ ...draft, qualifications: toggle(draft.qualifications, id) })} />}
      {page === "employees" && <TagPicker label="Cannot work these shifts" noun="shift" items={c.shifts} selected={draft.unavailableShifts} onToggle={id => setDraft({ ...draft, unavailableShifts: toggle(draft.unavailableShifts, id) })} />}
      {page === "positions" && c.shifts.map(shift => <div className="check-group" key={shift.id} role="group" aria-label={`${shift.name} days`}><span>{`${shift.name} · ${shift.start}`}</span><div>{DAYS.map((name, day) => {
        const days = draft.shifts.find(s => s.shiftId === shift.id)?.days || [];
        const on = days.includes(day);
        return <Button key={name} type="button" size="sm" className={on ? "tag" : "secondary"} aria-pressed={on} onClick={() => {
          const next = toggle(days, day);
          setDraft({ ...draft, shifts: [...draft.shifts.filter(s => s.shiftId !== shift.id), ...(next.length ? [{ shiftId: shift.id, days: next }] : [])] });
        }}>{name}</Button>;
      })}</div></div>)}
      <div className="actions form-actions"><Button type="submit">Save</Button><Button type="button" className="secondary" onClick={() => showForm(null)}>Cancel</Button></div>
    </form>}
    <div className="table-wrap"><Table.Root native><thead><tr><th scope="col">Name</th>{page === "shifts" && <th scope="col">Start</th>}{page === "employees" && <><th scope="col">Qualifications</th><th scope="col">Unavailable shifts</th></>}{page === "positions" && <><th scope="col">Qualifications</th><th scope="col">Coverage</th></>}<th scope="col">Actions</th></tr></thead>
      <tbody>{rows.length === 0 ? <tr><td colSpan={page === "qualifications" ? 2 : page === "shifts" ? 3 : 4}>No {labels[page].toLowerCase()} added yet.</td></tr> : rows.map(row => {
        const shift = page === "shifts" ? c.shifts.find(s => s.id === row.id) : undefined;
        const employee = page === "employees" ? c.employees.find(e => e.id === row.id) : undefined;
        const position = page === "positions" ? c.positions.find(p => p.id === row.id) : undefined;
        const rowDraft: Draft = { ...emptyDraft(), originalId: row.id, name: row.name, start: shift?.start || "06:00", qualifications: [...(employee?.qualifications || position?.qualifications || [])], unavailableShifts: [...(employee?.unavailableShifts || [])], shifts: position?.shifts.map(s => ({ ...s, days: [...s.days] })) || [] };
        return <tr key={row.id}><td>{row.name}</td>
          {page === "shifts" && <td>{shift?.start}</td>}
          {page === "employees" && <><td>{employee?.qualifications.join(", ") || "None"}</td><td>{employee?.unavailableShifts.map(id => c.shifts.find(s => s.id === id)?.name).join(", ") || "None"}</td></>}
          {page === "positions" && <><td>{position?.qualifications.join(", ") || "Any"}</td><td>{position?.shifts.map(rule => `${c.shifts.find(s => s.id === rule.shiftId)?.name}: ${rule.days.map(day => DAYS[day]).join(", ")}`).join("; ") || "None"}</td></>}
          <td className="row-actions"><Button type="button" className="icon-button" aria-label={`Edit ${singular[page]} ${row.name}`} title="Edit" onClick={() => openForm(rowDraft)}><Icon kind="edit" /></Button>
            {(page === "employees" || page === "positions") && <Button type="button" className="icon-button" aria-label={`Copy ${singular[page]} ${row.name}`} title="Copy" onClick={() => openForm({ ...rowDraft, originalId: null, name: copyName(row.name, rows.map(r => r.name)) })}><Icon kind="copy" /></Button>}
            <Button type="button" className="icon-button delete" aria-label={`Delete ${singular[page]} ${row.name}`} title="Delete" onClick={() => remove(row.id, row.name)}><Icon kind="delete" /></Button></td></tr>;
      })}</tbody></Table.Root></div>
  </Box>;
}

function TagPicker({ label, noun, items, selected, onToggle }: { label: string; noun: string; items: { id: string; name: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  const remaining = items.filter(item => !selected.includes(item.id));
  return <div className="check-group" role="group" aria-label={label}><span>{label}</span><div>
    {items.filter(item => selected.includes(item.id)).map(item => <Button key={item.id} type="button" size="sm" className="tag" aria-label={`Remove ${item.name}`} title="Remove" onClick={() => onToggle(item.id)}>{item.name} ✕</Button>)}
    {items.length === 0 ? <em>None defined</em> : remaining.length > 0 && <Select aria-label={`Add ${noun}`} value="" onChange={e => e.target.value && onToggle(e.target.value)}><option value="">Add {noun}…</option>{remaining.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}
  </div></div>;
}

function Icon({ kind }: { kind: "edit" | "delete" | "copy" }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{kind === "edit" ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></> : kind === "copy" ? <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></> : <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /><path d="M10 10v6M14 10v6" /></>}</svg>;
}
