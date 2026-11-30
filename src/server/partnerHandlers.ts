import { getSupabaseClient } from "./supabaseClient.js";
import { verifyAdminSession } from "./adminHandlers.js";
import { isIsoDate } from "../lib/planning.js";
import {
  INTERACTION_KINDS,
  PARTNER_CATEGORIES,
  PARTNER_STATUSES,
  InteractionKind,
  PartnerCategory,
  PartnerStatus,
  isEmail,
  normalizeWebsite,
} from "../lib/partners.js";

// Partenariats du Bureau Exécutif : fiches, ententes, prochaines actions et
// historique des échanges. Admin seulement — rien n'est exposé au public.

interface HandlerResult<T> {
  status: number;
  body: T;
}

const SERVER_ERROR = "Erreur serveur, réessayez dans un instant.";
const LIMITS = { name: 200, short: 200, long: 4000, summary: 4000 };

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function interactionFromRow(row: Record<string, any>) {
  return {
    id: row.id,
    partnerId: row.partner_id,
    occurredOn: row.occurred_on,
    kind: row.kind as InteractionKind,
    summary: row.summary,
    createdByName: row.created_by_name,
  };
}

function partnerFromRow(row: Record<string, any>, interactions: ReturnType<typeof interactionFromRow>[]) {
  return {
    id: row.id,
    name: row.name,
    category: row.category as PartnerCategory,
    status: row.status as PartnerStatus,
    website: row.website,
    description: row.description,
    contactName: row.contact_name,
    contactRole: row.contact_role,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    agreement: row.agreement,
    agreementEndsOn: row.agreement_ends_on,
    nextAction: row.next_action,
    nextActionOn: row.next_action_on,
    owner: row.owner,
    updatedAt: row.updated_at,
    interactions,
  };
}

// ---------------------------------------------------------------------------
// Liste : partenaires avec leur historique, et noms du Bureau (« Responsable »)
// ---------------------------------------------------------------------------

export async function handleAdminPartnersList(data: { token?: string }): Promise<
  HandlerResult<{ partners?: ReturnType<typeof partnerFromRow>[]; bureau?: string[]; error?: string }>
> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }

  const supabase = getSupabaseClient()!;
  const [partners, interactions, admins] = await Promise.all([
    supabase.from("partners").select("*").order("name", { ascending: true }),
    supabase.from("partner_interactions").select("*").order("occurred_on", { ascending: false }),
    supabase.from("admins").select("name").order("name", { ascending: true }),
  ]);

  if (partners.error || interactions.error || admins.error) {
    console.error("Admin partners list failed:", partners.error || interactions.error || admins.error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }

  const byPartner = new Map<string, ReturnType<typeof interactionFromRow>[]>();
  for (const row of interactions.data || []) {
    const item = interactionFromRow(row);
    byPartner.set(item.partnerId, [...(byPartner.get(item.partnerId) || []), item]);
  }

  return {
    status: 200,
    body: {
      partners: (partners.data || []).map((row: Record<string, any>) => partnerFromRow(row, byPartner.get(row.id) || [])),
      bureau: (admins.data || []).map((a: Record<string, any>) => a.name).filter(Boolean),
    },
  };
}

// ---------------------------------------------------------------------------
// Fiche partenaire
// ---------------------------------------------------------------------------

export interface AdminPartnerBody {
  token?: string;
  id?: string;
  name?: string;
  category?: string;
  status?: string;
  website?: string | null;
  description?: string | null;
  contactName?: string | null;
  contactRole?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  agreement?: string | null;
  agreementEndsOn?: string | null;
  nextAction?: string | null;
  nextActionOn?: string | null;
  owner?: string | null;
}

