"use client";

import { useState, type FormEvent } from "react";
import { Box, Button, Heading, Input, Table } from "@chakra-ui/react";
import { Select } from "./select";
import { copyName, toggle, weekdayLabels, type Config, type Position } from "@/lib/scheduler";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import type { Page } from "./scheduler-app";

type ManagementPage = Exclude<Page, "schedule" | "help">;
type Draft = {
  originalId: string | null;
  name: string;
  start: string;
  qualifications: string[];
  unavailableShifts: string[];
  shifts: Position["shifts"];
};
const emptyDraft = (): Draft => ({ originalId: null, name: "", start: "06:00", qualifications: [], unavailableShifts: [], shifts: [] });
const keys = {
  qualifications: { label: "qualifications", empty: "noQualifications", add: "addQualificationHeading", edit: "editQualificationHeading", editRow: "editQualification", deleteRow: "deleteQualification" },
  shifts: { label: "shiftTypes", empty: "noShifts", add: "addShiftHeading", edit: "editShiftHeading", editRow: "editShift", deleteRow: "deleteShift" },
  employees: { label: "employees", empty: "noEmployees", add: "addEmployeeHeading", edit: "editEmployeeHeading", editRow: "editEmployee", deleteRow: "deleteEmployee", copyRow: "copyEmployee" },
  positions: { label: "positions", empty: "noPositions", add: "addPositionHeading", edit: "editPositionHeading", editRow: "editPosition", deleteRow: "deletePosition", copyRow: "copyPosition" },
} satisfies Record<ManagementPage, Partial<Record<string, MessageKey>>>;

