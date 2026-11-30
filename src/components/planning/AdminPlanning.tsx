import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  ListChecks,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import { useTranslation, TranslationKey } from "../../i18n/translations";
import {
  PLANNING_EVENT_KINDS,
  PLANNING_EVENT_STATUSES,
  PLANNING_TASK_STATUSES,
  PlanningEvent,
  PlanningEventKind,
  PlanningEventStatus,
  PlanningTask,
  PlanningTaskStatus,
  isTaskOverdue,
  todayIso,
} from "../../lib/planning";

const INPUT = "w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white";
const LABEL = "block text-xs font-semibold text-slate-600 mb-1";

const KIND_STYLES: Record<PlanningEventKind, string> = {
  evenement: "bg-emerald-100 text-emerald-800",
  reunion: "bg-sky-100 text-sky-800",
  echeance: "bg-amber-100 text-amber-800",
};

const STATUS_STYLES: Record<PlanningEventStatus, string> = {
  propose: "bg-slate-200 text-slate-700",
  confirme: "bg-emerald-700 text-white",
  termine: "bg-slate-800 text-white",
  annule: "bg-rose-100 text-rose-700 line-through",
};

const TASK_STYLES: Record<PlanningTaskStatus, string> = {
  a_faire: "bg-slate-200 text-slate-700",
  en_cours: "bg-amber-100 text-amber-800",
  termine: "bg-emerald-100 text-emerald-800",
};

interface EventEditor {
  id?: string;
  title: string;
  kind: PlanningEventKind;
  status: PlanningEventStatus;
  startsOn: string;
  startTime: string;
  endsOn: string;
  location: string;
  owner: string;
  description: string;
  agenda: string;
  minutes: string;
}

interface TaskEditor {
  id?: string;
  title: string;
  details: string;
  owner: string;
  dueOn: string;
  status: PlanningTaskStatus;
  eventId: string;
}