export async function handleAdminPartnerSave(data: AdminPartnerBody): Promise<HandlerResult<{ id?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }

  const name = text(data.name, LIMITS.name);
  if (!name) return { status: 400, body: { error: "Le nom du partenaire est requis." } };
  if (!PARTNER_CATEGORIES.includes(data.category as PartnerCategory)) {
    return { status: 400, body: { error: "Catégorie invalide." } };
  }
  if (!PARTNER_STATUSES.includes(data.status as PartnerStatus)) {
    return { status: 400, body: { error: "Statut invalide." } };
  }

  const websiteInput = text(data.website, LIMITS.short);
  const website = normalizeWebsite(websiteInput);
  if (websiteInput && !website) return { status: 400, body: { error: "Adresse du site Web invalide." } };

  const contactEmail = text(data.contactEmail, LIMITS.short);
  if (contactEmail && !isEmail(contactEmail)) return { status: 400, body: { error: "Courriel du contact invalide." } };

  const agreementEndsOn = data.agreementEndsOn ? data.agreementEndsOn : null;
  if (agreementEndsOn !== null && !isIsoDate(agreementEndsOn)) {
    return { status: 400, body: { error: "Date de fin d'entente invalide." } };
  }
  const nextActionOn = data.nextActionOn ? data.nextActionOn : null;
  if (nextActionOn !== null && !isIsoDate(nextActionOn)) {
    return { status: 400, body: { error: "Date de la prochaine action invalide." } };
  }

  const columns = {
    name,
    category: data.category,
    status: data.status,
    website,
    description: text(data.description, LIMITS.long),
    contact_name: text(data.contactName, LIMITS.short),
    contact_role: text(data.contactRole, LIMITS.short),
    contact_email: contactEmail,
    contact_phone: text(data.contactPhone, LIMITS.short),
    agreement: text(data.agreement, LIMITS.long),
    agreement_ends_on: agreementEndsOn,
    next_action: text(data.nextAction, LIMITS.short),
    next_action_on: nextActionOn,
    owner: text(data.owner, LIMITS.short),
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseClient()!;
  const query = data.id
    ? supabase.from("partners").update(columns).eq("id", data.id).select("id").maybeSingle()
    : supabase
        .from("partners")
        .insert({ ...columns, created_by_email: verification.admin!.email })
        .select("id")
        .single();
  const { data: saved, error } = await query;
  if (error) {
    console.error("Admin partner save failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  if (!saved) return { status: 404, body: { error: "Partenaire introuvable." } };
  return { status: 200, body: { id: saved.id } };
}

export async function handleAdminPartnerDelete(data: {
  token?: string;
  id?: string;
}): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }
  if (!data.id) return { status: 400, body: { error: "Partenaire manquant." } };

  // L'historique des échanges est supprimé avec la fiche (on delete cascade).
  const { error } = await getSupabaseClient()!.from("partners").delete().eq("id", data.id);
  if (error) {
    console.error("Admin partner delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

// ---------------------------------------------------------------------------
// Historique des échanges
// ---------------------------------------------------------------------------

export interface AdminPartnerInteractionBody {
  token?: string;
  partnerId?: string;
  occurredOn?: string;
  kind?: string;
  summary?: string;
}

export async function handleAdminPartnerInteractionAdd(
  data: AdminPartnerInteractionBody
): Promise<HandlerResult<{ id?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }
  if (!data.partnerId) return { status: 400, body: { error: "Partenaire manquant." } };
  if (!isIsoDate(data.occurredOn)) return { status: 400, body: { error: "Date invalide." } };
  if (!INTERACTION_KINDS.includes(data.kind as InteractionKind)) {
    return { status: 400, body: { error: "Type d'échange invalide." } };
  }
  const summary = text(data.summary, LIMITS.summary);
  if (!summary) return { status: 400, body: { error: "Le résumé de l'échange est requis." } };

  const { data: saved, error } = await getSupabaseClient()!
    .from("partner_interactions")
    .insert({
      partner_id: data.partnerId,
      occurred_on: data.occurredOn,
      kind: data.kind,
      summary,
      created_by_email: verification.admin!.email,
      created_by_name: verification.admin!.name,
    })
    .select("id")
    .single();
  if (error) {
    // 23503 : le partenaire n'existe plus (supprimé entre-temps).
    if ((error as { code?: string }).code === "23503") return { status: 404, body: { error: "Partenaire introuvable." } };
    console.error("Admin partner interaction add failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { id: saved.id } };
}

export async function handleAdminPartnerInteractionDelete(data: {
  token?: string;
  id?: string;
}): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) {
    return { status: verification.status, body: { error: verification.error } };
  }
  if (!data.id) return { status: 400, body: { error: "Échange manquant." } };

  const { error } = await getSupabaseClient()!.from("partner_interactions").delete().eq("id", data.id);
  if (error) {
    console.error("Admin partner interaction delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}
