"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { buildModel, configErrors, DAYS, emptyConfig, makeSlots, monthDays, validateSchedule, type Config, type Schedule, type Store } from "@/lib/scheduler";
import { parseStore } from "@/lib/storage";
import { Management } from "./management";

const KEY = "smart-scheduler-v1";
const fresh = (): Store => ({ version: 1, config: emptyConfig(), schedules: [] });
export type Page = "qualifications" | "shifts" | "employees" | "positions" | "schedule";
const pages: { id: Page; label: string; href: string }[] = [
  { id: "qualifications", label: "Qualifications", href: "/qualifications" },
  { id: "shifts", label: "Shifts", href: "/shifts" },
  { id: "employees", label: "Employees", href: "/employees" },
  { id: "positions", label: "Positions", href: "/positions" },
  { id: "schedule", label: "Schedule", href: "/" },
];

export default function SchedulerApp({ page }: { page: Page }) {
  const [store, setStore] = useState<Store>(fresh);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState<string[]>([]);
  const [month, setMonth] = useState("");
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [editing, setEditing] = useState(false);
  const [restoreVersion, setRestoreVersion] = useState(0);
  const worker = useRef<Worker | null>(null);
  const file = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      // Local storage is only available after the browser hydrates the page.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setStore(parseStore(saved));
      setReady(true);
    } catch (error) {
      setMessage(`Could not load local data: ${error instanceof Error ? error.message : String(error)}. Restore a backup before making changes.`);
    }
    return () => worker.current?.terminate();
  }, []);

  useEffect(() => {
    if (!draft && !editing && !working) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft, editing, working]);

  function save(next: Store) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      setStore(next);
      setReady(true);
      return true;
    } catch (error) {
      setMessage(`Could not save data on this device: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  function updateConfig(config: Config) { if (save({ ...store, config })) { setMessage(""); setDetails([]); return true; } return false; }
  function selectSchedule(value: string) {
    if (draft && !window.confirm("Discard unsaved schedule edits?")) return;
    setSelected(value); setDraft(null); setDetails([]); setMessage("");
  }
  function generate() {
    const errors = configErrors(store.config);
    try { monthDays(month); } catch { errors.push("Choose a valid month."); }
    if (errors.length) { setMessage("Fix the configuration before generating."); setDetails(errors); return; }
    if (store.schedules.some(s => s.month === month) && !window.confirm(`Replace the saved schedule for ${month}?`)) return;
    if (draft && !window.confirm("Discard unsaved schedule edits?")) return;
    const config = structuredClone(store.config);
    const model = buildModel(config, month, false);
    const relaxed = buildModel(config, month, true);
    setWorking(true); setMessage("Generating schedule…"); setDetails([]);
    const w = new Worker("/solver-worker.js", { type: "module" });
    worker.current = w;
    const finish = () => { w.terminate(); worker.current = null; setWorking(false); };
    w.onerror = event => { finish(); setMessage(`Could not start the solver: ${event.message}`); };
    w.onmessage = ({ data }: MessageEvent<{ status: string; assignments?: Record<string, string>; message?: string; shortfalls?: string[] }>) => {
      finish();
      if (data.status === "success" && data.assignments) {
        const schedule = { month, config, assignments: data.assignments };
        const problems = validateSchedule(schedule);
        if (problems.length) { setMessage("The solver returned an invalid schedule; nothing was saved."); setDetails(problems); return; }
        if (save({ ...store, schedules: [...store.schedules.filter(s => s.month !== month), schedule].sort((a, b) => b.month.localeCompare(a.month)) })) {
          setSelected(month); setDraft(null); setMessage(`Schedule for ${month} generated and saved.`);
        }
      } else if (data.status === "infeasible") {
        setMessage("No valid schedule exists. One minimum combined relaxation of coverage and weekly shift counts is shown below; eligibility, one shift per day and rest remain enforced. Other combinations may also resolve the conflict.");
        setDetails(data.shortfalls || []);
      } else setMessage(data.message || "The solver returned an unexpected response.");
    };
    w.postMessage({ model, relaxed });
  }
  function saveDraft(schedule: Schedule) {
    if (!draft) return;
    const updated = { ...schedule, assignments: draft };
    const problems = validateSchedule(updated);
    if (problems.length) { setMessage("Changes were not saved. Fix these violations:"); setDetails(problems); return; }
    if (save({ ...store, schedules: store.schedules.map(s => s.month === schedule.month ? updated : s) })) { setDraft(null); setMessage("Schedule changes saved."); setDetails([]); }
  }
  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(store, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "smart-scheduler-backup.json"; a.click(); URL.revokeObjectURL(url);
  }
  async function importData(f: File | undefined) {
    if (!f) return;
    try {
      const next = parseStore(await f.text());
      if ((draft || editing) && !window.confirm("Discard unsaved edits?")) return;
      if (!window.confirm("Replace all current configuration and saved schedules with this backup?")) return;
      if (save(next)) { setSelected(""); setDraft(null); setEditing(false); setRestoreVersion(v => v + 1); setMessage("Backup restored."); setDetails([]); }
    } catch (error) { setMessage(`Backup not restored: ${error instanceof Error ? error.message : String(error)}`); setDetails([]); }
    finally { if (file.current) file.current.value = ""; }
  }
  const c = store.config;
  const schedule = store.schedules.find(s => s.month === selected);
  const slots = schedule ? makeSlots(schedule.config, schedule.month) : [];

  return <main>
    <header><div><p className="eyebrow">LOCAL-FIRST STAFF PLANNING</p><h1>Smart Scheduler</h1><p>Build a schedule that respects your team and coverage requirements.</p></div>
      <div className="actions"><button type="button" className="secondary" onClick={exportData} disabled={!ready || working}>Export backup</button><button type="button" className="secondary" onClick={() => file.current?.click()} disabled={working}>Restore backup</button><input ref={file} type="file" accept="application/json,.json" hidden onChange={e => void importData(e.target.files?.[0])} /></div>
    </header>
    <p className="notice">Data stays in this browser on this device. Export backups regularly; clearing browser data deletes your schedules.</p>
    <nav className="navigation" aria-label="Management pages">{pages.map(item => <Link key={item.id} href={item.href} aria-current={page === item.id ? "page" : undefined} onClick={e => {
      if (item.id !== page && ((working && !window.confirm("Cancel schedule generation and leave this page?")) || ((draft || editing) && !window.confirm("Discard unsaved edits?")))) e.preventDefault();
    }}>{item.label}</Link>)}</nav>
    {message && <div className="feedback" role="status"><strong>{message}</strong>{details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</div>}
    <fieldset disabled={!ready || working} className="workspace">
      {page !== "schedule" ? <Management key={`${page}-${restoreVersion}`} page={page} config={c} onSave={updateConfig} onEditingChange={setEditing} /> : <>
      <section><h2>Generate a schedule</h2><p>Full Monday–Sunday weeks are included, even when they extend into another month. Each month is an independent snapshot: overlapping weeks in different saved schedules are not synchronized. Check neighboring schedules before using them together.</p>
        <div className="add"><label htmlFor="month">Month</label><input id="month" type="month" value={month} onChange={e => setMonth(e.target.value)} /><button onClick={generate}>Generate schedule</button></div>
      </section>
      <section><h2>Schedule history</h2><p>Saved schedules retain the configuration used to create them. To swap shifts, make all changes first, then save them together.</p>
        <label htmlFor="history">Saved month</label>{" "}<select id="history" value={selected} onChange={e => selectSchedule(e.target.value)}><option value="">Select a schedule</option>{store.schedules.map(s => <option key={s.month} value={s.month}>{s.month}</option>)}</select>
        {schedule && <><div className="actions schedule-actions"><button onClick={() => saveDraft(schedule)} disabled={!draft}>Save changes</button><button className="secondary" onClick={() => { setDraft(null); setDetails([]); setMessage("Edits discarded."); }} disabled={!draft}>Discard changes</button><button className="text-button" onClick={() => { if (window.confirm(`Delete the saved schedule for ${schedule.month}?`) && save({ ...store, schedules: store.schedules.filter(s => s.month !== schedule.month) })) { setSelected(""); setDraft(null); setMessage("Schedule deleted."); } }}>Delete schedule</button></div>
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Position</th><th>Shift</th><th>Employee</th></tr></thead><tbody>{slots.map(slot => <tr key={slot.id}><td>{slot.date} · {DAYS[(new Date(`${slot.date}T00:00:00Z`).getUTCDay() + 6) % 7]}</td><td>{schedule.config.positions.find(p => p.id === slot.positionId)?.name}</td><td>{schedule.config.shifts.find(s => s.id === slot.shiftId)?.name}</td><td><select aria-label={`${slot.date} ${schedule.config.positions.find(p => p.id === slot.positionId)?.name} ${schedule.config.shifts.find(s => s.id === slot.shiftId)?.name}`} value={(draft || schedule.assignments)[slot.id] || ""} onChange={e => setDraft({ ...(draft || schedule.assignments), [slot.id]: e.target.value })}><option value="">Unassigned</option>{schedule.config.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></td></tr>)}</tbody></table></div></>}
      </section></>}
    </fieldset>
    {working && <button className="secondary" onClick={() => { worker.current?.terminate(); worker.current = null; setWorking(false); setMessage("Generation cancelled; no schedule was saved."); }}>Cancel generation</button>}
  </main>;
}
