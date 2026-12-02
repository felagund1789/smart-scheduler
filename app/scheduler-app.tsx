"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Button, Heading, Text } from "@chakra-ui/react";
import { buildModel, carriedAssignments, configErrors, emptyConfig, monthDays, monthLabel, validateSchedule, type Config, type Schedule, type Store } from "@/lib/scheduler";
import { parseStore } from "@/lib/storage";
import { useI18n } from "@/lib/i18n";
import { MessageError, type AppMessage } from "@/lib/i18n/messages";
import { Management } from "./management";
import { ScheduleCalendar } from "./schedule-calendar";
import { PrintSchedule } from "./print-schedule";
import { Navigation } from "./navigation";
import { Select } from "./select";
import { HelpScreen } from "./help-screen";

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
export type Page = "qualifications" | "shifts" | "employees" | "positions" | "schedule" | "help";

export default function SchedulerApp({ page }: { page: Page }) {
  const { locale, t } = useI18n();
  const [store, setStore] = useState<Store>(fresh);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState<string | AppMessage | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState("");
  const [printEmployee, setPrintEmployee] = useState("");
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
      setMessage(t("saveFailed", { error: error instanceof Error ? error.message : String(error) }));
      return false;
    }
  }
  function updateConfig(config: Config) { if (save({ ...store, config })) { setMessage(""); setDetails([]); return true; } return false; }
  function selectSchedule(value: string) {
    if (draft && !window.confirm(t("discardScheduleEdits"))) return;
    setSelected(value); setPrintEmployee(""); setDraft(null); setDetails([]); setMessage("");
  }
  function generate() {
    if (selected < currentMonth()) {
      setMessage(t("pastGeneration"));
      setDetails([]);
      return;
    }
    const errors = configErrors(store.config);
    const month = selected;
    try { monthDays(month); } catch { errors.push({ key: "invalidMonth" }); }
    if (errors.length) { setMessage(t("fixConfiguration")); setDetails(errors.map(error => t(error.key, error.params))); return; }
    if (store.schedules.some(s => s.month === month) && !window.confirm(t("replaceSchedule", { month }))) return;
    if (draft && !window.confirm(t("discardScheduleEdits"))) return;
    const config = structuredClone(store.config);
    const fixed = carriedAssignments(store.schedules, month);
    const model = buildModel(config, month, false, fixed);
    const relaxed = buildModel(config, month, true, fixed);
    setWorking(true); setMessage(t("generating")); setDetails([]);
    const w = new Worker("/solver-worker.js", { type: "module" });
    worker.current = w;
    const finish = () => { w.terminate(); worker.current = null; setWorking(false); };
    w.onerror = event => { finish(); setMessage(t("solverStartFailed", { error: event.message })); };
    w.onmessage = ({ data }: MessageEvent<{ status: string; assignments?: Record<string, string>; message?: AppMessage; shortfalls?: { label: AppMessage; amount: number }[] }>) => {
      finish();
      if (data.status === "success" && data.assignments) {
        const schedule = { month, config, assignments: data.assignments };
        const problems = validateSchedule(schedule);
        if (problems.length) { setMessage(t("invalidSolverSchedule")); setDetails(problems.map(problem => t(problem.key, problem.params))); return; }
        if (save({ ...store, schedules: [...store.schedules.filter(s => s.month !== month), schedule].sort((a, b) => b.month.localeCompare(a.month)) })) {
          setSelected(month); setDraft(null); setMessage(t("scheduleGenerated", { month }));
        }
      } else if (data.status === "infeasible") {
        setMessage(t("infeasible"));
        setDetails((data.shortfalls || []).map(({ label, amount }) => t("shortfall", { label: t(label.key, label.params), amount })));
      } else setMessage(data.message ? t(data.message.key, data.message.params) : t("unexpectedSolver"));
    };
    w.postMessage({ model, relaxed });
  }
  function saveDraft(schedule: Schedule) {
    if (!draft) return;
    const updated = { ...schedule, assignments: draft };
    const problems = validateSchedule(updated);
    if (problems.length) { setMessage(t("changesInvalid")); setDetails(problems.map(problem => t(problem.key, problem.params))); return; }
    if (save({ ...store, schedules: store.schedules.map(s => s.month === schedule.month ? updated : s) })) { setDraft(null); setMessage(t("changesSaved")); setDetails([]); }
  }
  function exportData() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(store, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "smart-scheduler-backup.json"; a.click(); URL.revokeObjectURL(url);
  }
  async function importData(f: File | undefined) {
    if (!f) return;
    try {
      const next = parseStore(await f.text());
      if ((draft || editing) && !window.confirm(t("discardEdits"))) return;
      if (!window.confirm(t("restoreConfirm"))) return;
      if (save(next)) { setDraft(null); setEditing(false); setRestoreVersion(v => v + 1); setMessage(t("restored")); setDetails([]); }
    } catch (error) {
      const detail = error instanceof MessageError ? t(error.detail.key, error.detail.params) : error instanceof Error ? error.message : String(error);
      setMessage(t("restoreFailed", { error: detail })); setDetails([]);
    }
    finally { if (file.current) file.current.value = ""; }
  }
  const c = store.config;
  const schedule = store.schedules.find(s => s.month === selected);
  const printEmployeeId = schedule?.config.employees.some(employee => employee.id === printEmployee) ? printEmployee : "";
  const feedback = message || (loadError === null ? "" : t("loadFailed", { error: typeof loadError === "string" ? loadError : t(loadError.key, loadError.params) }));

  return <>
    <Navigation page={page} ready={ready} working={working} onExport={exportData} onRestore={() => file.current?.click()}
      canLeave={() => !((working && !window.confirm(t("cancelLeave"))) || ((draft || editing) && !window.confirm(t("discardEdits"))))} />
    <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => void importData(e.target.files?.[0])} />
    <Box as="main" ml={{ base: 0, md: "256px" }} px={{ base: "4", md: "10" }} py={{ base: "8", md: "12" }} maxW="1600px">
    <Text color="accent.700" fontSize="xs" fontWeight="bold" letterSpacing="0.14em">{t("taglineUpper")}</Text>
    <Heading as="h1" size="3xl" color="primary.900" mt="2">Smart Scheduler</Heading>
    <Text color="secondary.700" mt="2" mb="6">{t("introduction")}</Text>
    <Box className="notice">{t("privacy")}</Box>
    {feedback && <Box className="feedback" role="status"><strong>{feedback}</strong>{details.length > 0 && <ul>{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}</Box>}
    <fieldset disabled={!ready || working} className="workspace">
      {page === "help" ? <HelpScreen /> : page !== "schedule" ? <Management key={`${page}-${restoreVersion}`} page={page} config={c} onSave={updateConfig} onEditingChange={setEditing} /> :
      <Box as="section"><Heading as="h2" size="lg">{t("schedule")}</Heading><Text>{t("scheduleDescription")}</Text>
        {selected && <>
        <div className="month-navigation">
          <Button className="secondary" aria-label={t("previousMonth")} disabled={selected <= "0100-01"} onClick={() => selectSchedule(adjacentMonth(selected, -1))}>‹</Button>
          <Heading as="h3" size="md" aria-live="polite">{monthLabel(selected, locale)}</Heading>
          <Button className="secondary" aria-label={t("nextMonth")} disabled={selected >= "9998-12"} onClick={() => selectSchedule(adjacentMonth(selected, 1))}>›</Button>
        </div>
        <div className="actions schedule-actions"><Button onClick={generate} disabled={selected < currentMonth()}>{schedule ? t("regenerate") : t("generate")}</Button>
          {selected < currentMonth() && <Text color="secondary.700">{t("pastMonths")}</Text>}
        </div>
        {!schedule && <Text>{t("noSchedule")}</Text>}
        {schedule && <><div className="actions schedule-actions"><Button onClick={() => saveDraft(schedule)} disabled={!draft}>{t("saveChanges")}</Button><Button className="secondary" onClick={() => { setDraft(null); setDetails([]); setMessage(t("editsDiscarded")); }} disabled={!draft}>{t("discardChanges")}</Button><Button className="text-button" onClick={() => { if (window.confirm(t("deleteScheduleConfirm", { month: schedule.month })) && save({ ...store, schedules: store.schedules.filter(s => s.month !== schedule.month) })) { setDraft(null); setDetails([]); setMessage(t("scheduleDeleted")); } }}>{t("deleteSchedule")}</Button></div>
          <Text>{t("savedDescription")}</Text>
          <div className="actions schedule-actions">
            <label htmlFor="print-employee">{t("printFor")}</label>
            <Select id="print-employee" value={printEmployeeId} onChange={event => setPrintEmployee(event.target.value)}>
              <option value="">{t("allEmployees")}</option>
              {schedule.config.employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </Select>
            <Button className="secondary" onClick={() => window.print()}>{t("printSchedule")}</Button>
          </div>
          <PrintSchedule schedule={schedule} assignments={draft || schedule.assignments} employeeId={printEmployeeId} hasDraft={!!draft} />
        </>}
        <ScheduleCalendar month={selected} schedule={schedule} assignments={draft || schedule?.assignments || {}} onChange={(slotId, employeeId) => {
          if (schedule) setDraft({ ...(draft || schedule.assignments), [slotId]: employeeId });
        }} />
        </>}
      </Box>}
    </fieldset>
    {working && <Button className="secondary" onClick={() => { worker.current?.terminate(); worker.current = null; setWorking(false); setMessage(t("generationCancelled")); }}>{t("cancelGeneration")}</Button>}
  </Box></>;
}
