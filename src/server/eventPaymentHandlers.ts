import { getSupabaseClient } from "./supabaseClient.js";
import { verifyAdminSession } from "./adminHandlers.js";
import { getResendClient, EMAIL_FROM } from "./email.js";
import { isValidEmail } from "./validation.js";
import { checkRateLimit, RATE_LIMIT_ERROR } from "./rateLimit.js";
import { verifyMember } from "./handlers.js";
import { isIsoDate, isTimeOfDay } from "../lib/planning.js";
import {
  AdminEventRegistration,
  AdminPaidEvent,
  EVENT_STATUSES,
  EventStatus,
  MAX_PEOPLE_PER_TYPE,
  PAYMENT_METHODS,
  PaymentMethod,
  PublicPaidEvent,
  REGISTRATION_STATUSES,
  RegistrationStatus,
  ReceiptData,
  computeAmountDue,
  formatEventDate,
  formatMoney,
  isValidAmount,
  normalizeEventCode,
  paymentInstructionsText,
  peopleLabel,
  receiptHtml,
  receiptNumberFor,
  receiptText,
  seatsFor,
  statusForPayment,
} from "../lib/eventPayments.js";

// Paiements d'événements (Réveillon, galas...) : inscription publique, suivi
// des virements Interac par le Bureau, reçus numérotés envoyés par courriel.

interface HandlerResult<T> {
  status: number;
  body: T;
}

const SERVER_ERROR = "Erreur serveur, réessayez dans un instant.";
const NOT_CONFIGURED_ERROR = "Les inscriptions en ligne ne sont pas encore configurées.";
const CONTACT_TO_EMAIL = process.env.CONTACT_TO_EMAIL || "infos@acafis.ca";
// Avis de nouvelle inscription : boîte commune et trésorerie (liste séparée par des virgules).
const PAYMENTS_TO_EMAILS = (process.env.PAYMENTS_TO_EMAIL || process.env.MEMBERSHIP_TO_EMAIL || "infos@acafis.ca,pbsonko@yahoo.fr")
  .split(",")
  .map((address) => address.trim())
  .filter(Boolean);
const LIMITS = { title: 200, short: 200, long: 4000 };

type Row = Record<string, any>;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function torontoToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
}

function isPeopleCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_PEOPLE_PER_TYPE;
}

function isPhone(value: string): boolean {
  return /^[0-9+().\s-]{7,25}$/.test(value);
}

function eventFromRow(row: Row, taken: number): AdminPaidEvent {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    code: row.code,
    startsOn: row.starts_on,
    startTime: row.start_time,
    location: row.location,
    registrationDeadline: row.registration_deadline,
    priceMemberAdult: Number(row.price_member_adult),
    priceGuestAdult: Number(row.price_guest_adult),
    priceChild: Number(row.price_child),
    priceNote: row.price_note,
    freeChildAge: row.free_child_age ?? null,
    interacEmail: row.interac_email,
    interacQuestion: row.interac_question,
    interacAnswer: row.interac_answer,
    status: row.status as EventStatus,
    capacity: row.capacity,
    spotsLeft: row.capacity === null ? null : Math.max(0, row.capacity - taken),
    updatedAt: row.updated_at,
  };
}

function toPublic(event: AdminPaidEvent): PublicPaidEvent {
  const { status: _status, capacity: _capacity, updatedAt: _updatedAt, ...rest } = event;
  return rest;
}

function registrationFromRow(row: Row): AdminEventRegistration {
  return {
    id: row.id,
    eventId: row.event_id,
    reference: row.reference,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    isMember: row.is_member,
    memberId: row.member_id,
    adults: row.adults,
    children: row.children,
    freeChildren: row.free_children ?? 0,
    amountDue: Number(row.amount_due),
    status: row.status as RegistrationStatus,
    amountPaid: Number(row.amount_paid),
    paidOn: row.paid_on,
    paymentMethod: row.payment_method as PaymentMethod | null,
    paymentNote: row.payment_note,
    receiptNumber: row.receipt_number,
    receiptSentAt: row.receipt_sent_at,
    reminderSentAt: row.reminder_sent_at,
    confirmedByName: row.confirmed_by_name,
    adminNotes: row.admin_notes,
    source: row.source,
    createdAt: row.created_at,
  };
}

