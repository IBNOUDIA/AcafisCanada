// Types et règles partagés par le serveur (src/server/planningHandlers.ts) et
// l'onglet Planification du tableau de bord (src/components/planning/AdminPlanning.tsx).
// Les valeurs doivent rester identiques aux contraintes `check` de supabase/schema.sql.

export const PLANNING_EVENT_KINDS = ["evenement", "reunion", "echeance"] as const;
export type PlanningEventKind = (typeof PLANNING_EVENT_KINDS)[number];

export const PLANNING_EVENT_STATUSES = ["propose", "confirme", "termine", "annule"] as const;
export type PlanningEventStatus = (typeof PLANNING_EVENT_STATUSES)[number];

export const PLANNING_TASK_STATUSES = ["a_faire", "en_cours", "termine"] as const;
export type PlanningTaskStatus = (typeof PLANNING_TASK_STATUSES)[number];

export interface PlanningEvent {
  id: string;
  title: string;
  kind: PlanningEventKind;
  startsOn: string; // AAAA-MM-JJ
  startTime: string | null; // HH:MM
  endsOn: string | null;
  location: string | null;
  status: PlanningEventStatus;
  owner: string | null;
  description: string | null;
  agenda: string | null;
  minutes: string | null;
  updatedAt: string;
}

export interface PlanningTask {
  id: string;
  title: string;
  details: string | null;
  owner: string | null;
  dueOn: string | null;
  status: PlanningTaskStatus;
  eventId: string | null;
  updatedAt: string;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isTimeOfDay(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Date du jour au format AAAA-MM-JJ, dans le fuseau du navigateur (Montréal en pratique).
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Une tâche est en retard si son échéance est passée et qu'elle n'est pas terminée.
export function isTaskOverdue(task: Pick<PlanningTask, "dueOn" | "status">, today = todayIso()): boolean {
  return task.status !== "termine" && task.dueOn !== null && task.dueOn < today;
}
