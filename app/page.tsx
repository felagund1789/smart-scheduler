"use client";

import { useEffect, useRef, useState } from "react";
import { buildModel, configErrors, DAYS, emptyConfig, makeSlots, monthDays, validateSchedule, type Config, type Schedule, type Store } from "@/lib/scheduler";
import { parseStore } from "@/lib/storage";

const KEY = "smart-scheduler-v1";
const fresh = (): Store => ({ version: 1, config: emptyConfig(), schedules: [] });
const toggle = <T,>(values: T[], value: T) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];

export default function Home() {
  const [store, setStore] = useState<Store>(fresh);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState<string[]>([]);
  const [month, setMonth] = useState("");
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [newQualification, setNewQualification] = useState("");
  const [newEmployee, setNewEmployee] = useState("");
  const [newShift, setNewShift] = useState("");
  const [newStart, setNewStart] = useState("06:00");
  const [newPosition, setNewPosition] = useState("");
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
  function updateConfig(config: Config) { if (save({ ...store, config })) { setMessage(""); setDetails([]); } }
  function addName(value: string, action: (name: string) => void, clear: () => void) {
    const name = value.trim();
    if (!name || name.length > 100) { setMessage("Enter a name between 1 and 100 characters."); return; }
    action(name); clear();
  }
  function removeConfirmed(name: string) { return window.confirm(`Remove ${name} from the current configuration? Saved schedules will not change.`); }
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
      if (!window.confirm("Replace all current configuration and saved schedules with this backup?")) return;
      if (save(next)) { setSelected(""); setDraft(null); setMessage("Backup restored."); setDetails([]); }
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
    {message && <div className="feedback" role="status"><strong>{message}</strong>{details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</div>}
    <fieldset disabled={!ready || working} className="workspace">
      <section><h2>1. Set up your team</h2><p>Each employee works exactly five 8-hour shifts per Monday–Sunday week. They may work at most one shift per day.</p>
        <h3>Qualifications</h3><div className="add"><label htmlFor="qualification">Qualification name</label><input id="qualification" value={newQualification} onChange={e => setNewQualification(e.target.value)} placeholder="e.g. Cook" /><button onClick={() => addName(newQualification, name => { if (c.qualifications.includes(name)) { setMessage("That qualification already exists."); return; } updateConfig({ ...c, qualifications: [...c.qualifications, name] }); }, () => setNewQualification(""))}>Add</button></div>
        <div className="chips">{c.qualifications.map(q => <span className="chip" key={q}>{q} <button aria-label={`Remove qualification ${q}`} onClick={() => { if (removeConfirmed(q)) updateConfig({ ...c, qualifications: c.qualifications.filter(x => x !== q), employees: c.employees.map(e => ({ ...e, qualifications: e.qualifications.filter(x => x !== q) })), positions: c.positions.map(p => ({ ...p, qualifications: p.qualifications.filter(x => x !== q) })) }); }}>×</button></span>)}</div>
        <h3>Shift types</h3><p>All shifts last 8 hours. Start times determine whether consecutive shifts touch or overlap.</p><div className="add"><label htmlFor="shift">Shift name</label><input id="shift" value={newShift} onChange={e => setNewShift(e.target.value)} placeholder="e.g. Morning" /><label htmlFor="start">Start</label><input id="start" type="time" value={newStart} onChange={e => setNewStart(e.target.value)} /><button onClick={() => addName(newShift, name => { if (!newStart) { setMessage("Choose a start time."); return; } updateConfig({ ...c, shifts: [...c.shifts, { id: crypto.randomUUID(), name, start: newStart }] }); }, () => setNewShift(""))}>Add</button></div>
        <div className="chips">{c.shifts.map(s => <span className="chip" key={s.id}>{s.name} · {s.start} <button aria-label={`Remove shift ${s.name}`} onClick={() => { if (removeConfirmed(s.name)) updateConfig({ ...c, shifts: c.shifts.filter(x => x.id !== s.id), employees: c.employees.map(e => ({ ...e, unavailableShifts: e.unavailableShifts.filter(x => x !== s.id) })), positions: c.positions.map(p => ({ ...p, shifts: p.shifts.filter(x => x.shiftId !== s.id) })) }); }}>×</button></span>)}</div>
        <h3>Employees</h3><div className="add"><label htmlFor="employee">Employee name</label><input id="employee" value={newEmployee} onChange={e => setNewEmployee(e.target.value)} placeholder="e.g. Alex" /><button onClick={() => addName(newEmployee, name => updateConfig({ ...c, employees: [...c.employees, { id: crypto.randomUUID(), name, qualifications: [], unavailableShifts: [] }] }), () => setNewEmployee(""))}>Add</button></div>
        {c.employees.map(employee => <article className="item" key={employee.id}><div className="item-heading"><strong>{employee.name}</strong><button className="text-button" onClick={() => { if (removeConfirmed(employee.name)) updateConfig({ ...c, employees: c.employees.filter(e => e.id !== employee.id) }); }}>Remove</button></div>
          <CheckGroup label="Qualifications" items={c.qualifications.map(q => ({ id: q, name: q }))} selected={employee.qualifications} onToggle={id => updateConfig({ ...c, employees: c.employees.map(e => e.id === employee.id ? { ...e, qualifications: toggle(e.qualifications, id) } : e) })} />
          <CheckGroup label="Cannot work these shifts" items={c.shifts} selected={employee.unavailableShifts} onToggle={id => updateConfig({ ...c, employees: c.employees.map(e => e.id === employee.id ? { ...e, unavailableShifts: toggle(e.unavailableShifts, id) } : e) })} />
        </article>)}
      </section>
      <section><h2>2. Define coverage</h2><p>Each selected shift requires one employee. If qualifications are selected, an employee needs <strong>any one</strong> of them; leave empty for any employee.</p>
        <div className="add"><label htmlFor="position">Position name</label><input id="position" value={newPosition} onChange={e => setNewPosition(e.target.value)} placeholder="e.g. Kitchen" /><button onClick={() => addName(newPosition, name => updateConfig({ ...c, positions: [...c.positions, { id: crypto.randomUUID(), name, qualifications: [], shifts: [] }] }), () => setNewPosition(""))}>Add</button></div>
        {c.positions.map(position => <article className="item" key={position.id}><div className="item-heading"><strong>{position.name}</strong><button className="text-button" onClick={() => { if (removeConfirmed(position.name)) updateConfig({ ...c, positions: c.positions.filter(p => p.id !== position.id) }); }}>Remove</button></div>
          <CheckGroup label="Eligible qualifications (any)" items={c.qualifications.map(q => ({ id: q, name: q }))} selected={position.qualifications} onToggle={id => updateConfig({ ...c, positions: c.positions.map(p => p.id === position.id ? { ...p, qualifications: toggle(p.qualifications, id) } : p) })} />
          {c.shifts.map(shift => <CheckGroup key={shift.id} label={`${shift.name} · ${shift.start}`} items={DAYS.map((name, i) => ({ id: String(i), name }))} selected={(position.shifts.find(s => s.shiftId === shift.id)?.days || []).map(String)} onToggle={id => updateConfig({ ...c, positions: c.positions.map(p => {
            if (p.id !== position.id) return p;
            const days = toggle(p.shifts.find(s => s.shiftId === shift.id)?.days || [], Number(id));
            return { ...p, shifts: [...p.shifts.filter(s => s.shiftId !== shift.id), ...(days.length ? [{ shiftId: shift.id, days }] : [])] };
          }) })} />)}
        </article>)}
      </section>
      <section><h2>3. Generate a schedule</h2><p>Full Monday–Sunday weeks are included, even when they extend into another month. Each month is an independent snapshot: overlapping weeks in different saved schedules are not synchronized. Check neighboring schedules before using them together.</p>
        <div className="add"><label htmlFor="month">Month</label><input id="month" type="month" value={month} onChange={e => setMonth(e.target.value)} /><button onClick={generate}>Generate schedule</button></div>
      </section>
      <section><h2>4. Schedule history</h2><p>Saved schedules retain the configuration used to create them. To swap shifts, make all changes first, then save them together.</p>
        <label htmlFor="history">Saved month</label>{" "}<select id="history" value={selected} onChange={e => selectSchedule(e.target.value)}><option value="">Select a schedule</option>{store.schedules.map(s => <option key={s.month} value={s.month}>{s.month}</option>)}</select>
        {schedule && <><div className="actions schedule-actions"><button onClick={() => saveDraft(schedule)} disabled={!draft}>Save changes</button><button className="secondary" onClick={() => { setDraft(null); setDetails([]); setMessage("Edits discarded."); }} disabled={!draft}>Discard changes</button><button className="text-button" onClick={() => { if (window.confirm(`Delete the saved schedule for ${schedule.month}?`) && save({ ...store, schedules: store.schedules.filter(s => s.month !== schedule.month) })) { setSelected(""); setDraft(null); setMessage("Schedule deleted."); } }}>Delete schedule</button></div>
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Position</th><th>Shift</th><th>Employee</th></tr></thead><tbody>{slots.map(slot => <tr key={slot.id}><td>{slot.date} · {DAYS[(new Date(`${slot.date}T00:00:00Z`).getUTCDay() + 6) % 7]}</td><td>{schedule.config.positions.find(p => p.id === slot.positionId)?.name}</td><td>{schedule.config.shifts.find(s => s.id === slot.shiftId)?.name}</td><td><select aria-label={`${slot.date} ${schedule.config.positions.find(p => p.id === slot.positionId)?.name} ${schedule.config.shifts.find(s => s.id === slot.shiftId)?.name}`} value={(draft || schedule.assignments)[slot.id] || ""} onChange={e => setDraft({ ...(draft || schedule.assignments), [slot.id]: e.target.value })}><option value="">Unassigned</option>{schedule.config.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}</select></td></tr>)}</tbody></table></div></>}
      </section>
    </fieldset>
    {working && <button className="secondary" onClick={() => { worker.current?.terminate(); worker.current = null; setWorking(false); setMessage("Generation cancelled; no schedule was saved."); }}>Cancel generation</button>}
  </main>;
}

function CheckGroup({ label, items, selected, onToggle }: { label: string; items: { id: string; name: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  return <div className="check-group"><span>{label}</span><div>{items.length ? items.map(item => <label key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={() => onToggle(item.id)} /> {item.name}</label>) : <em>None defined</em>}</div></div>;
}