// Personnes déjà inscrites (annulations et remboursements exclus), par événement.
function seatsTaken(registrations: Row[]): Map<string, number> {
  const taken = new Map<string, number>();
  for (const r of registrations) {
    if (r.status === "annule" || r.status === "rembourse") continue;
    taken.set(r.event_id, (taken.get(r.event_id) || 0) + seatsFor({ adults: r.adults, children: r.children, freeChildren: r.free_children }));
  }
  return taken;
}

// ilike sans jokers : « _ » et « % » sont fréquents dans les courriels.
function exactInsensitive(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

// Membre reconnu par son numéro de carte, sinon par son courriel.
async function findMember(memberId: string | null, email: string | null): Promise<Row | null> {
  const supabase = getSupabaseClient()!;
  if (memberId) {
    const { data } = await supabase
      .from("members")
      .select("member_id, first_name, last_name, payment_status")
      .ilike("member_id", exactInsensitive(memberId))
      .maybeSingle();
    if (data) return data;
  }
  if (email) {
    const { data } = await supabase
      .from("members")
      .select("member_id, first_name, last_name, payment_status")
      .ilike("email", exactInsensitive(email))
      .maybeSingle();
    if (data) return data;
  }
  return null;
}

const REGISTER_RPC_ERRORS: Record<string, { status: number; code: string; error: string }> = {
  event_not_found: { status: 404, code: "not_found", error: "Événement introuvable." },
  event_closed: { status: 409, code: "closed", error: "Les inscriptions à cet événement sont fermées." },
  deadline_passed: { status: 409, code: "closed", error: "La date limite d'inscription est passée." },
  event_full: { status: 409, code: "full", error: "Il ne reste pas assez de places." },
  already_registered: { status: 409, code: "duplicate", error: "Cette adresse courriel est déjà inscrite à cet événement." },
};

function rpcError(message: string) {
  const key = Object.keys(REGISTER_RPC_ERRORS).find((k) => message.includes(k));
  return key ? REGISTER_RPC_ERRORS[key] : null;
}

function instructionsFor(event: Row, reg: Row): Parameters<typeof paymentInstructionsText>[0] {
  return {
    fullName: reg.full_name,
    eventTitle: event.title,
    eventDate: formatEventDate(event.starts_on, event.start_time),
    reference: reg.reference,
    amountDue: Number(reg.amount_due) - Number(reg.amount_paid || 0),
    adults: reg.adults,
    children: reg.children,
    freeChildren: reg.free_children ?? 0,
    interacEmail: event.interac_email,
    interacQuestion: event.interac_question,
    interacAnswer: event.interac_answer,
    deadline: event.registration_deadline,
  };
}

function receiptFor(event: Row, reg: Row): ReceiptData {
  return {
    receiptNumber: reg.receipt_number,
    issuedOn: torontoToday(),
    eventTitle: event.title,
    eventDate: formatEventDate(event.starts_on, event.start_time),
    eventLocation: event.location,
    reference: reg.reference,
    fullName: reg.full_name,
    email: reg.email,
    memberId: reg.member_id,
    adults: reg.adults,
    children: reg.children,
    freeChildren: reg.free_children ?? 0,
    amountDue: Number(reg.amount_due),
    amountPaid: Number(reg.amount_paid),
    paidOn: reg.paid_on,
    paymentMethod: reg.payment_method,
    confirmedByName: reg.confirmed_by_name,
  };
}

// Envoie le reçu ; renvoie un message d'erreur, ou null si tout s'est bien passé.
async function sendReceiptEmail(event: Row, reg: Row): Promise<string | null> {
  if (!reg.email) return "Aucun courriel pour cette inscription : imprimez le reçu et remettez-le en main propre.";
  const resend = getResendClient();
  if (!resend) return "L'envoi de courriels n'est pas configuré (RESEND_API_KEY).";
  const receipt = receiptFor(event, reg);
  const fullyPaid = reg.status === "paye";
  const intro = fullyPaid
    ? `Nous confirmons la réception de votre paiement pour « ${event.title} ». Votre inscription est confirmée : au plaisir de vous y accueillir !`
    : `Nous confirmons la réception d'un paiement partiel pour « ${event.title} ». Le solde reste à régler pour confirmer votre inscription.`;
  try {
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: reg.email,
      replyTo: CONTACT_TO_EMAIL,
      subject: `${fullyPaid ? "Paiement confirmé" : "Paiement partiel reçu"} : ${event.title} — reçu ${reg.receipt_number}`,
      text: [`Bonjour ${reg.full_name},`, "", intro, "", receiptText(receipt), "", "Le Bureau Exécutif d'ACAFIS Canada"].join("\n"),
      html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:14px;line-height:1.5">
<p>Bonjour ${reg.full_name.replace(/</g, "&lt;")},</p><p>${intro.replace(/</g, "&lt;")}</p>${receiptHtml(receipt)}
<p style="margin-top:20px">Le Bureau Exécutif d'ACAFIS Canada</p></div>`,
    });
    if (error) {
      console.error("Resend receipt email failed:", error);
      return "Le reçu n'a pas pu être envoyé par courriel. Réessayez avec « Renvoyer le reçu ».";
    }
  } catch (sendError) {
    console.error("Resend receipt email failed:", sendError);
    return "Le reçu n'a pas pu être envoyé par courriel. Réessayez avec « Renvoyer le reçu ».";
  }
  await getSupabaseClient()!.from("paid_event_registrations").update({ receipt_sent_at: new Date().toISOString() }).eq("id", reg.id);
  return null;
}

