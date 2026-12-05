// Types et règles partagés par le serveur (src/server/eventPaymentHandlers.ts),
// l'onglet Paiements du tableau de bord (src/components/payments/AdminPayments.tsx)
// et la page publique d'inscription (src/components/payments/EventsPage.tsx).
// Les valeurs doivent rester identiques aux contraintes `check` de supabase/schema.sql.

export const EVENT_STATUSES = ["brouillon", "ouvert", "ferme", "termine"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const REGISTRATION_STATUSES = ["en_attente", "partiel", "paye", "annule", "rembourse"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const PAYMENT_METHODS = ["interac", "comptant", "autre"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MAX_PEOPLE_PER_TYPE = 20;

export interface EventPrices {
  priceMemberAdult: number;
  priceGuestAdult: number;
  priceChild: number;
}

// Ce que le public voit d'un événement ouvert.
export interface PublicPaidEvent extends EventPrices {
  id: string;
  title: string;
  description: string | null;
  code: string;
  startsOn: string; // AAAA-MM-JJ
  startTime: string | null; // HH:MM
  location: string | null;
  registrationDeadline: string | null;
  priceNote: string | null;
  // Âge sous lequel un enfant est gratuit (ex. 7 : « moins de 7 ans ») ; null = pas de tarif tout-petit.
  freeChildAge: number | null;
  interacEmail: string;
  interacQuestion: string | null;
  interacAnswer: string | null;
  // null = places illimitées.
  spotsLeft: number | null;
}

export interface AdminPaidEvent extends PublicPaidEvent {
  status: EventStatus;
  capacity: number | null;
  updatedAt: string;
}

export interface AdminEventRegistration {
  id: string;
  eventId: string;
  reference: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  isMember: boolean;
  memberId: string | null;
  adults: number;
  children: number;
  // Enfants sous l'âge de gratuité : comptent dans les places, pas dans le montant.
  freeChildren: number;
  amountDue: number;
  status: RegistrationStatus;
  amountPaid: number;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  paymentNote: string | null;
  receiptNumber: string | null;
  receiptSentAt: string | null;
  reminderSentAt: string | null;
  confirmedByName: string | null;
  adminNotes: string | null;
  source: "site" | "bureau";
  createdAt: string;
}

// Montants en cents pour éviter les erreurs d'arrondi des nombres à virgule.
const cents = (amount: number) => Math.round(amount * 100);

export function computeAmountDue(prices: EventPrices, isMember: boolean, adults: number, children: number): number {
  const adult = isMember ? prices.priceMemberAdult : prices.priceGuestAdult;
  return (cents(adult) * adults + cents(prices.priceChild) * children) / 100;
}

// Statut après un paiement : payé si le montant reçu couvre le montant dû.
export function statusForPayment(amountDue: number, amountPaid: number): RegistrationStatus {
  if (amountPaid <= 0) return "en_attente";
  return cents(amountPaid) >= cents(amountDue) ? "paye" : "partiel";
}

export function balanceDue(amountDue: number, amountPaid: number): number {
  return Math.max(0, (cents(amountDue) - cents(amountPaid)) / 100);
}

export function formatMoney(amount: number, lang: "fr" | "en" = "fr"): string {
  return new Intl.NumberFormat(lang === "en" ? "en-CA" : "fr-CA", { style: "currency", currency: "CAD" }).format(amount);
}

export function receiptNumberFor(code: string, seq: number): string {
  return `REC-${code}-${String(seq).padStart(3, "0")}`;
}

// Code d'événement : 2 à 10 lettres majuscules ou chiffres (ex. REV26).
export function normalizeEventCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{2,10}$/.test(code) ? code : null;
}

export function isValidAmount(value: unknown): value is number {
  // Positif, au plus 100 000 $ et au plus deux décimales.
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100000 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  );
}

export function peopleLabel(adults: number, children: number, lang: "fr" | "en" = "fr", freeChildren = 0): string {
  const parts: string[] = [];
  if (adults) parts.push(lang === "en" ? `${adults} adult${adults > 1 ? "s" : ""}` : `${adults} adulte${adults > 1 ? "s" : ""}`);
  if (children) parts.push(lang === "en" ? `${children} child${children > 1 ? "ren" : ""}` : `${children} enfant${children > 1 ? "s" : ""}`);
  if (freeChildren) {
    parts.push(
      lang === "en"
        ? `${freeChildren} young child${freeChildren > 1 ? "ren" : ""} (free)`
        : `${freeChildren} tout-petit${freeChildren > 1 ? "s" : ""} (gratuit)`
    );
  }
  return parts.join(" + ");
}

// Nombre de places occupées par une inscription.
export function seatsFor(r: { adults: number; children: number; freeChildren?: number | null }): number {
  return r.adults + r.children + (r.freeChildren || 0);
}

export function formatEventDate(startsOn: string, startTime: string | null, lang: "fr" | "en" = "fr"): string {
  const [y, m, d] = startsOn.split("-").map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString(lang === "en" ? "en-CA" : "fr-CA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  if (!startTime) return date;
  return lang === "en" ? `${date} at ${startTime}` : `${date} à ${startTime.replace(/:00$/, " h").replace(":", " h ")}`;
}

// ---------------------------------------------------------------------------
// Courriels et reçu (texte et HTML), construits ici pour être identiques côté
// serveur (envoi) et côté Bureau (aperçu / impression).
// ---------------------------------------------------------------------------

export interface ReceiptData {
  receiptNumber: string;
  issuedOn: string; // AAAA-MM-JJ
  eventTitle: string;
  eventDate: string; // déjà formatée
  eventLocation: string | null;
  reference: string;
  fullName: string;
  email: string | null;
  memberId: string | null;
  adults: number;
  children: number;
  freeChildren?: number;
  amountDue: number;
  amountPaid: number;
  paidOn: string | null;
  paymentMethod: PaymentMethod | null;
  confirmedByName: string | null;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  interac: "Virement Interac",
  comptant: "Comptant",
  autre: "Autre",
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function frenchDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" });
}

export function receiptText(r: ReceiptData): string {
  const balance = balanceDue(r.amountDue, r.amountPaid);
  return [
    `REÇU DE PAIEMENT N° ${r.receiptNumber}`,
    `ACAFIS Canada — Association Canadienne d'Aide à la Famille Immigrante Sénégalaise`,
    "",
    `Date d'émission : ${frenchDay(r.issuedOn)}`,
    `Reçu de : ${r.fullName}${r.memberId ? ` (membre ${r.memberId})` : ""}`,
    `Événement : ${r.eventTitle} — ${r.eventDate}${r.eventLocation ? `, ${r.eventLocation}` : ""}`,
    `Référence d'inscription : ${r.reference}`,
    `Participants : ${peopleLabel(r.adults, r.children, "fr", r.freeChildren)}`,
    "",
    `Montant dû : ${formatMoney(r.amountDue)}`,
    `Montant reçu : ${formatMoney(r.amountPaid)}${r.paidOn ? ` le ${frenchDay(r.paidOn)}` : ""}${r.paymentMethod ? ` (${METHOD_LABELS[r.paymentMethod]})` : ""}`,
    balance > 0 ? `Solde restant : ${formatMoney(balance)}` : "Solde : réglé en totalité",
    r.confirmedByName ? `Paiement confirmé par : ${r.confirmedByName}, Bureau Exécutif` : "",
    "",
    "Ce reçu confirme votre paiement à ACAFIS Canada. Il ne constitue pas un reçu officiel pour fins d'impôt.",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
}

export function receiptHtml(r: ReceiptData): string {
  const balance = balanceDue(r.amountDue, r.amountPaid);
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#475569;width:42%;vertical-align:top">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0f172a;font-weight:600">${escapeHtml(value)}</td></tr>`;
  const paidLine = `${formatMoney(r.amountPaid)}${r.paidOn ? ` — ${frenchDay(r.paidOn)}` : ""}${
    r.paymentMethod ? ` (${METHOD_LABELS[r.paymentMethod]})` : ""
  }`;
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
  <div style="background:#065f46;color:#fff;padding:20px 24px">
    <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;opacity:.85">ACAFIS Canada</div>
    <div style="font-size:22px;font-weight:700;margin-top:4px">Reçu de paiement</div>
    <div style="font-size:14px;margin-top:2px">N° ${escapeHtml(r.receiptNumber)}</div>
  </div>
  <div style="height:4px;background:linear-gradient(90deg,#00853f 33%,#fdef42 33% 66%,#e31b23 66%)"></div>
  <div style="padding:20px 24px">
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${row("Date d'émission", frenchDay(r.issuedOn))}
      ${row("Reçu de", `${r.fullName}${r.memberId ? ` (membre ${r.memberId})` : ""}`)}
      ${r.email ? row("Courriel", r.email) : ""}
      ${row("Événement", r.eventTitle)}
      ${row("Date de l'événement", `${r.eventDate}${r.eventLocation ? ` — ${r.eventLocation}` : ""}`)}
      ${row("Référence d'inscription", r.reference)}
      ${row("Participants", peopleLabel(r.adults, r.children, "fr", r.freeChildren))}
    </table>
    <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:14px;border-top:1px solid #e2e8f0">
      ${row("Montant dû", formatMoney(r.amountDue))}
      ${row("Montant reçu", paidLine)}
      ${row("Solde", balance > 0 ? `${formatMoney(balance)} à régler` : "Réglé en totalité")}
    </table>
    ${
      r.confirmedByName
        ? `<p style="font-size:13px;color:#475569;margin:16px 0 0">Paiement confirmé par ${escapeHtml(r.confirmedByName)}, Bureau Exécutif.</p>`
        : ""
    }
    <p style="font-size:12px;color:#64748b;margin:16px 0 0">Ce reçu confirme votre paiement à ACAFIS Canada (Association Canadienne d'Aide à la Famille Immigrante Sénégalaise). Il ne constitue pas un reçu officiel pour fins d'impôt. Questions : infos@acafis.ca — www.acafis.ca</p>
  </div>
</div>`;
}

export interface PaymentInstructions {
  fullName: string;
  eventTitle: string;
  eventDate: string;
  reference: string;
  amountDue: number;
  adults: number;
  children: number;
  freeChildren?: number;
  interacEmail: string;
  interacQuestion: string | null;
  interacAnswer: string | null;
  deadline: string | null;
}

export function paymentInstructionsText(p: PaymentInstructions, intro: string): string {
  return [
    `Bonjour ${p.fullName},`,
    "",
    intro,
    "",
    `Événement : ${p.eventTitle} — ${p.eventDate}`,
    `Participants : ${peopleLabel(p.adults, p.children, "fr", p.freeChildren)}`,
    `Montant à payer : ${formatMoney(p.amountDue)}`,
    `Votre référence : ${p.reference}`,
    "",
    "Pour payer, envoyez un virement Interac :",
    `  • Destinataire : ${p.interacEmail}`,
    p.interacQuestion && p.interacAnswer ? `  • Question : « ${p.interacQuestion} » — Réponse : ${p.interacAnswer}` : "",
    `  • Montant : ${formatMoney(p.amountDue)}`,
    `  • Message du virement : ${p.reference} — ${p.fullName}`,
    p.deadline ? `  • Avant le : ${frenchDay(p.deadline)}` : "",
    "",
    "Dès que la trésorerie aura reçu votre virement, vous recevrez une confirmation avec votre reçu par courriel.",
    "",
    "Pour toute question ou pour annuler, répondez simplement à ce courriel.",
    "",
    "Le Bureau Exécutif d'ACAFIS Canada",
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
}
