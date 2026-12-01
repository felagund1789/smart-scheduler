"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Button, Heading, Input, Text } from "@chakra-ui/react";
import { buildModel, configErrors, emptyConfig, monthDays, validateSchedule, type Config, type Schedule, type Store } from "@/lib/scheduler";
import { parseStore } from "@/lib/storage";
import { Management } from "./management";
import { ScheduleCalendar } from "./schedule-calendar";
import { Navigation } from "./navigation";
import { Select } from "./select";

const KEY = "smart-scheduler-v1";
const fresh = (): Store => ({ version: 1, config: emptyConfig(), schedules: [] });
export type Page = "qualifications" | "shifts" | "employees" | "positions" | "schedule";

export default function SchedulerApp({ page }: { page: Page }) {
  const [store, setStore] = useState<Store>(fresh);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [details, setDetails] = useState<string[]>([]);
  const [monthNumber, setMonthNumber] = useState("");
  const [year, setYear] = useState("");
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
    const month = `${year}-${monthNumber}`;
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

  return <>
    <Navigation page={page} ready={ready} working={working} onExport={exportData} onRestore={() => file.current?.click()}
      canLeave={() => !((working && !window.confirm("Cancel schedule generation and leave this page?")) || ((draft || editing) && !window.confirm("Discard unsaved edits?")))} />
    <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => void importData(e.target.files?.[0])} />
    <Box as="main" ml={{ base: 0, md: "256px" }} px={{ base: "4", md: "10" }} py={{ base: "8", md: "12" }} maxW="1600px">
    <Text color="accent.700" fontSize="xs" fontWeight="bold" letterSpacing="0.14em">LOCAL-FIRST STAFF PLANNING</Text>
    <Heading as="h1" size="3xl" color="primary.900" mt="2">Smart Scheduler</Heading>
    <Text color="secondary.700" mt="2" mb="6">Build a schedule that respects your team and coverage requirements.</Text>
    <Box className="notice">Data stays in this browser on this device. Export backups regularly; clearing browser data deletes your schedules.</Box>
    {message && <Box className="feedback" role="status"><strong>{message}</strong>{details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</Box>}
    <fieldset disabled={!ready || working} className="workspace">
      {page !== "schedule" ? <Management key={`${page}-${restoreVersion}`} page={page} config={c} onSave={updateConfig} onEditingChange={setEditing} /> : <>
      <Box as="section"><Heading as="h2" size="lg">Generate a schedule</Heading><Text>Full Monday–Sunday weeks are included, even when they extend into another month. Each month is an independent snapshot: overlapping weeks in different saved schedules are not synchronized. Check neighboring schedules before using them together.</Text>
        <div className="add"><label htmlFor="month">Month</label><Select id="month" value={monthNumber} onChange={e => setMonthNumber(e.target.value)}><option value="">Select a month</option>{["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((name, i) => <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>)}</Select><label htmlFor="year">Year</label><Input id="year" type="text" inputMode="numeric" placeholder="YYYY" maxLength={4} value={year} onChange={e => setYear(e.target.value)} /><Button onClick={generate}>Generate schedule</Button></div>
      </Box>
      <Box as="section"><Heading as="h2" size="lg">Schedule history</Heading><Text>Saved schedules retain the configuration used to create them. To swap shifts, make all changes first, then save them together.</Text>
        <label htmlFor="history">Saved month</label>{" "}<Select id="history" value={selected} onChange={e => selectSchedule(e.target.value)}><option value="">Select a schedule</option>{store.schedules.map(s => <option key={s.month} value={s.month}>{s.month}</option>)}</Select>
        {schedule && <><div className="actions schedule-actions"><Button onClick={() => saveDraft(schedule)} disabled={!draft}>Save changes</Button><Button className="secondary" onClick={() => { setDraft(null); setDetails([]); setMessage("Edits discarded."); }} disabled={!draft}>Discard changes</Button><Button className="text-button" onClick={() => { if (window.confirm(`Delete the saved schedule for ${schedule.month}?`) && save({ ...store, schedules: store.schedules.filter(s => s.month !== schedule.month) })) { setSelected(""); setDraft(null); setMessage("Schedule deleted."); } }}>Delete schedule</Button></div>
          <ScheduleCalendar schedule={schedule} assignments={draft || schedule.assignments} onChange={(slotId, employeeId) => setDraft({ ...(draft || schedule.assignments), [slotId]: employeeId })} /></>}
      </Box></>}
    </fieldset>
    {working && <Button className="secondary" onClick={() => { worker.current?.terminate(); worker.current = null; setWorking(false); setMessage("Generation cancelled; no schedule was saved."); }}>Cancel generation</Button>}
  </Box></>;
}