async function sendInstructionsEmail(event: Row, reg: Row, reminder: boolean): Promise<string | null> {
  if (!reg.email) return "Aucun courriel pour cette inscription.";
  const resend = getResendClient();
  if (!resend) return "L'envoi de courriels n'est pas configuré (RESEND_API_KEY).";
  const intro = reminder
    ? `Petit rappel : nous n'avons pas encore reçu le paiement de votre inscription à « ${event.title} ». Si vous l'avez déjà envoyé, merci de ne pas tenir compte de ce message.`
    : `Merci ! Votre inscription à « ${event.title} » est enregistrée. Elle sera confirmée à la réception de votre paiement.`;
  try {
    const { error } = await resend.emails.send({
      from: EMAIL_FROM,
      to: reg.email,
      replyTo: CONTACT_TO_EMAIL,
      subject: `${reminder ? "Rappel de paiement" : "Inscription reçue"} : ${event.title} (réf. ${reg.reference})`,
      text: paymentInstructionsText(instructionsFor(event, reg), intro),
    });
    if (error) {
      console.error("Resend payment instructions email failed:", error);
      return "Le courriel n'a pas pu être envoyé.";
    }
  } catch (sendError) {
    console.error("Resend payment instructions email failed:", sendError);
    return "Le courriel n'a pas pu être envoyé.";
  }
  return null;
}

async function loadRegistration(id: string | undefined): Promise<{ reg: Row; event: Row } | null> {
  if (!id) return null;
  const supabase = getSupabaseClient()!;
  const { data: reg } = await supabase.from("paid_event_registrations").select("*").eq("id", id).maybeSingle();
  if (!reg) return null;
  const { data: event } = await supabase.from("paid_events").select("*").eq("id", reg.event_id).maybeSingle();
  return event ? { reg, event } : null;
}

// ---------------------------------------------------------------------------
// Public : événements ouverts et inscription
// ---------------------------------------------------------------------------