// "AAAA-MM-JJ" lu comme une date locale (sans décalage de fuseau).
function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const AdminPlanning: React.FC<{ token: string }> = ({ token }) => {
  const { t, lang } = useTranslation();
  const locale = lang === "en" ? "en-CA" : "fr-CA";
  const today = todayIso();

  const [events, setEvents] = useState<PlanningEvent[]>([]);
  const [tasks, setTasks] = useState<PlanningTask[]>([]);
  const [bureau, setBureau] = useState<string[]>([]);
  const [view, setView] = useState<"calendar" | "tasks">("calendar");
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [kindFilter, setKindFilter] = useState<PlanningEventKind | "all">("all");
  const [eventEditor, setEventEditor] = useState<EventEditor | null>(null);
  const [taskEditor, setTaskEditor] = useState<TaskEditor | null>(null);
  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const eventFormRef = useRef<HTMLFormElement>(null);
  const taskFormRef = useRef<HTMLFormElement>(null);

  // Les formulaires s'ouvrent en haut de l'onglet : on y fait défiler la page et
  // on place le curseur dans le premier champ (sinon « Modifier » semble inactif).
  const revealForm = (form: HTMLFormElement | null) => {
    if (!form) return;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    form.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  };
  const eventEditorKey = eventEditor ? eventEditor.id ?? "new" : null;
  const taskEditorKey = taskEditor ? taskEditor.id ?? `new-${taskEditor.eventId}` : null;
  useEffect(() => {
    if (eventEditorKey) revealForm(eventFormRef.current);
  }, [eventEditorKey]);
  useEffect(() => {
    if (taskEditorKey) revealForm(taskFormRef.current);
  }, [taskEditorKey]);

  const post = async (action: string, body: Record<string, unknown>) => {
    const response = await fetch(`/api/admin/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, ...body }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || t("admin.errorGeneric"));
    return data;
  };

  const load = () =>
    post("planning-list", {})
      .then((data) => {
        setEvents(data.events || []);
        setTasks(data.tasks || []);
        setBureau(data.bureau || []);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoaded(true));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const run = async (action: string, body: Record<string, unknown>) => {
    setError("");
    try {
      await post(action, body);
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  // ------------------------------------------------------------------ dates
  const formatDay = (iso: string, withWeekday = true) =>
    parseDay(iso).toLocaleDateString(locale, {
      weekday: withWeekday ? "short" : undefined,
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const years = useMemo(() => {
    const set = new Set<number>([new Date().getFullYear(), new Date().getFullYear() + 1]);
    for (const e of events) set.add(Number(e.startsOn.slice(0, 4)));
    return [...set].sort((a, b) => a - b);
  }, [events]);

  const eventsByMonth = useMemo(() => {
    const groups = new Map<number, PlanningEvent[]>();
    for (const e of events) {
      if (Number(e.startsOn.slice(0, 4)) !== year) continue;
      if (kindFilter !== "all" && e.kind !== kindFilter) continue;
      const month = Number(e.startsOn.slice(5, 7));
      groups.set(month, [...(groups.get(month) || []), e]);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [events, year, kindFilter]);

  const taskCountByEvent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) if (task.eventId) counts.set(task.eventId, (counts.get(task.eventId) || 0) + 1);
    return counts;
  }, [tasks]);

  const openTasks = tasks.filter((task) => task.status !== "termine");
  const lateTasks = openTasks.filter((task) => isTaskOverdue(task, today));

  // ---------------------------------------------------------------- editors
  const startNewEvent = () => {
    setError("");
    setEventEditor({
      title: "",
      kind: "evenement",
      status: "propose",
      startsOn: `${year}-${today.slice(5)}`,
      startTime: "",
      endsOn: "",
      location: "",
      owner: "",
      description: "",
      agenda: "",
      minutes: "",
    });
  };

  const startEditEvent = (e: PlanningEvent) => {
    setError("");
    setEventEditor({
      id: e.id,
      title: e.title,
      kind: e.kind,
      status: e.status,
      startsOn: e.startsOn,
      startTime: e.startTime || "",
      endsOn: e.endsOn || "",
      location: e.location || "",
      owner: e.owner || "",
      description: e.description || "",
      agenda: e.agenda || "",
      minutes: e.minutes || "",
    });
  };

  const saveEvent = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!eventEditor) return;
    const ok = await run("planning-event-save", {
      ...eventEditor,
      startTime: eventEditor.startTime || null,
      endsOn: eventEditor.endsOn || null,
    });
    if (ok) {
      setYear(Number(eventEditor.startsOn.slice(0, 4)));
      setEventEditor(null);
    }
  };

  const startNewTask = (eventId = "") => {
    setError("");
    setView("tasks");
    setTaskEditor({ title: "", details: "", owner: "", dueOn: "", status: "a_faire", eventId });
  };

  const startEditTask = (task: PlanningTask) => {
    setError("");
    setTaskEditor({
      id: task.id,
      title: task.title,
      details: task.details || "",
      owner: task.owner || "",
      dueOn: task.dueOn || "",
      status: task.status,
      eventId: task.eventId || "",
    });
  };

  const saveTask = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!taskEditor) return;
    const ok = await run("planning-task-save", {
      ...taskEditor,
      dueOn: taskEditor.dueOn || null,
      eventId: taskEditor.eventId || null,
    });
    if (ok) setTaskEditor(null);
  };

  const setTaskStatus = (task: PlanningTask, status: PlanningTaskStatus) =>
    run("planning-task-save", { ...task, status });

  const toggleNotes = (id: string) =>
    setOpenNotes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const eventTitle = (id: string | null) => events.find((e) => e.id === id)?.title;

  // ------------------------------------------------------------------ render
  const ownerList = (
    <datalist id="planning-bureau">
      {bureau.map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
  );

  return (
    <div className="space-y-5">
      {ownerList}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t("planning.title")}</h2>
          <p className="text-sm text-slate-600 max-w-2xl">{t("planning.desc")}</p>
          {loaded && (
            <p className={`text-xs mt-1 font-semibold ${lateTasks.length ? "text-rose-700" : "text-slate-500"}`}>
              {t("planning.summary")
                .replace("{open}", String(openTasks.length))
                .replace("{late}", String(lateTasks.length))}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={startNewEvent}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t("planning.newEvent")}
          </button>
          <button
            onClick={() => startNewTask()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t("planning.newTask")}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ["calendar", t("planning.viewCalendar"), <CalendarDays key="c" className="w-4 h-4" />],
            ["tasks", t("planning.viewTasks"), <ListChecks key="t" className="w-4 h-4" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${
              view === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {icon}
            {label}
            {id === "tasks" && lateTasks.length > 0 && (
              <span className="ml-1 px-1.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">{lateTasks.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* ------------------------------------------------ éditeur d'événement */}
      {eventEditor && (
        <form ref={eventFormRef} onSubmit={saveEvent} className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 scroll-mt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("planning.field.title")}</label>
              <input
                required
                maxLength={200}
                value={eventEditor.title}
                onChange={(e) => setEventEditor({ ...eventEditor, title: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.kind")}</label>
              <select
                value={eventEditor.kind}
                onChange={(e) => setEventEditor({ ...eventEditor, kind: e.target.value as PlanningEventKind })}
                className={INPUT}
              >
                {PLANNING_EVENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`planning.kind.${k}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.status")}</label>
              <select
                value={eventEditor.status}
                onChange={(e) => setEventEditor({ ...eventEditor, status: e.target.value as PlanningEventStatus })}
                className={INPUT}
              >
                {PLANNING_EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`planning.status.${s}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.startsOn")}</label>
              <input
                type="date"
                required
                value={eventEditor.startsOn}
                onChange={(e) => setEventEditor({ ...eventEditor, startsOn: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.startTime")}</label>
              <input
                type="time"
                value={eventEditor.startTime}
                onChange={(e) => setEventEditor({ ...eventEditor, startTime: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.endsOn")}</label>
              <input
                type="date"
                min={eventEditor.startsOn}
                value={eventEditor.endsOn}
                onChange={(e) => setEventEditor({ ...eventEditor, endsOn: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.location")}</label>
              <input
                maxLength={200}
                value={eventEditor.location}
                onChange={(e) => setEventEditor({ ...eventEditor, location: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.owner")}</label>
              <input
                list="planning-bureau"
                maxLength={200}
                value={eventEditor.owner}
                onChange={(e) => setEventEditor({ ...eventEditor, owner: e.target.value })}
                className={INPUT}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("planning.field.description")}</label>
              <textarea
                rows={2}
                maxLength={4000}
                value={eventEditor.description}
                onChange={(e) => setEventEditor({ ...eventEditor, description: e.target.value })}
                className={INPUT}
              />
            </div>
            {eventEditor.kind === "reunion" && (
              <>
                <div className="sm:col-span-2">
                  <label className={LABEL}>{t("planning.field.agenda")}</label>
                  <textarea
                    rows={4}
                    maxLength={8000}
                    value={eventEditor.agenda}
                    onChange={(e) => setEventEditor({ ...eventEditor, agenda: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL}>{t("planning.field.minutes")}</label>
                  <textarea
                    rows={6}
                    maxLength={20000}
                    value={eventEditor.minutes}
                    onChange={(e) => setEventEditor({ ...eventEditor, minutes: e.target.value })}
                    className={INPUT}
                  />
                </div>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
              {t("admin.save")}
            </button>
            <button
              type="button"
              onClick={() => setEventEditor(null)}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      )}

      {/* --------------------------------------------------- éditeur de tâche */}
      {taskEditor && (
        <form ref={taskFormRef} onSubmit={saveTask} className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 scroll-mt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("planning.field.title")}</label>
              <input
                required
                maxLength={200}
                value={taskEditor.title}
                onChange={(e) => setTaskEditor({ ...taskEditor, title: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.owner")}</label>
              <input
                list="planning-bureau"
                maxLength={200}
                value={taskEditor.owner}
                onChange={(e) => setTaskEditor({ ...taskEditor, owner: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.dueOn")}</label>
              <input
                type="date"
                value={taskEditor.dueOn}
                onChange={(e) => setTaskEditor({ ...taskEditor, dueOn: e.target.value })}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.status")}</label>
              <select
                value={taskEditor.status}
                onChange={(e) => setTaskEditor({ ...taskEditor, status: e.target.value as PlanningTaskStatus })}
                className={INPUT}
              >
                {PLANNING_TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`planning.task.${s}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>{t("planning.field.event")}</label>
              <select
                value={taskEditor.eventId}
                onChange={(e) => setTaskEditor({ ...taskEditor, eventId: e.target.value })}
                className={INPUT}
              >
                <option value="">{t("planning.noEventLinked")}</option>
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatDay(e.startsOn, false)} · {e.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("planning.field.details")}</label>
              <textarea
                rows={3}
                maxLength={4000}
                value={taskEditor.details}
                onChange={(e) => setTaskEditor({ ...taskEditor, details: e.target.value })}
                className={INPUT}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
              {t("admin.save")}
            </button>
            <button
              type="button"
              onClick={() => setTaskEditor(null)}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      )}

      {/* ------------------------------------------------------- calendrier */}
      {view === "calendar" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">{t("planning.year")}</label>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="px-2 py-1.5 rounded-lg border border-slate-300 text-sm bg-white">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="mx-1 h-5 w-px bg-slate-200" />
            {(["all", ...PLANNING_EVENT_KINDS] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKindFilter(k)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  kindFilter === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {k === "all" ? t("planning.filterAll") : t(`planning.kind.${k}` as TranslationKey)}
              </button>
            ))}
          </div>

          {loaded && eventsByMonth.length === 0 && <p className="text-sm text-slate-500">{t("planning.noEvents")}</p>}

          {eventsByMonth.map(([month, list]) => (
            <section key={month}>
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-2">
                {new Date(year, month - 1, 1).toLocaleDateString(locale, { month: "long" })}
              </h3>
              <ul className="space-y-2">
                {list.map((e) => {
                  const past = (e.endsOn || e.startsOn) < today;
                  const linked = taskCountByEvent.get(e.id) || 0;
                  const notesOpen = openNotes.has(e.id);
                  const needsMinutes = e.kind === "reunion" && past && e.status !== "annule" && !e.minutes;
                  return (
                    <li key={e.id} className={`p-4 rounded-xl border space-y-2 ${past ? "bg-slate-50 border-slate-200" : "bg-white border-slate-200"}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${KIND_STYLES[e.kind]}`}>
                              {t(`planning.kind.${e.kind}` as TranslationKey)}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLES[e.status]}`}>
                              {t(`planning.status.${e.status}` as TranslationKey)}
                            </span>
                            {needsMinutes && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                                {t("planning.minutesMissing")}
                              </span>
                            )}
                            {e.title}
                          </p>
                          <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="flex items-center gap-1">
                              <CalendarDays className="w-3.5 h-3.5" />
                              {formatDay(e.startsOn)}
                              {e.endsOn && e.endsOn !== e.startsOn && <> → {formatDay(e.endsOn)}</>}
                            </span>
                            {e.startTime && (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {e.startTime}
                              </span>
                            )}
                            {e.location && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5" />
                                {e.location}
                              </span>
                            )}
                            {e.owner && (
                              <span className="flex items-center gap-1">
                                <User className="w-3.5 h-3.5" />
                                {e.owner}
                              </span>
                            )}
                            {linked > 0 && (
                              <button onClick={() => setView("tasks")} className="flex items-center gap-1 text-emerald-700 hover:underline cursor-pointer">
                                <ListChecks className="w-3.5 h-3.5" />
                                {linked} {t("planning.linkedTasks")}
                              </button>
                            )}
                          </p>
                          {e.description && <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{e.description}</p>}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => startNewTask(e.id)}
                            title={t("planning.newTask")}
                            aria-label={t("planning.newTask")}
                            className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => startEditEvent(e)}
                            title={t("admin.edit")}
                            aria-label={t("admin.edit")}
                            className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => window.confirm(t("planning.deleteEventConfirm")) && run("planning-event-delete", { id: e.id })}
                            title={t("admin.delete")}
                            aria-label={t("admin.delete")}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {e.kind === "reunion" && (e.agenda || e.minutes) && (
                        <div>
                          <button
                            onClick={() => toggleNotes(e.id)}
                            className="flex items-center gap-1 text-xs font-semibold text-sky-800 hover:underline cursor-pointer"
                          >
                            {notesOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            {notesOpen ? t("planning.minutesHide") : t("planning.minutesShow")}
                          </button>
                          {notesOpen && (
                            <div className="mt-2 grid gap-3 sm:grid-cols-2">
                              {e.agenda && (
                                <div className="p-3 rounded-lg bg-white border border-slate-200">
                                  <p className="text-xs font-bold text-slate-500 mb-1">{t("planning.field.agenda")}</p>
                                  <p className="text-sm text-slate-800 whitespace-pre-line">{e.agenda}</p>
                                </div>
                              )}
                              {e.minutes && (
                                <div className="p-3 rounded-lg bg-white border border-slate-200">
                                  <p className="text-xs font-bold text-slate-500 mb-1">{t("planning.field.minutes")}</p>
                                  <p className="text-sm text-slate-800 whitespace-pre-line">{e.minutes}</p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* ------------------------------------------------------------ tâches */}
      {view === "tasks" && (
        <div className="space-y-5">
          {loaded && tasks.length === 0 && <p className="text-sm text-slate-500">{t("planning.noTasks")}</p>}
          {PLANNING_TASK_STATUSES.map((status) => {
            const list = tasks.filter((task) => task.status === status);
            if (list.length === 0) return null;
            return (
              <section key={status}>
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-2">
                  {t(`planning.task.${status}` as TranslationKey)} ({list.length})
                </h3>
                <ul className="space-y-2">
                  {list.map((task) => {
                    const late = isTaskOverdue(task, today);
                    const linkedTitle = eventTitle(task.eventId);
                    return (
                      <li
                        key={task.id}
                        className={`p-3 rounded-xl border flex flex-wrap items-start justify-between gap-3 ${
                          late ? "border-rose-300 bg-rose-50/50" : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className={`text-sm font-semibold ${task.status === "termine" ? "text-slate-500 line-through" : "text-slate-900"}`}>
                            {late && (
                              <span className="inline-flex items-center gap-1 mr-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                                <AlertTriangle className="w-3 h-3" />
                                {t("planning.overdue")}
                              </span>
                            )}
                            {task.title}
                          </p>
                          <p className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-3 gap-y-1">
                            {task.owner && (
                              <span className="flex items-center gap-1">
                                <User className="w-3.5 h-3.5" />
                                {task.owner}
                              </span>
                            )}
                            {task.dueOn && (
                              <span className={`flex items-center gap-1 ${late ? "text-rose-700 font-semibold" : ""}`}>
                                <Clock className="w-3.5 h-3.5" />
                                {formatDay(task.dueOn, false)}
                              </span>
                            )}
                            {linkedTitle && (
                              <span className="flex items-center gap-1">
                                <CalendarDays className="w-3.5 h-3.5" />
                                {linkedTitle}
                              </span>
                            )}
                          </p>
                          {task.details && <p className="text-sm text-slate-700 mt-1 whitespace-pre-line">{task.details}</p>}
                        </div>
                        <div className="flex items-center gap-1">
                          <select
                            value={task.status}
                            onChange={(e) => setTaskStatus(task, e.target.value as PlanningTaskStatus)}
                            aria-label={t("planning.field.status")}
                            className={`px-2 py-1 rounded-lg text-xs font-bold border-0 cursor-pointer ${TASK_STYLES[task.status]}`}
                          >
                            {PLANNING_TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {t(`planning.task.${s}` as TranslationKey)}
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => startEditTask(task)}
                            title={t("admin.edit")}
                            aria-label={t("admin.edit")}
                            className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => window.confirm(t("planning.deleteTaskConfirm")) && run("planning-task-delete", { id: task.id })}
                            title={t("admin.delete")}
                            aria-label={t("admin.delete")}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
