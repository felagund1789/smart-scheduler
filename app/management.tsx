"use client";

import { useState, type FormEvent } from "react";
import { Box, Button, Checkbox, Heading, Input, Table } from "@chakra-ui/react";
import { DAYS, type Config, type Position } from "@/lib/scheduler";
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
const toggle = <T,>(values: T[], value: T) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];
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
      {(page === "employees" || page === "positions") && <CheckGroup label={page === "employees" ? "Qualifications" : "Eligible qualifications (any)"} items={qualificationItems} selected={draft.qualifications} onToggle={id => setDraft({ ...draft, qualifications: toggle(draft.qualifications, id) })} />}
      {page === "employees" && <CheckGroup label="Cannot work these shifts" items={c.shifts} selected={draft.unavailableShifts} onToggle={id => setDraft({ ...draft, unavailableShifts: toggle(draft.unavailableShifts, id) })} />}
      {page === "positions" && c.shifts.map(shift => <CheckGroup key={shift.id} label={`${shift.name} · ${shift.start}`} items={DAYS.map((name, i) => ({ id: String(i), name }))} selected={(draft.shifts.find(s => s.shiftId === shift.id)?.days || []).map(String)} onToggle={id => {
        const days = toggle(draft.shifts.find(s => s.shiftId === shift.id)?.days || [], Number(id));
        setDraft({ ...draft, shifts: [...draft.shifts.filter(s => s.shiftId !== shift.id), ...(days.length ? [{ shiftId: shift.id, days }] : [])] });
      }} />)}
      <div className="actions form-actions"><Button type="submit">Save</Button><Button type="button" className="secondary" onClick={() => showForm(null)}>Cancel</Button></div>
    </form>}
    <div className="table-wrap"><Table.Root native><thead><tr><th scope="col">Name</th>{page === "shifts" && <th scope="col">Start</th>}{page === "employees" && <><th scope="col">Qualifications</th><th scope="col">Unavailable shifts</th></>}{page === "positions" && <><th scope="col">Qualifications</th><th scope="col">Coverage</th></>}<th scope="col">Actions</th></tr></thead>
      <tbody>{rows.length === 0 ? <tr><td colSpan={page === "qualifications" ? 2 : page === "shifts" ? 3 : 4}>No {labels[page].toLowerCase()} added yet.</td></tr> : rows.map(row => {
        const shift = page === "shifts" ? c.shifts.find(s => s.id === row.id) : undefined;
        const employee = page === "employees" ? c.employees.find(e => e.id === row.id) : undefined;
        const position = page === "positions" ? c.positions.find(p => p.id === row.id) : undefined;
        return <tr key={row.id}><td>{row.name}</td>
          {page === "shifts" && <td>{shift?.start}</td>}
          {page === "employees" && <><td>{employee?.qualifications.join(", ") || "None"}</td><td>{employee?.unavailableShifts.map(id => c.shifts.find(s => s.id === id)?.name).join(", ") || "None"}</td></>}
          {page === "positions" && <><td>{position?.qualifications.join(", ") || "Any"}</td><td>{position?.shifts.map(rule => `${c.shifts.find(s => s.id === rule.shiftId)?.name}: ${rule.days.map(day => DAYS[day]).join(", ")}`).join("; ") || "None"}</td></>}
          <td className="row-actions"><Button type="button" className="icon-button" aria-label={`Edit ${singular[page]} ${row.name}`} title="Edit" onClick={() => openForm({ ...emptyDraft(), originalId: row.id, name: row.name, start: shift?.start || "06:00", qualifications: [...(employee?.qualifications || position?.qualifications || [])], unavailableShifts: [...(employee?.unavailableShifts || [])], shifts: position?.shifts.map(s => ({ ...s, days: [...s.days] })) || [] })}><Icon kind="edit" /></Button>
            <Button type="button" className="icon-button delete" aria-label={`Delete ${singular[page]} ${row.name}`} title="Delete" onClick={() => remove(row.id, row.name)}><Icon kind="delete" /></Button></td></tr>;
      })}</tbody></Table.Root></div>
  </Box>;
}

function CheckGroup({ label, items, selected, onToggle }: { label: string; items: { id: string; name: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  return <div className="check-group"><span>{label}</span><div>{items.length ? items.map(item => <Checkbox.Root key={item.id} checked={selected.includes(item.id)} onCheckedChange={() => onToggle(item.id)}>
    <Checkbox.HiddenInput /><Checkbox.Control _checked={{ bg: "accent.600", borderColor: "accent.600", color: "white" }}><Checkbox.Indicator /></Checkbox.Control><Checkbox.Label>{item.name}</Checkbox.Label>
  </Checkbox.Root>) : <em>None defined</em>}</div></div>;
}

function Icon({ kind }: { kind: "edit" | "delete" }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{kind === "edit" ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></> : <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /><path d="M10 10v6M14 10v6" /></>}</svg>;
}