export function Management({ page, config: c, onSave, onEditingChange }: {
  page: ManagementPage;
  config: Config;
  onSave: (config: Config) => boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const { locale, t } = useI18n();
  const DAYS = weekdayLabels(locale);
  const k = keys[page];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<MessageKey | "">("");
  function showForm(next: Draft | null) {
    setDraft(next);
    onEditingChange(next !== null);
    setError("");
  }
  function openForm(next: Draft) {
    if (draft && !window.confirm(t("discardForm"))) return;
    showForm(next);
  }
  function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name || name.length > 100) { setError("invalidName"); return; }
    let next: Config;
    if (page === "qualifications") {
      if (c.qualifications.some(q => q === name && q !== draft.originalId)) { setError("duplicateQualification"); return; }
      const old = draft.originalId;
      next = {
        ...c,
        qualifications: old === null ? [...c.qualifications, name] : c.qualifications.map(q => q === old ? name : q),
        employees: c.employees.map(e => ({ ...e, qualifications: e.qualifications.map(q => q === old ? name : q) })),
        positions: c.positions.map(p => ({ ...p, qualifications: p.qualifications.map(q => q === old ? name : q) })),
      };
    } else if (page === "shifts") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.start)) { setError("invalidStart"); return; }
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
    if (!window.confirm(t("removeConfirm", { name }))) return;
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
    <Heading as="h2" size="lg">{t(k.label)}</Heading>
    {page === "shifts" && <p>{t("shiftDescription")}</p>}
    {page === "employees" && <p>{t("employeeDescription")}</p>}
    {page === "positions" && <p>{t("positionDescription")}</p>}
    <div className="management-actions"><Button type="button" onClick={() => openForm(emptyDraft())}>{t("addNew")}</Button></div>
    {draft && <form className="item management-form" onSubmit={saveForm}>
      <Heading as="h3" size="md">{t(draft.originalId === null ? k.add : k.edit)}</Heading>
      {error && <p className="form-error" role="alert">{t(error)}</p>}
      <div className="form-fields"><label htmlFor="item-name">{t("name")}</label><Input id="item-name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} maxLength={100} required />
        {page === "shifts" && <><label htmlFor="shift-start">{t("start")}</label><Input id="shift-start" type="time" value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} required /></>}
      </div>
      {(page === "employees" || page === "positions") && <TagPicker label={t(page === "employees" ? "qualifications" : "eligibleQualifications")} noun="qualification" items={qualificationItems} selected={draft.qualifications} onToggle={id => setDraft({ ...draft, qualifications: toggle(draft.qualifications, id) })} />}
      {page === "employees" && <TagPicker label={t("cannotWork")} noun="shift" items={c.shifts} selected={draft.unavailableShifts} onToggle={id => setDraft({ ...draft, unavailableShifts: toggle(draft.unavailableShifts, id) })} />}
      {page === "positions" && c.shifts.map(shift => <div className="check-group" key={shift.id} role="group" aria-label={t("daysForShift", { name: shift.name })}><span>{`${shift.name} · ${shift.start}`}</span><div>{DAYS.map((name, day) => {
        const days = draft.shifts.find(s => s.shiftId === shift.id)?.days || [];
        const on = days.includes(day);
        return <Button key={name} type="button" size="sm" className={on ? "tag" : "secondary"} aria-pressed={on} onClick={() => {
          const next = toggle(days, day);
          setDraft({ ...draft, shifts: [...draft.shifts.filter(s => s.shiftId !== shift.id), ...(next.length ? [{ shiftId: shift.id, days: next }] : [])] });
        }}>{name}</Button>;
      })}</div></div>)}
      <div className="actions form-actions"><Button type="submit">{t("save")}</Button><Button type="button" className="secondary" onClick={() => showForm(null)}>{t("cancel")}</Button></div>
    </form>}
    <div className="table-wrap"><Table.Root native><thead><tr><th scope="col">{t("name")}</th>{page === "shifts" && <th scope="col">{t("start")}</th>}{page === "employees" && <><th scope="col">{t("qualifications")}</th><th scope="col">{t("unavailableShifts")}</th></>}{page === "positions" && <><th scope="col">{t("qualifications")}</th><th scope="col">{t("coverage")}</th></>}<th scope="col">{t("actions")}</th></tr></thead>
      <tbody>{rows.length === 0 ? <tr><td colSpan={page === "qualifications" ? 2 : page === "shifts" ? 3 : 4}>{t(k.empty)}</td></tr> : rows.map(row => {
        const shift = page === "shifts" ? c.shifts.find(s => s.id === row.id) : undefined;
        const employee = page === "employees" ? c.employees.find(e => e.id === row.id) : undefined;
        const position = page === "positions" ? c.positions.find(p => p.id === row.id) : undefined;
        const rowDraft: Draft = { ...emptyDraft(), originalId: row.id, name: row.name, start: shift?.start || "06:00", qualifications: [...(employee?.qualifications || position?.qualifications || [])], unavailableShifts: [...(employee?.unavailableShifts || [])], shifts: position?.shifts.map(s => ({ ...s, days: [...s.days] })) || [] };
        return <tr key={row.id}><td>{row.name}</td>
          {page === "shifts" && <td>{shift?.start}</td>}
          {page === "employees" && <><td>{employee?.qualifications.join(", ") || t("none")}</td><td>{employee?.unavailableShifts.map(id => c.shifts.find(s => s.id === id)?.name).join(", ") || t("none")}</td></>}
          {page === "positions" && <><td>{position?.qualifications.join(", ") || t("any")}</td><td>{position?.shifts.map(rule => `${c.shifts.find(s => s.id === rule.shiftId)?.name}: ${rule.days.map(day => DAYS[day]).join(", ")}`).join("; ") || t("none")}</td></>}
          <td className="row-actions"><Button type="button" className="icon-button" aria-label={t(k.editRow, { name: row.name })} title={t("edit")} onClick={() => openForm(rowDraft)}><Icon kind="edit" /></Button>
            {(page === "employees" || page === "positions") && <Button type="button" className="icon-button" aria-label={t(keys[page].copyRow, { name: row.name })} title={t("copy")} onClick={() => openForm({ ...rowDraft, originalId: null, name: copyName(row.name, rows.map(r => r.name)) })}><Icon kind="copy" /></Button>}
            <Button type="button" className="icon-button delete" aria-label={t(k.deleteRow, { name: row.name })} title={t("delete")} onClick={() => remove(row.id, row.name)}><Icon kind="delete" /></Button></td></tr>;
      })}</tbody></Table.Root></div>
  </Box>;
}

function TagPicker({ label, noun, items, selected, onToggle }: { label: string; noun: string; items: { id: string; name: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  const { t } = useI18n();
  const remaining = items.filter(item => !selected.includes(item.id));
  return <div className="check-group" role="group" aria-label={label}><span>{label}</span><div>
    {items.filter(item => selected.includes(item.id)).map(item => <Button key={item.id} type="button" size="sm" className="tag" aria-label={t("removeItem", { name: item.name })} title={t("remove")} onClick={() => onToggle(item.id)}>{item.name} ✕</Button>)}
    {items.length === 0 ? <em>{t("noneDefined")}</em> : remaining.length > 0 && <Select aria-label={t(noun === "shift" ? "addShift" : "addQualification")} value="" onChange={e => e.target.value && onToggle(e.target.value)}><option value="">{t(noun === "shift" ? "addShiftOption" : "addQualificationOption")}</option>{remaining.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}
  </div></div>;
}

function Icon({ kind }: { kind: "edit" | "delete" | "copy" }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{kind === "edit" ? <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></> : kind === "copy" ? <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></> : <><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /><path d="M10 10v6M14 10v6" /></>}</svg>;
}
