// Types et règles partagés par le serveur (src/server/partnerHandlers.ts) et
// l'onglet Partenariats du tableau de bord (src/components/partners/AdminPartners.tsx).
// Les valeurs doivent rester identiques aux contraintes `check` de supabase/schema.sql.

export const PARTNER_CATEGORIES = ["communautaire", "institution", "commanditaire", "media", "fournisseur", "autre"] as const;
export type PartnerCategory = (typeof PARTNER_CATEGORIES)[number];

export const PARTNER_STATUSES = ["prospect", "actif", "en_pause", "termine"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

export const INTERACTION_KINDS = ["reunion", "courriel", "appel", "evenement", "autre"] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

export interface PartnerInteraction {
  id: string;
  partnerId: string;
  occurredOn: string; // AAAA-MM-JJ
  kind: InteractionKind;
  summary: string;
  createdByName: string | null;
}

export interface Partner {
  id: string;
  name: string;
  category: PartnerCategory;
  status: PartnerStatus;
  website: string | null;
  description: string | null;
  contactName: string | null;
  contactRole: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  agreement: string | null;
  agreementEndsOn: string | null;
  nextAction: string | null;
  nextActionOn: string | null;
  owner: string | null;
  updatedAt: string;
  interactions: PartnerInteraction[];
}

// Nombre de jours avant l'échéance d'une entente à partir duquel on la signale.
export const AGREEMENT_WARNING_DAYS = 60;

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export type AgreementState = "none" | "ok" | "soon" | "expired";

export function agreementState(endsOn: string | null, today: string): AgreementState {
  if (!endsOn) return "none";
  const days = daysBetween(today, endsOn);
  if (days < 0) return "expired";
  if (days <= AGREEMENT_WARNING_DAYS) return "soon";
  return "ok";
}

export function isActionOverdue(nextActionOn: string | null, today: string): boolean {
  return nextActionOn !== null && nextActionOn < today;
}

// Accepte « rgsc.ca » ou « https://rgsc.ca » ; refuse tout autre protocole.
export function normalizeWebsite(value: string | null | undefined): string | null {
  const trimmed = (value || "").trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