export async function handlePublicPaidEvents(): Promise<HandlerResult<{ events?: PublicPaidEvent[]; error?: string }>> {
  const supabase = getSupabaseClient();
  if (!supabase) return { status: 200, body: { events: [] } };

  const { data: events, error } = await supabase
    .from("paid_events")
    .select("*")
    .eq("status", "ouvert")
    .gte("starts_on", torontoToday())
    .order("starts_on", { ascending: true });
  if (error) {
    console.error("Public paid events failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  if (!events || events.length === 0) return { status: 200, body: { events: [] } };

  const { data: regs, error: regsError } = await supabase
    .from("paid_event_registrations")
    .select("event_id, adults, children, free_children, status")
    .in(
      "event_id",
      events.map((e: Row) => e.id)
    );
  if (regsError) {
    console.error("Public paid events seats failed:", regsError);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  const taken = seatsTaken(regs || []);
  return { status: 200, body: { events: events.map((e: Row) => toPublic(eventFromRow(e, taken.get(e.id) || 0))) } };
}

export interface PaidEventRegisterBody {
  eventId?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  // Tarif membre : session de l'Espace Membre (connexion par courriel + code).
  memberSession?: { email?: string; sessionToken?: string } | null;
  adults?: number;
  children?: number;
  freeChildren?: number;
  // Piège à robots : champ caché qui doit rester vide.
  website?: string;
}

export async function handlePaidEventRegister(
  data: PaidEventRegisterBody,
  ip: string
): Promise<
  HandlerResult<{
    reference?: string;
    amountDue?: number;
    memberId?: string | null;
    code?: string;
    error?: string;
  }>
> {
  const supabase = getSupabaseClient();
  if (!supabase) return { status: 503, body: { error: NOT_CONFIGURED_ERROR } };

  if (data.website) return { status: 400, body: { error: "Requête invalide." } };
  const fullName = text(data.fullName, 120);
  let email = (data.email || "").trim().toLowerCase();
  const phone = text(data.phone, 25);
  const adults = data.adults;
  const children = data.children ?? 0;
  const requestedFree = data.freeChildren ?? 0;

  if (!data.eventId) return { status: 400, body: { error: "Événement manquant." } };
  if (!fullName || fullName.length < 2) return { status: 400, body: { error: "Nom invalide." } };
  if (!isValidEmail(email)) return { status: 400, body: { error: "Adresse courriel invalide." } };
  if (phone && !isPhone(phone)) return { status: 400, body: { error: "Numéro de téléphone invalide." } };
  if (!isPeopleCount(adults) || !isPeopleCount(children) || !isPeopleCount(requestedFree) || adults + children + requestedFree < 1) {
    return { status: 400, body: { error: "Nombre de participants invalide." } };
  }

  if (!(await checkRateLimit(ip, { bucket: "paid-event-register", limit: 8, windowMinutes: 60 }))) {
    return { status: 429, body: { error: RATE_LIMIT_ERROR } };
  }

  const { data: event } = await supabase.from("paid_events").select("*").eq("id", data.eventId).maybeSingle();
  if (!event || event.status === "brouillon") return { status: 404, body: { code: "not_found", error: "Événement introuvable." } };
  // Sans âge de gratuité, l'événement n'a pas de catégorie tout-petit.
  const freeChildren = event.free_child_age ? requestedFree : 0;
  if (adults + children + freeChildren < 1) return { status: 400, body: { error: "Nombre de participants invalide." } };

  // Le tarif membre exige une session valide : le serveur ne se fie pas à une
  // simple case cochée ni à un numéro de carte, qui se devinent.
  let memberId: string | null = null;
  if (data.memberSession) {
    const session = await verifyMember(data.memberSession, ip);
    if (session.status !== 200 || !session.body.member) {
      return {
        status: 401,
        body: { code: "session_expired", error: "Votre session membre a expiré. Reconnectez-vous avec un code reçu par courriel." },
      };
    }
    const member = session.body.member as { memberId: string; email: string };
    memberId = member.memberId;
    // L'inscription d'un membre se fait à l'adresse de son Espace Membre.
    email = member.email.toLowerCase();
  }

  const amountDue = computeAmountDue(
    {
      priceMemberAdult: Number(event.price_member_adult),
      priceGuestAdult: Number(event.price_guest_adult),
      priceChild: Number(event.price_child),
    },
    memberId !== null,
    adults,
    children
  );

  const { data: reg, error } = await supabase.rpc("register_for_paid_event", {
    p_event_id: event.id,
    p_full_name: fullName,
    p_email: email,
    p_phone: phone,
    p_is_member: memberId !== null,
    p_member_id: memberId,
    p_adults: adults,
    p_children: children,
    p_amount_due: amountDue,
    p_force: false,
    p_free_children: freeChildren,
  });

  if (error) {
    const known = rpcError(error.message);
    if (known) return { status: known.status, body: { code: known.code, error: known.error } };
    console.error("Supabase register_for_paid_event failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }

  // Inscription gratuite (ex. enfants seulement, tarif 0 $) : rien à payer.
  if (amountDue === 0) {
    await supabase
      .from("paid_event_registrations")
      .update({ status: "paye", updated_at: new Date().toISOString() })
      .eq("id", reg.id);
  }

  const resend = getResendClient();
  if (resend) {
    if (amountDue > 0) {
      await sendInstructionsEmail(event, reg, false);
    }
    try {
      await resend.emails.send({
        from: EMAIL_FROM,
        to: PAYMENTS_TO_EMAILS,
        replyTo: email,
        subject: `[Inscription ${event.code}] ${fullName} — ${peopleLabel(adults, children, "fr", freeChildren)} — ${formatMoney(amountDue)}`,
        text: [
          `Nouvelle inscription à « ${event.title} » sur acafis.ca.`,
          "",
          `Référence : ${reg.reference}`,
          `Nom : ${fullName}`,
          `Courriel : ${email}`,
          `Téléphone : ${phone || "Non renseigné"}`,
          `Membre : ${memberId || "Non"}`,
          `Participants : ${peopleLabel(adults, children, "fr", freeChildren)}`,
          `Montant attendu : ${formatMoney(amountDue)}`,
          "",
          `À la réception du virement Interac (message « ${reg.reference} »), confirmez le paiement dans l'onglet Paiements de l'espace admin : https://www.acafis.ca/admin`,
        ].join("\n"),
      });
    } catch (sendError) {
      console.error("Resend paid event notice failed:", sendError);
    }
  }

  return { status: 200, body: { reference: reg.reference, amountDue, memberId } };
}

// ---------------------------------------------------------------------------
// Admin : liste
// ---------------------------------------------------------------------------

export async function handleAdminPaymentsList(data: { token?: string }): Promise<
  HandlerResult<{
    events?: AdminPaidEvent[];
    registrations?: AdminEventRegistration[];
    // Numéros de membres dont la cotisation de l'année n'est pas payée.
    unpaidMembers?: string[];
    error?: string;
  }>
> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };

  const supabase = getSupabaseClient()!;
  const [events, regs] = await Promise.all([
    supabase.from("paid_events").select("*").order("starts_on", { ascending: false }),
    supabase.from("paid_event_registrations").select("*").order("created_at", { ascending: true }),
  ]);
  if (events.error || regs.error) {
    console.error("Admin payments list failed:", events.error || regs.error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }

  const memberIds = [...new Set((regs.data || []).map((r: Row) => r.member_id).filter(Boolean))];
  let unpaidMembers: string[] = [];
  if (memberIds.length) {
    const { data: members } = await supabase.from("members").select("member_id, payment_status").in("member_id", memberIds);
    unpaidMembers = (members || []).filter((m: Row) => m.payment_status !== "paid").map((m: Row) => m.member_id);
  }

  const taken = seatsTaken(regs.data || []);
  return {
    status: 200,
    body: {
      events: (events.data || []).map((e: Row) => eventFromRow(e, taken.get(e.id) || 0)),
      registrations: (regs.data || []).map(registrationFromRow),
      unpaidMembers,
    },
  };
}

// ---------------------------------------------------------------------------
// Admin : fiche événement
// ---------------------------------------------------------------------------

export interface AdminPaidEventBody {
  token?: string;
  id?: string;
  title?: string;
  description?: string | null;
  code?: string;
  startsOn?: string;
  startTime?: string | null;
  location?: string | null;
  registrationDeadline?: string | null;
  capacity?: number | null;
  status?: string;
  priceMemberAdult?: number;
  priceGuestAdult?: number;
  priceChild?: number;
  priceNote?: string | null;
  freeChildAge?: number | null;
  interacEmail?: string;
  interacQuestion?: string | null;
  interacAnswer?: string | null;
}

export async function handleAdminPaidEventSave(data: AdminPaidEventBody): Promise<HandlerResult<{ id?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };

  const title = text(data.title, LIMITS.title);
  if (!title) return { status: 400, body: { error: "Le titre de l'événement est requis." } };
  const code = normalizeEventCode(data.code);
  if (!code) return { status: 400, body: { error: "Code invalide : 2 à 10 lettres majuscules ou chiffres (ex. REV26)." } };
  if (!isIsoDate(data.startsOn)) return { status: 400, body: { error: "Date de l'événement invalide." } };
  const startTime = data.startTime ? data.startTime : null;
  if (startTime !== null && !isTimeOfDay(startTime)) return { status: 400, body: { error: "Heure invalide (HH:MM)." } };
  const deadline = data.registrationDeadline ? data.registrationDeadline : null;
  if (deadline !== null && !isIsoDate(deadline)) return { status: 400, body: { error: "Date limite invalide." } };
  if (deadline !== null && deadline > data.startsOn!) {
    return { status: 400, body: { error: "La date limite doit précéder l'événement." } };
  }
  const capacity = data.capacity === null || data.capacity === undefined ? null : data.capacity;
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000)) {
    return { status: 400, body: { error: "Capacité invalide." } };
  }
  if (!EVENT_STATUSES.includes(data.status as EventStatus)) return { status: 400, body: { error: "Statut invalide." } };
  for (const price of [data.priceMemberAdult, data.priceGuestAdult, data.priceChild]) {
    if (!isValidAmount(price)) return { status: 400, body: { error: "Tarif invalide." } };
  }
  const freeChildAge = data.freeChildAge === null || data.freeChildAge === undefined ? null : data.freeChildAge;
  if (freeChildAge !== null && (!Number.isInteger(freeChildAge) || freeChildAge < 1 || freeChildAge > 17)) {
    return { status: 400, body: { error: "Âge de gratuité invalide (1 à 17 ans)." } };
  }
  const interacEmail = (data.interacEmail || "").trim().toLowerCase();
  if (!isValidEmail(interacEmail)) return { status: 400, body: { error: "Courriel Interac invalide." } };

  const columns = {
    title,
    description: text(data.description, LIMITS.long),
    code,
    starts_on: data.startsOn,
    start_time: startTime,
    location: text(data.location, LIMITS.short),
    registration_deadline: deadline,
    capacity,
    status: data.status,
    price_member_adult: data.priceMemberAdult,
    price_guest_adult: data.priceGuestAdult,
    price_child: data.priceChild,
    price_note: text(data.priceNote, LIMITS.long),
    free_child_age: freeChildAge,
    interac_email: interacEmail,
    interac_question: text(data.interacQuestion, LIMITS.short),
    interac_answer: text(data.interacAnswer, LIMITS.short),
    updated_at: new Date().toISOString(),
  };

  const supabase = getSupabaseClient()!;
  const query = data.id
    ? supabase.from("paid_events").update(columns).eq("id", data.id).select("id").maybeSingle()
    : supabase
        .from("paid_events")
        .insert({ ...columns, created_by_email: verification.admin!.email })
        .select("id")
        .single();
  const { data: saved, error } = await query;
  if (error) {
    if ((error as { code?: string }).code === "23505") return { status: 409, body: { error: "Ce code est déjà utilisé par un autre événement." } };
    console.error("Admin paid event save failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  if (!saved) return { status: 404, body: { error: "Événement introuvable." } };
  return { status: 200, body: { id: saved.id } };
}

export async function handleAdminPaidEventDelete(data: { token?: string; id?: string }): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  if (!data.id) return { status: 400, body: { error: "Événement manquant." } };

  const supabase = getSupabaseClient()!;
  // Les paiements reçus sont des pièces comptables : on ne les efface pas.
  const { count } = await supabase
    .from("paid_event_registrations")
    .select("id", { count: "exact", head: true })
    .eq("event_id", data.id)
    .gt("amount_paid", 0);
  if ((count || 0) > 0) {
    return { status: 409, body: { error: "Des paiements ont été reçus pour cet événement : passez-le au statut « Terminé » plutôt que de le supprimer." } };
  }
  const { error } = await supabase.from("paid_events").delete().eq("id", data.id);
  if (error) {
    console.error("Admin paid event delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

// ---------------------------------------------------------------------------
// Admin : inscriptions
// ---------------------------------------------------------------------------

export interface AdminRegistrationBody {
  token?: string;
  id?: string;
  eventId?: string;
  fullName?: string;
  email?: string | null;
  phone?: string | null;
  memberId?: string | null;
  adults?: number;
  children?: number;
  freeChildren?: number;
  amountDue?: number;
  adminNotes?: string | null;
}

function validateRegistrationFields(data: AdminRegistrationBody) {
  const fullName = text(data.fullName, 120);
  if (!fullName || fullName.length < 2) return { error: "Nom invalide." };
  const email = data.email ? data.email.trim().toLowerCase() : null;
  if (email && !isValidEmail(email)) return { error: "Adresse courriel invalide." };
  const phone = text(data.phone, 25);
  if (phone && !isPhone(phone)) return { error: "Numéro de téléphone invalide." };
  const adults = data.adults ?? 0;
  const children = data.children ?? 0;
  const freeChildren = data.freeChildren ?? 0;
  if (!isPeopleCount(adults) || !isPeopleCount(children) || !isPeopleCount(freeChildren) || adults + children + freeChildren < 1) {
    return { error: "Nombre de participants invalide." };
  }
  return { fullName, email, phone, adults, children, freeChildren, memberInput: text(data.memberId, 40) };
}

// Ajout par le Bureau (inscription reçue par téléphone, en personne...).
// Ignore le statut, la date limite et la capacité de l'événement.
export async function handleAdminRegistrationAdd(data: AdminRegistrationBody): Promise<HandlerResult<{ id?: string; reference?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  if (!data.eventId) return { status: 400, body: { error: "Événement manquant." } };

  const fields = validateRegistrationFields(data);
  if ("error" in fields) return { status: 400, body: { error: fields.error } };

  const supabase = getSupabaseClient()!;
  const { data: event } = await supabase.from("paid_events").select("*").eq("id", data.eventId).maybeSingle();
  if (!event) return { status: 404, body: { error: "Événement introuvable." } };

  let memberId: string | null = null;
  if (fields.memberInput) {
    const member = await findMember(fields.memberInput, null);
    if (!member) return { status: 400, body: { error: "Numéro de membre introuvable." } };
    memberId = member.member_id;
  }

  const amountDue =
    data.amountDue !== undefined && data.amountDue !== null
      ? data.amountDue
      : computeAmountDue(
          {
            priceMemberAdult: Number(event.price_member_adult),
            priceGuestAdult: Number(event.price_guest_adult),
            priceChild: Number(event.price_child),
          },
          memberId !== null,
          fields.adults,
          fields.children
        );
  if (!isValidAmount(amountDue)) return { status: 400, body: { error: "Montant dû invalide." } };

  const { data: reg, error } = await supabase.rpc("register_for_paid_event", {
    p_event_id: event.id,
    p_full_name: fields.fullName,
    p_email: fields.email,
    p_phone: fields.phone,
    p_is_member: memberId !== null,
    p_member_id: memberId,
    p_adults: fields.adults,
    p_children: fields.children,
    p_amount_due: amountDue,
    p_force: true,
    p_free_children: fields.freeChildren,
  });
  if (error) {
    const known = rpcError(error.message);
    if (known) return { status: known.status, body: { error: known.error } };
    console.error("Admin register_for_paid_event failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  const notes = text(data.adminNotes, LIMITS.long);
  if (notes) await supabase.from("paid_event_registrations").update({ admin_notes: notes }).eq("id", reg.id);
  return { status: 200, body: { id: reg.id, reference: reg.reference } };
}

export async function handleAdminRegistrationUpdate(data: AdminRegistrationBody): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };

  const fields = validateRegistrationFields(data);
  if ("error" in fields) return { status: 400, body: { error: fields.error } };
  if (!isValidAmount(data.amountDue)) return { status: 400, body: { error: "Montant dû invalide." } };

  let memberId: string | null = null;
  if (fields.memberInput) {
    const member = await findMember(fields.memberInput, null);
    if (!member) return { status: 400, body: { error: "Numéro de membre introuvable." } };
    memberId = member.member_id;
  }

  const { reg } = found;
  // Un changement de montant dû peut faire passer un paiement de partiel à complet (ou l'inverse).
  const status: RegistrationStatus =
    reg.status === "paye" || reg.status === "partiel" ? statusForPayment(data.amountDue!, Number(reg.amount_paid)) : reg.status;

  const { error } = await getSupabaseClient()!
    .from("paid_event_registrations")
    .update({
      full_name: fields.fullName,
      email: fields.email,
      phone: fields.phone,
      is_member: memberId !== null,
      member_id: memberId,
      adults: fields.adults,
      children: fields.children,
      free_children: fields.freeChildren,
      amount_due: data.amountDue,
      status,
      admin_notes: text(data.adminNotes, LIMITS.long),
      updated_at: new Date().toISOString(),
    })
    .eq("id", reg.id);
  if (error) {
    if ((error as { code?: string }).code === "23505") return { status: 409, body: { error: "Cette adresse courriel est déjà inscrite à cet événement." } };
    console.error("Admin registration update failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

export interface AdminConfirmPaymentBody {
  token?: string;
  id?: string;
  amountPaid?: number;
  paidOn?: string;
  paymentMethod?: string;
  paymentNote?: string | null;
  sendReceipt?: boolean;
}

// Confirme un paiement reçu : montant total reçu à ce jour, date, mode ; attribue
// un numéro de reçu (une seule fois par inscription) et l'envoie par courriel.
export async function handleAdminConfirmPayment(
  data: AdminConfirmPaymentBody
): Promise<HandlerResult<{ success?: boolean; receiptNumber?: string; warning?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };
  if (!isValidAmount(data.amountPaid) || data.amountPaid <= 0) return { status: 400, body: { error: "Montant reçu invalide." } };
  if (!isIsoDate(data.paidOn) || data.paidOn > torontoToday()) return { status: 400, body: { error: "Date de paiement invalide." } };
  if (!PAYMENT_METHODS.includes(data.paymentMethod as PaymentMethod)) return { status: 400, body: { error: "Mode de paiement invalide." } };

  const supabase = getSupabaseClient()!;
  const { reg, event } = found;
  if (reg.status === "annule" || reg.status === "rembourse") {
    return { status: 409, body: { error: "Cette inscription est annulée : remettez-la en attente avant de confirmer un paiement." } };
  }

  let receiptNumber: string | null = reg.receipt_number;
  if (!receiptNumber) {
    const { data: seq, error: seqError } = await supabase.rpc("next_paid_event_receipt", { p_event_id: event.id });
    if (seqError || typeof seq !== "number") {
      console.error("next_paid_event_receipt failed:", seqError);
      return { status: 500, body: { error: SERVER_ERROR } };
    }
    receiptNumber = receiptNumberFor(event.code, seq);
  }

  const { data: updated, error } = await supabase
    .from("paid_event_registrations")
    .update({
      amount_paid: data.amountPaid,
      paid_on: data.paidOn,
      payment_method: data.paymentMethod,
      payment_note: text(data.paymentNote, LIMITS.short),
      status: statusForPayment(Number(reg.amount_due), data.amountPaid!),
      receipt_number: receiptNumber,
      confirmed_by_name: verification.admin!.name || verification.admin!.email,
      updated_at: new Date().toISOString(),
    })
    .eq("id", reg.id)
    .select("*")
    .single();
  if (error) {
    console.error("Admin confirm payment failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }

  const warning = data.sendReceipt === false ? null : await sendReceiptEmail(event, updated);
  return { status: 200, body: { success: true, receiptNumber, ...(warning ? { warning } : {}) } };
}

export async function handleAdminResendReceipt(data: { token?: string; id?: string }): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };
  if (!found.reg.receipt_number || !(Number(found.reg.amount_paid) > 0)) {
    return { status: 409, body: { error: "Aucun paiement confirmé : pas de reçu à envoyer." } };
  }
  const problem = await sendReceiptEmail(found.event, found.reg);
  if (problem) return { status: 502, body: { error: problem } };
  return { status: 200, body: { success: true } };
}

export async function handleAdminPaymentReminder(data: { token?: string; id?: string }): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };
  if (!["en_attente", "partiel"].includes(found.reg.status)) {
    return { status: 409, body: { error: "Rien à payer pour cette inscription." } };
  }
  const problem = await sendInstructionsEmail(found.event, found.reg, true);
  if (problem) return { status: 502, body: { error: problem } };
  await getSupabaseClient()!
    .from("paid_event_registrations")
    .update({ reminder_sent_at: new Date().toISOString() })
    .eq("id", found.reg.id);
  return { status: 200, body: { success: true } };
}

// Annuler, marquer remboursé, ou remettre en attente (annule la confirmation
// de paiement ; le numéro de reçu reste attaché à l'inscription).
export async function handleAdminRegistrationSetStatus(data: {
  token?: string;
  id?: string;
  status?: string;
}): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  if (!["annule", "rembourse", "en_attente"].includes(data.status || "") || !REGISTRATION_STATUSES.includes(data.status as RegistrationStatus)) {
    return { status: 400, body: { error: "Statut invalide." } };
  }
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };

  const update: Row = { status: data.status, updated_at: new Date().toISOString() };
  if (data.status === "en_attente") {
    update.amount_paid = 0;
    update.paid_on = null;
    update.payment_method = null;
  }
  const { error } = await getSupabaseClient()!.from("paid_event_registrations").update(update).eq("id", found.reg.id);
  if (error) {
    // 23505 : remettre en attente une inscription annulée dont le courriel s'est réinscrit depuis.
    if ((error as { code?: string }).code === "23505") {
      return { status: 409, body: { error: "Ce courriel a une autre inscription active pour cet événement." } };
    }
    console.error("Admin registration status failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

export async function handleAdminRegistrationDelete(data: { token?: string; id?: string }): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const found = await loadRegistration(data.id);
  if (!found) return { status: 404, body: { error: "Inscription introuvable." } };
  if (found.reg.receipt_number) {
    return { status: 409, body: { error: "Un reçu a été émis pour cette inscription : annulez-la plutôt que de la supprimer." } };
  }
  const { error } = await getSupabaseClient()!.from("paid_event_registrations").delete().eq("id", found.reg.id);
  if (error) {
    console.error("Admin registration delete failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}
