"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Button, Heading, Text } from "@chakra-ui/react";
import { buildModel, configErrors, emptyConfig, monthDays, monthLabel, validateSchedule, type Config, type Schedule, type Store } from "@/lib/scheduler";
import { parseStore } from "@/lib/storage";
import { useI18n } from "@/lib/i18n";
import { MessageError, type AppMessage } from "@/lib/i18n/messages";
import { Management } from "./management";
import { ScheduleCalendar } from "./schedule-calendar";
import { Navigation } from "./navigation";

const KEY = "smart-scheduler-v1";
const fresh = (): Store => ({ version: 1, config: emptyConfig(), schedules: [] });
const currentMonth = () => {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};
function adjacentMonth(month: string, offset: number) {
  const [year, value] = month.split("-").map(Number);
  const index = year * 12 + value - 1 + offset;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String(index % 12 + 1).padStart(2, "0")}`;
}
export type Page = "qualifications" | "shifts" | "employees" | "positions" | "schedule";

export default function SchedulerApp({ page }: { page: Page }) {
  const { t } = useI18n();
  const [store, setStore] = useState<Store>(fresh);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState<string | AppMessage | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [editing, setEditing] = useState(false);
  const [restoreVersion, setRestoreVersion] = useState(0);
  const worker = useRef<Worker | null>(null);
  const file = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // Choose the month in the user's time zone after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected(currentMonth());
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setStore(parseStore(saved));
      setReady(true);
    } catch (error) {
      setLoadError(error instanceof MessageError ? error.detail : error instanceof Error ? error.message : String(error));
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
      setLoadError(null);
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
    if (selected < currentMonth()) {
      setMessage("Schedules cannot be generated for past months.");
      setDetails([]);
      return;
    }
    const errors = configErrors(store.config);
    const month = selected;
    try { monthDays(month); } catch { errors.push({ key: "invalidMonth" }); }
    if (errors.length) { setMessage("Fix the configuration before generating."); setDetails(errors.map(error => t(error.key, error.params))); return; }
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
    w.onmessage = ({ data }: MessageEvent<{ status: string; assignments?: Record<string, string>; message?: AppMessage; shortfalls?: { label: AppMessage; amount: number }[] }>) => {
      finish();
      if (data.status === "success" && data.assignments) {
        const schedule = { month, config, assignments: data.assignments };
        const problems = validateSchedule(schedule);
        if (problems.length) { setMessage("The solver returned an invalid schedule; nothing was saved."); setDetails(problems.map(problem => t(problem.key, problem.params))); return; }
        if (save({ ...store, schedules: [...store.schedules.filter(s => s.month !== month), schedule].sort((a, b) => b.month.localeCompare(a.month)) })) {
          setSelected(month); setDraft(null); setMessage(`Schedule for ${month} generated and saved.`);
        }
      } else if (data.status === "infeasible") {
        setMessage("No valid schedule exists. One minimum combined relaxation of coverage and weekly shift counts is shown below; eligibility, one shift per day and rest remain enforced. Other combinations may also resolve the conflict.");
        setDetails((data.shortfalls || []).map(({ label, amount }) => t("shortfall", { label: t(label.key, label.params), amount })));
      } else setMessage(data.message ? t(data.message.key, data.message.params) : t("unexpectedSolver"));
    };
    w.postMessage({ model, relaxed });
  }
  function saveDraft(schedule: Schedule) {
    if (!draft) return;
    const updated = { ...schedule, assignments: draft };
    const problems = validateSchedule(updated);
    if (problems.length) { setMessage("Changes were not saved. Fix these violations:"); setDetails(problems.map(problem => t(problem.key, problem.params))); return; }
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
      if (save(next)) { setDraft(null); setEditing(false); setRestoreVersion(v => v + 1); setMessage("Backup restored."); setDetails([]); }
    } catch (error) {
      const detail = error instanceof MessageError ? t(error.detail.key, error.detail.params) : error instanceof Error ? error.message : String(error);
      setMessage(t("restoreFailed", { error: detail })); setDetails([]);
    }
    finally { if (file.current) file.current.value = ""; }
  }
  const c = store.config;
  const schedule = store.schedules.find(s => s.month === selected);
  const feedback = message || (loadError === null ? "" : t("loadFailed", { error: typeof loadError === "string" ? loadError : t(loadError.key, loadError.params) }));

  return <>
    <Navigation page={page} ready={ready} working={working} onExport={exportData} onRestore={() => file.current?.click()}
      canLeave={() => !((working && !window.confirm("Cancel schedule generation and leave this page?")) || ((draft || editing) && !window.confirm("Discard unsaved edits?")))} />
    <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => void importData(e.target.files?.[0])} />
    <Box as="main" ml={{ base: 0, md: "256px" }} px={{ base: "4", md: "10" }} py={{ base: "8", md: "12" }} maxW="1600px">
    <Text color="accent.700" fontSize="xs" fontWeight="bold" letterSpacing="0.14em">LOCAL-FIRST STAFF PLANNING</Text>
    <Heading as="h1" size="3xl" color="primary.900" mt="2">Smart Scheduler</Heading>
    <Text color="secondary.700" mt="2" mb="6">Build a schedule that respects your team and coverage requirements.</Text>
    <Box className="notice">Data stays in this browser on this device. Export backups regularly; clearing browser data deletes your schedules.</Box>
    {feedback && <Box className="feedback" role="status"><strong>{feedback}</strong>{details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</Box>}
    <fieldset disabled={!ready || working} className="workspace">
      {page !== "schedule" ? <Management key={`${page}-${restoreVersion}`} page={page} config={c} onSave={updateConfig} onEditingChange={setEditing} /> :
      <Box as="section"><Heading as="h2" size="lg">Schedule</Heading><Text>Full Monday–Sunday weeks are included. Each month is an independent snapshot: overlapping weeks in different saved schedules are not synchronized. Check neighboring schedules before using them together.</Text>
        {selected && <>
        <div className="month-navigation">
          <Button className="secondary" aria-label="Previous month" disabled={selected <= "0100-01"} onClick={() => selectSchedule(adjacentMonth(selected, -1))}>‹</Button>
          <Heading as="h3" size="md" aria-live="polite">{monthLabel(selected)}</Heading>
          <Button className="secondary" aria-label="Next month" disabled={selected >= "9998-12"} onClick={() => selectSchedule(adjacentMonth(selected, 1))}>›</Button>
        </div>
        <div className="actions schedule-actions"><Button onClick={generate} disabled={selected < currentMonth()}>{schedule ? "Regenerate schedule" : "Generate schedule"}</Button>
          {selected < currentMonth() && <Text color="secondary.700">Past months cannot be generated.</Text>}
        </div>
        {!schedule && <Text>No schedule saved for this month.</Text>}
        {schedule && <><div className="actions schedule-actions"><Button onClick={() => saveDraft(schedule)} disabled={!draft}>Save changes</Button><Button className="secondary" onClick={() => { setDraft(null); setDetails([]); setMessage("Edits discarded."); }} disabled={!draft}>Discard changes</Button><Button className="text-button" onClick={() => { if (window.confirm(`Delete the saved schedule for ${schedule.month}?`) && save({ ...store, schedules: store.schedules.filter(s => s.month !== schedule.month) })) { setDraft(null); setDetails([]); setMessage("Schedule deleted."); } }}>Delete schedule</Button></div>
          <Text>Saved schedules retain their original configuration. Make all changes before saving swaps together.</Text></>}
        <ScheduleCalendar month={selected} schedule={schedule} assignments={draft || schedule?.assignments || {}} onChange={(slotId, employeeId) => {
          if (schedule) setDraft({ ...(draft || schedule.assignments), [slotId]: employeeId });
        }} />
        </>}
      </Box>}
    </fieldset>
    {working && <Button className="secondary" onClick={() => { worker.current?.terminate(); worker.current = null; setWorking(false); setMessage("Generation cancelled; no schedule was saved."); }}>Cancel generation</Button>}
  </Box></>;
}
