import { getSupabaseClient } from "./supabaseClient.js";
import { verifyAdminSession } from "./adminHandlers.js";
import {
  PLANNING_EVENT_KINDS,
  PLANNING_EVENT_STATUSES,
  PLANNING_TASK_STATUSES,
  PlanningEventKind,
  PlanningEventStatus,
  PlanningTaskStatus,
  isIsoDate,
  isTimeOfDay,
} from "../lib/planning.js";

// Planification du Bureau Exécutif : calendrier, réunions (ordre du jour et
// procès-verbal) et tâches. Admin seulement — rien n'est exposé aux membres.

interface HandlerResult<T> {
  status: number;
  body: T;
}

const SERVER_ERROR = "Erreur serveur, réessayez dans un instant.";

const LIMITS = { title: 200, short: 200, description: 4000, agenda: 8000, minutes: 20000, details: 4000 };

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function eventFromRow(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind as PlanningEventKind,
    startsOn: row.starts_on,
    startTime: row.start_time,
    endsOn: row.ends_on,
    location: row.location,
    status: row.status as PlanningEventStatus,
    owner: row.owner,
    description: row.description,
    agenda: row.agenda,
    minutes: row.minutes,
    updatedAt: row.updated_at,
  };
}

function taskFromRow(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    details: row.details,
    owner: row.owner,
    dueOn: row.due_on,
    status: row.status as PlanningTaskStatus,
    eventId: row.event_id,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Liste : événements, tâches et noms des membres du Bureau (pour le champ
// « Responsable »).
// ---------------------------------------------------------------------------

export async function handleAdminPlanningList(data: { token?: string }): Promise<
  HandlerResult<{
    events?: ReturnType<typeof eventFromRow>[];
    tasks?: ReturnType<typeof taskFromRow>[];
    bureau?: string[];
    error?: string;
  }>
> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }

  const supabase = getSupabaseClient()!;
  const [events, tasks, admins] = await Promise.all([
    supabase.from("planning_events").select("*").order("starts_on", { ascending: true }),
    supabase.from("planning_tasks").select("*").order("due_on", { ascending: true, nullsFirst: false }),
    supabase.from("admins").select("name").order("name", { ascending: true }),
  ]);

  if (events.error || tasks.error || admins.error) {
    console.error("Admin planning list failed:", events.error || tasks.error || admins.error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }

  return {
    status: 200,
    body: {
      events: (events.data || []).map(eventFromRow),
      tasks: (tasks.data || []).map(taskFromRow),
      bureau: (admins.data || []).map((a: Record<string, any>) => a.name).filter(Boolean),
    },
  };
}

// ---------------------------------------------------------------------------
// Événements et réunions
// ---------------------------------------------------------------------------

export interface AdminPlanningEventBody {
  token?: string;
  id?: string;
  title?: string;
  kind?: string;
  startsOn?: string;
  startTime?: string | null;
  endsOn?: string | null;
  location?: string | null;
  status?: string;
  owner?: string | null;
  description?: string | null;
  agenda?: string | null;
  minutes?: string | null;
}

export async function handleAdminPlanningEventSave(
  data: AdminPlanningEventBody
): Promise<HandlerResult<{ id?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }

  const title = text(data.title, LIMITS.title);
  if (!title) return { status: 400, body: { error: "Le titre est requis." } };
  if (!PLANNING_EVENT_KINDS.includes(data.kind as PlanningEventKind)) {
    return { status: 400, body: { error: "Type d'événement invalide." } };
  }
  if (!PLANNING_EVENT_STATUSES.includes(data.status as PlanningEventStatus)) {
    return { status: 400, body: { error: "Statut invalide." } };
  }
  if (!isIsoDate(data.startsOn)) return { status: 400, body: { error: "Date de début invalide." } };
  const endsOn = data.endsOn ? data.endsOn : null;
  if (endsOn !== null && (!isIsoDate(endsOn) || endsOn < data.startsOn!)) {
    return { status: 400, body: { error: "La date de fin doit être après la date de début." } };
  }
  const startTime = data.startTime ? data.startTime : null;
  if (startTime !== null && !isTimeOfDay(startTime)) {
    return { status: 400, body: { error: "Heure invalide (format HH:MM)." } };
  }

  const columns = {
    title,
    kind: data.kind,
    starts_on: data.startsOn,
    start_time: startTime,
    ends_on: endsOn,
    location: text(data.location, LIMITS.short),
    status: data.status,
    owner: text(data.owner, LIMITS.short),
    description: text(data.description, LIMITS.description),
    agenda: text(data.agenda, LIMITS.agenda),
    minutes: text(data.minutes, LIMITS.minutes),
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseClient()!;
  const query = data.id
    ? supabase.from("planning_events").update(columns).eq("id", data.id).select("id").maybeSingle()
    : supabase
        .from("planning_events")
        .insert({ ...columns, created_by_email: verification.admin!.email })
        .select("id")
        .single();
  const { data: saved, error } = await query;
  if (error) {
    console.error("Admin planning event save failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  if (!saved) return { status: 404, body: { error: "Événement introuvable." } };
  return { status: 200, body: { id: saved.id } };
}

export async function handleAdminPlanningEventDelete(data: {
  token?: string;
  id?: string;
}): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }
  if (!data.id) return { status: 400, body: { error: "Événement manquant." } };

  // Les tâches liées sont conservées (event_id passe à null, voir le schéma).
  const { error } = await getSupabaseClient()!.from("planning_events").delete().eq("id", data.id);
  if (error) {
    console.error("Admin planning event delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

// ---------------------------------------------------------------------------
// Tâches du Bureau
// ---------------------------------------------------------------------------

export interface AdminPlanningTaskBody {
  token?: string;
  id?: string;
  title?: string;
  details?: string | null;
  owner?: string | null;
  dueOn?: string | null;
  status?: string;
  eventId?: string | null;
}

export async function handleAdminPlanningTaskSave(
  data: AdminPlanningTaskBody
): Promise<HandlerResult<{ id?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }

  const title = text(data.title, LIMITS.title);
  if (!title) return { status: 400, body: { error: "Le titre de la tâche est requis." } };
  if (!PLANNING_TASK_STATUSES.includes(data.status as PlanningTaskStatus)) {
    return { status: 400, body: { error: "Statut invalide." } };
  }
  const dueOn = data.dueOn ? data.dueOn : null;
  if (dueOn !== null && !isIsoDate(dueOn)) return { status: 400, body: { error: "Échéance invalide." } };

  const columns = {
    title,
    details: text(data.details, LIMITS.details),
    owner: text(data.owner, LIMITS.short),
    due_on: dueOn,
    status: data.status,
    event_id: data.eventId || null,
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseClient()!;
  const query = data.id
    ? supabase.from("planning_tasks").update(columns).eq("id", data.id).select("id").maybeSingle()
    : supabase
        .from("planning_tasks")
        .insert({ ...columns, created_by_email: verification.admin!.email })
        .select("id")
        .single();
  const { data: saved, error } = await query;
  if (error) {
    console.error("Admin planning task save failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  if (!saved) return { status: 404, body: { error: "Tâche introuvable." } };
  return { status: 200, body: { id: saved.id } };
}

export async function handleAdminPlanningTaskDelete(data: {
  token?: string;
  id?: string;
}): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }
  if (!data.id) return { status: 400, body: { error: "Tâche manquante." } };

  const { error } = await getSupabaseClient()!.from("planning_tasks").delete().eq("id", data.id);
  if (error) {
    console.error("Admin planning task delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}
