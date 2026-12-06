import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Undo2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useTranslation, TranslationKey } from "../../i18n/translations";
import { todayIso } from "../../lib/planning";
import {
  AdminEventRegistration,
  AdminPaidEvent,
  EVENT_STATUSES,
  EventStatus,
  PAYMENT_METHODS,
  PaymentMethod,
  REGISTRATION_STATUSES,
  RegistrationStatus,
  balanceDue,
  computeAmountDue,
  formatEventDate,
  formatMoney,
  peopleLabel,
  receiptHtml,
} from "../../lib/eventPayments";

const INPUT = "w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white";
const LABEL = "block text-xs font-semibold text-slate-600 mb-1";
const BTN_PRIMARY = "flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer disabled:opacity-60";
const BTN_SECONDARY = "flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer";
// Boutons d'action avec texte (plus clairs que des icônes seules pour le Bureau).
const ICON_BTN =
  "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 cursor-pointer";

const EVENT_STATUS_STYLES: Record<EventStatus, string> = {
  brouillon: "bg-slate-200 text-slate-700",
  ouvert: "bg-emerald-700 text-white",
  ferme: "bg-amber-100 text-amber-800",
  termine: "bg-slate-100 text-slate-500",
};

const REG_STATUS_STYLES: Record<RegistrationStatus, string> = {
  en_attente: "bg-amber-100 text-amber-800",
  partiel: "bg-sky-100 text-sky-800",
  paye: "bg-emerald-700 text-white",
  annule: "bg-slate-200 text-slate-600",
  rembourse: "bg-violet-100 text-violet-800",
};

interface EventEditor {
  id?: string;
  title: string;
  description: string;
  code: string;
  startsOn: string;
  startTime: string;
  location: string;
  registrationDeadline: string;
  capacity: string;
  status: EventStatus;
  priceMemberAdult: string;
  priceGuestAdult: string;
  priceChild: string;
  priceNote: string;
  freeChildAge: string;
  interacEmail: string;
  interacQuestion: string;
  interacAnswer: string;
}

interface RegistrationEditor {
  id?: string;
  fullName: string;
  email: string;
  phone: string;
  memberId: string;
  adults: string;
  children: string;
  freeChildren: string;
  amountDue: string;
  // Montant dû saisi à la main (sinon recalculé selon les tarifs).
  amountTouched: boolean;
  adminNotes: string;
}

interface PaymentDraft {
  id: string;
  amountPaid: string;
  paidOn: string;
  paymentMethod: PaymentMethod;
  paymentNote: string;
  sendReceipt: boolean;
}

function blankEvent(): EventEditor {
  const year = new Date().getFullYear();
  return {
    title: `Réveillon de fin d'année ${year}`,
    description: "",
    code: `REV${String(year).slice(2)}`,
    startsOn: `${year}-12-31`,
    startTime: "20:00",
    location: "",
    registrationDeadline: `${year}-12-24`,
    capacity: "",
    status: "brouillon",
    priceMemberAdult: "",
    priceGuestAdult: "",
    priceChild: "0",
    priceNote: "",
    freeChildAge: "",
    interacEmail: "acafisfinance2@gmail.com",
    interacQuestion: "Pays ?",
    interacAnswer: "Senegal",
  };
}

function editorFromEvent(e: AdminPaidEvent): EventEditor {
  return {
    id: e.id,
    title: e.title,
    description: e.description || "",
    code: e.code,
    startsOn: e.startsOn,
    startTime: e.startTime || "",
    location: e.location || "",
    registrationDeadline: e.registrationDeadline || "",
    capacity: e.capacity === null ? "" : String(e.capacity),
    status: e.status,
    priceMemberAdult: String(e.priceMemberAdult),
    priceGuestAdult: String(e.priceGuestAdult),
    priceChild: String(e.priceChild),
    priceNote: e.priceNote || "",
    freeChildAge: e.freeChildAge === null ? "" : String(e.freeChildAge),
    interacEmail: e.interacEmail,
    interacQuestion: e.interacQuestion || "",
    interacAnswer: e.interacAnswer || "",
  };
}

// « 45 », « 45,50 » ou « 45.50 » → 45.5 ; vide ou invalide → NaN.
function parseAmount(value: string): number {
  const cleaned = value.replace(/\s|\$/g, "").replace(",", ".");
  return cleaned === "" ? NaN : Number(cleaned);
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const AdminPayments: React.FC<{ token: string }> = ({ token }) => {
  const { t, lang } = useTranslation();
  const today = todayIso();

  const [events, setEvents] = useState<AdminPaidEvent[]>([]);
  const [registrations, setRegistrations] = useState<AdminEventRegistration[]>([]);
  const [unpaidMembers, setUnpaidMembers] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [eventEditor, setEventEditor] = useState<EventEditor | null>(null);
  const [regEditor, setRegEditor] = useState<RegistrationEditor | null>(null);
  const [payment, setPayment] = useState<PaymentDraft | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<RegistrationStatus | "all">("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const eventEditorRef = useRef<HTMLFormElement>(null);
  const regEditorRef = useRef<HTMLFormElement>(null);

  // Les formulaires s'ouvrent en haut de l'onglet : on y fait défiler la page.
  const eventEditorKey = eventEditor ? eventEditor.id ?? "new" : null;
  useEffect(() => {
    if (!eventEditorKey || !eventEditorRef.current) return;
    eventEditorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    eventEditorRef.current.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [eventEditorKey]);
  const regEditorKey = regEditor ? regEditor.id ?? "new" : null;
  useEffect(() => {
    if (!regEditorKey || !regEditorRef.current) return;
    regEditorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    regEditorRef.current.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [regEditorKey]);

  const post = async (action: string, body: Record<string, unknown>) => {
    const response = await fetch(`/api/admin/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, ...body }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || t("admin.errorGeneric"));
    return data;
  };

  const load = () =>
    post("payments-list", {})
      .then((data) => {
        const list: AdminPaidEvent[] = data.events || [];
        setEvents(list);
        setRegistrations(data.registrations || []);
        setUnpaidMembers(data.unpaidMembers || []);
        setSelectedId((prev) =>
          prev && list.some((e) => e.id === prev) ? prev : (list.find((e) => e.status === "ouvert") || list[0])?.id ?? null
        );
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoaded(true));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const run = async (action: string, body: Record<string, unknown>, successNotice?: string) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await post(action, body);
      await load();
      if (data.warning) setError(data.warning);
      else if (successNotice) setNotice(successNotice);
      return data;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const event = events.find((e) => e.id === selectedId) || null;
  const eventRegs = useMemo(() => registrations.filter((r) => r.eventId === selectedId), [registrations, selectedId]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return eventRegs.filter(
      (r) =>
        (statusFilter === "all" || r.status === statusFilter) &&
        (!q ||
          [r.fullName, r.email, r.phone, r.reference, r.memberId, r.receiptNumber].some((v) => v && v.toLowerCase().includes(q)))
    );
  }, [eventRegs, query, statusFilter]);

  const stats = useMemo(() => {
    const active = eventRegs.filter((r) => r.status !== "annule" && r.status !== "rembourse");
    const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b * 100, 0)) / 100;
    return {
      registrations: active.length,
      adults: active.reduce((n, r) => n + r.adults, 0),
      children: active.reduce((n, r) => n + r.children, 0),
      freeChildren: active.reduce((n, r) => n + r.freeChildren, 0),
      expected: sum(active.map((r) => r.amountDue)),
      collected: sum(eventRegs.filter((r) => r.status !== "rembourse").map((r) => r.amountPaid)),
      outstanding: sum(active.map((r) => balanceDue(r.amountDue, r.amountPaid))),
      paid: active.filter((r) => r.status === "paye").length,
      pending: active.filter((r) => r.status === "en_attente" || r.status === "partiel").length,
    };
  }, [eventRegs]);

  const money = (amount: number) => formatMoney(amount, lang);
  const formatDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(lang === "en" ? "en-CA" : "fr-CA", { day: "numeric", month: "short", year: "numeric" });
  };

  // ------------------------------------------------------------ événement
  const saveEvent = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!eventEditor) return;
    const prices = [eventEditor.priceMemberAdult, eventEditor.priceGuestAdult, eventEditor.priceChild].map(parseAmount);
    if (prices.some((p) => Number.isNaN(p))) {
      setError(t("pay.errorPrice"));
      return;
    }
    const data = await run("payments-event-save", {
      ...eventEditor,
      code: eventEditor.code.toUpperCase(),
      startTime: eventEditor.startTime || null,
      registrationDeadline: eventEditor.registrationDeadline || null,
      capacity: eventEditor.capacity ? Number(eventEditor.capacity) : null,
      freeChildAge: eventEditor.freeChildAge ? Number(eventEditor.freeChildAge) : null,
      priceMemberAdult: prices[0],
      priceGuestAdult: prices[1],
      priceChild: prices[2],
    });
    if (data) {
      setEventEditor(null);
      if (data.id) setSelectedId(data.id);
    }
  };

  // ----------------------------------------------------------- inscriptions
  const suggestedAmount = (ed: RegistrationEditor): number | null => {
    if (!event) return null;
    const adults = Number(ed.adults) || 0;
    const children = Number(ed.children) || 0;
    return computeAmountDue(event, ed.memberId.trim() !== "", adults, children);
  };

  const updateRegEditor = (patch: Partial<RegistrationEditor>) => {
    if (!regEditor) return;
    const next = { ...regEditor, ...patch };
    if (!next.amountTouched) {
      const amount = suggestedAmount(next);
      next.amountDue = amount === null ? next.amountDue : String(amount);
    }
    setRegEditor(next);
  };

  const startNewRegistration = () => {
    setError("");
    setPayment(null);
    const blank: RegistrationEditor = {
      fullName: "",
      email: "",
      phone: "",
      memberId: "",
      adults: "1",
      children: "0",
      freeChildren: "0",
      amountDue: "",
      amountTouched: false,
      adminNotes: "",
    };
    const amount = suggestedAmount(blank);
    setRegEditor({ ...blank, amountDue: amount === null ? "" : String(amount) });
  };

  const startEditRegistration = (r: AdminEventRegistration) => {
    setError("");
    setPayment(null);
    setRegEditor({
      id: r.id,
      fullName: r.fullName,
      email: r.email || "",
      phone: r.phone || "",
      memberId: r.memberId || "",
      adults: String(r.adults),
      children: String(r.children),
      freeChildren: String(r.freeChildren),
      amountDue: String(r.amountDue),
      amountTouched: true,
      adminNotes: r.adminNotes || "",
    });
  };

  const saveRegistration = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!regEditor || !event) return;
    const amountDue = parseAmount(regEditor.amountDue);
    if (Number.isNaN(amountDue)) {
      setError(t("pay.errorPrice"));
      return;
    }
    const body = {
      id: regEditor.id,
      eventId: event.id,
      fullName: regEditor.fullName,
      email: regEditor.email || null,
      phone: regEditor.phone || null,
      memberId: regEditor.memberId || null,
      adults: Number(regEditor.adults),
      children: Number(regEditor.children),
      freeChildren: Number(regEditor.freeChildren) || 0,
      amountDue,
      adminNotes: regEditor.adminNotes || null,
    };
    const data = regEditor.id
      ? await run("payments-registration-update", body, t("pay.savedNotice"))
      : await run("payments-registration-add", body, t("pay.addedNotice"));
    if (data) setRegEditor(null);
  };

  const startPayment = (r: AdminEventRegistration) => {
    setError("");
    setRegEditor(null);
    setPayment({
      id: r.id,
      amountPaid: String(r.amountDue),
      paidOn: r.paidOn || today,
      paymentMethod: r.paymentMethod || "interac",
      paymentNote: r.paymentNote || "",
      sendReceipt: Boolean(r.email),
    });
  };

  const confirmPayment = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!payment) return;
    const amountPaid = parseAmount(payment.amountPaid);
    if (Number.isNaN(amountPaid) || amountPaid <= 0) {
      setError(t("pay.errorPrice"));
      return;
    }
    const data = await run(
      "payments-confirm",
      { ...payment, amountPaid },
      payment.sendReceipt ? t("pay.confirmedSentNotice") : t("pay.confirmedNotice")
    );
    if (data) setPayment(null);
  };

  const openReceipt = (r: AdminEventRegistration) => {
    if (!event || !r.receiptNumber) return;
    const html = receiptHtml({
      receiptNumber: r.receiptNumber,
      issuedOn: today,
      eventTitle: event.title,
      eventDate: formatEventDate(event.startsOn, event.startTime),
      eventLocation: event.location,
      reference: r.reference,
      fullName: r.fullName,
      email: r.email,
      memberId: r.memberId,
      adults: r.adults,
      children: r.children,
      freeChildren: r.freeChildren,
      amountDue: r.amountDue,
      amountPaid: r.amountPaid,
      paidOn: r.paidOn,
      paymentMethod: r.paymentMethod,
      confirmedByName: r.confirmedByName,
    });
    const win = window.open("", "_blank");
    if (!win) {
      setError(t("pay.popupBlocked"));
      return;
    }
    win.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Reçu ${r.receiptNumber}</title>
<style>body{margin:24px;background:#fff}@media print{.no-print{display:none}}</style></head><body>
<div class="no-print" style="text-align:center;margin-bottom:16px"><button onclick="window.print()" style="padding:8px 16px;font-size:14px;cursor:pointer">Imprimer / Enregistrer en PDF</button></div>
${html}</body></html>`);
    win.document.close();
  };

  const exportCsv = () => {
    if (!event) return;
    const header = [
      "Référence",
      "Nom",
      "Courriel",
      "Téléphone",
      "N° membre",
      "Adultes",
      "Enfants",
      "Tout-petits (gratuit)",
      "Montant dû",
      "Montant reçu",
      "Solde",
      "Statut",
      "Payé le",
      "Mode",
      "Note de paiement",
      "N° de reçu",
      "Inscrit le",
      "Source",
      "Notes du Bureau",
    ];
    const rows = eventRegs.map((r) => [
      r.reference,
      r.fullName,
      r.email,
      r.phone,
      r.memberId,
      r.adults,
      r.children,
      r.freeChildren,
      r.amountDue.toFixed(2),
      r.amountPaid.toFixed(2),
      balanceDue(r.amountDue, r.amountPaid).toFixed(2),
      t(`pay.status.${r.status}` as TranslationKey),
      r.paidOn,
      r.paymentMethod ? t(`pay.method.${r.paymentMethod}` as TranslationKey) : "",
      r.paymentNote,
      r.receiptNumber,
      r.createdAt.slice(0, 10),
      r.source === "site" ? "Site" : "Bureau",
      r.adminNotes,
    ]);
    // Point-virgule et BOM : s'ouvre directement dans Excel (paramètres régionaux français).
    const csv = "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `inscriptions-${event.code}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const eventField = (key: keyof EventEditor, labelKey: TranslationKey, props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    eventEditor && (
      <div>
        <label className={LABEL}>{t(labelKey)}</label>
        <input
          {...props}
          value={(eventEditor[key] as string) || ""}
          onChange={(e) => setEventEditor({ ...eventEditor, [key]: e.target.value })}
          className={INPUT}
        />
      </div>
    );

  const publicUrl = lang === "en" ? "/en/evenements" : "/evenements";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t("pay.title")}</h2>
          <p className="text-sm text-slate-600 max-w-2xl">{t("pay.desc")}</p>
        </div>
        <button
          onClick={() => {
            setError("");
            setEventEditor(blankEvent());
          }}
          className={BTN_PRIMARY}
        >
          <Plus className="w-4 h-4" />
          {t("pay.newEvent")}
        </button>
      </div>

      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
      {notice && (
        <p role="status" className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          {notice}
        </p>
      )}

      {/* ------------------------------------------------- éditeur d'événement */}
      {eventEditor && (
        <form ref={eventEditorRef} onSubmit={saveEvent} className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 scroll-mt-4">
          <p className="text-sm font-bold text-slate-900">{eventEditor.id ? t("pay.editEvent") : t("pay.newEvent")}</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-3">{eventField("title", "pay.field.title", { required: true, maxLength: 200 })}</div>
            {eventField("code", "pay.field.code", { required: true, maxLength: 10, pattern: "[A-Za-z0-9]{2,10}", title: t("pay.field.codeHint") })}
            <div className="sm:col-span-4">
              <label className={LABEL}>{t("pay.field.description")}</label>
              <textarea
                rows={3}
                maxLength={4000}
                value={eventEditor.description}
                onChange={(e) => setEventEditor({ ...eventEditor, description: e.target.value })}
                className={INPUT}
              />
            </div>
            {eventField("startsOn", "pay.field.startsOn", { type: "date", required: true })}
            {eventField("startTime", "pay.field.startTime", { type: "time" })}
            <div className="sm:col-span-2">{eventField("location", "pay.field.location", { maxLength: 200 })}</div>
            {eventField("registrationDeadline", "pay.field.deadline", { type: "date" })}
            {eventField("capacity", "pay.field.capacity", { type: "number", min: 1, placeholder: t("pay.field.capacityHint") })}
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("pay.field.status")}</label>
              <select
                value={eventEditor.status}
                onChange={(e) => setEventEditor({ ...eventEditor, status: e.target.value as EventStatus })}
                className={INPUT}
              >
                {EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`pay.eventStatus.${s}` as TranslationKey)} — {t(`pay.eventStatusHint.${s}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            {eventField("priceMemberAdult", "pay.field.priceMember", { required: true, inputMode: "decimal", placeholder: "0,00" })}
            {eventField("priceGuestAdult", "pay.field.priceGuest", { required: true, inputMode: "decimal", placeholder: "0,00" })}
            {eventField("priceChild", "pay.field.priceChild", { required: true, inputMode: "decimal", placeholder: "0,00" })}
            {eventField("freeChildAge", "pay.field.freeChildAge", { type: "number", min: 1, max: 17, placeholder: "7" })}
            <div className="sm:col-span-4">{eventField("priceNote", "pay.field.priceNote", { maxLength: 4000, placeholder: t("pay.field.priceNoteHint") })}</div>
            <div className="sm:col-span-2">{eventField("interacEmail", "pay.field.interacEmail", { type: "email", required: true })}</div>
            {eventField("interacQuestion", "pay.field.interacQuestion", { maxLength: 200 })}
            {eventField("interacAnswer", "pay.field.interacAnswer", { maxLength: 200 })}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={BTN_PRIMARY}>
              {t("admin.save")}
            </button>
            <button type="button" onClick={() => setEventEditor(null)} className={BTN_SECONDARY}>
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      )}

      {loaded && events.length === 0 && !eventEditor && <p className="text-sm text-slate-500">{t("pay.noEvents")}</p>}

      {/* ------------------------------------------------ choix de l'événement */}
      {events.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {events.map((e) => (
            <button
              key={e.id}
              onClick={() => {
                setSelectedId(e.id);
                setRegEditor(null);
                setPayment(null);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                e.id === selectedId ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {e.title}
            </button>
          ))}
        </div>
      )}

      {event && (
        <>
          {/* --------------------------------------------------- fiche */}
          <div className="p-4 rounded-xl border border-slate-200 bg-white flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
                {event.title}
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{event.code}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${EVENT_STATUS_STYLES[event.status]}`}>
                  {t(`pay.eventStatus.${event.status}` as TranslationKey)}
                </span>
              </p>
              <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5" />
                  {formatEventDate(event.startsOn, event.startTime, lang)}
                </span>
                {event.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {event.location}
                  </span>
                )}
                {event.registrationDeadline && (
                  <span>
                    {t("pay.field.deadline")} : {formatDay(event.registrationDeadline)}
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-700">
                {t("pay.field.priceMember")} : <strong>{money(event.priceMemberAdult)}</strong> · {t("pay.field.priceGuest")} :{" "}
                <strong>{money(event.priceGuestAdult)}</strong> · {t("pay.field.priceChild")} : <strong>{money(event.priceChild)}</strong>
                {event.freeChildAge !== null && (
                  <> · {t("pay.freeUnder").replace("{age}", String(event.freeChildAge))}</>
                )}
                {event.capacity !== null && (
                  <>
                    {" "}
                    · {t("pay.spotsLeft").replace("{n}", String(event.spotsLeft)).replace("{total}", String(event.capacity))}
                  </>
                )}
              </p>
              <p className="text-xs text-slate-500">
                Interac : {event.interacEmail}
                {event.status === "ouvert" && (
                  <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" />
                    {t("pay.publicPage")}
                  </a>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setError("");
                  setEventEditor(editorFromEvent(event));
                }}
                title={t("admin.edit")}
                aria-label={t("admin.edit")}
                className={`${ICON_BTN} hover:text-emerald-700 hover:bg-emerald-50`}
              >
                <Pencil className="w-4 h-4" />
                <span>{t("admin.edit")}</span>
              </button>
              <button
                onClick={() => window.confirm(t("pay.deleteEventConfirm")) && run("payments-event-delete", { id: event.id })}
                title={t("admin.delete")}
                aria-label={t("admin.delete")}
                className={`${ICON_BTN} hover:text-rose-700 hover:bg-rose-50`}
              >
                <Trash2 className="w-4 h-4" />
                <span>{t("admin.delete")}</span>
              </button>
            </div>
          </div>

          {/* --------------------------------------------------- bilan */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: t("pay.stat.registrations"),
                value: String(stats.registrations),
                sub: peopleLabel(stats.adults, stats.children, lang, stats.freeChildren) || "—",
              },
              { label: t("pay.stat.expected"), value: money(stats.expected), sub: `${stats.paid} ${t("pay.stat.paidCount")}` },
              { label: t("pay.stat.collected"), value: money(stats.collected), sub: t("pay.stat.collectedHint"), accent: "text-emerald-700" },
              {
                label: t("pay.stat.outstanding"),
                value: money(stats.outstanding),
                sub: `${stats.pending} ${t("pay.stat.pendingCount")}`,
                accent: stats.outstanding > 0 ? "text-amber-700" : undefined,
              },
            ].map((tile) => (
              <div key={tile.label} className="p-3 rounded-xl bg-white border border-slate-200">
                <p className="text-[11px] uppercase tracking-wide font-bold text-slate-500">{tile.label}</p>
                <p className={`text-xl font-extrabold ${tile.accent || "text-slate-900"}`}>{tile.value}</p>
                <p className="text-xs text-slate-500">{tile.sub}</p>
              </div>
            ))}
          </div>

          {/* --------------------------------------------------- outils */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("pay.search")}
                aria-label={t("pay.search")}
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white w-64"
              />
            </div>
            {(["all", ...REGISTRATION_STATUSES] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  statusFilter === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {s === "all" ? t("pay.filterAll") : t(`pay.status.${s}` as TranslationKey)}
                {s !== "all" && <> ({eventRegs.filter((r) => r.status === s).length})</>}
              </button>
            ))}
            <div className="ml-auto flex gap-2">
              <button onClick={startNewRegistration} className={BTN_SECONDARY}>
                <UserPlus className="w-4 h-4" />
                {t("pay.addRegistration")}
              </button>
              <button onClick={exportCsv} disabled={eventRegs.length === 0} className={`${BTN_SECONDARY} disabled:opacity-50`}>
                <Download className="w-4 h-4" />
                {t("pay.export")}
              </button>
            </div>
          </div>

          {/* ------------------------------------- formulaire d'inscription */}
          {regEditor && (
            <form ref={regEditorRef} onSubmit={saveRegistration} className="p-4 rounded-xl border border-sky-200 bg-sky-50/40 space-y-3 scroll-mt-4">
              <p className="text-sm font-bold text-slate-900">{regEditor.id ? t("pay.editRegistration") : t("pay.addRegistration")}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className={LABEL}>{t("pay.reg.fullName")}</label>
                  <input required maxLength={120} value={regEditor.fullName} onChange={(e) => updateRegEditor({ fullName: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>{t("pay.reg.email")}</label>
                  <input type="email" maxLength={254} value={regEditor.email} onChange={(e) => updateRegEditor({ email: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>{t("pay.reg.phone")}</label>
                  <input type="tel" maxLength={25} value={regEditor.phone} onChange={(e) => updateRegEditor({ phone: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className={LABEL}>{t("pay.reg.memberId")}</label>
                  <input
                    maxLength={40}
                    placeholder="ACAFIS-0042"
                    value={regEditor.memberId}
                    onChange={(e) => updateRegEditor({ memberId: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <div className={`grid gap-2 ${event?.freeChildAge ? "grid-cols-3" : "grid-cols-2"}`}>
                  <div>
                    <label className={LABEL}>{t("pay.reg.adults")}</label>
                    <input type="number" min={0} max={20} required value={regEditor.adults} onChange={(e) => updateRegEditor({ adults: e.target.value })} className={INPUT} />
                  </div>
                  <div>
                    <label className={LABEL}>{t("pay.reg.children")}</label>
                    <input type="number" min={0} max={20} required value={regEditor.children} onChange={(e) => updateRegEditor({ children: e.target.value })} className={INPUT} />
                  </div>
                  {(event?.freeChildAge || Number(regEditor.freeChildren) > 0) && (
                    <div>
                      <label className={LABEL}>{t("pay.reg.freeChildren")}</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={regEditor.freeChildren}
                        onChange={(e) => updateRegEditor({ freeChildren: e.target.value })}
                        className={INPUT}
                      />
                    </div>
                  )}
                </div>
                <div>
                  <label className={LABEL}>{t("pay.reg.amountDue")}</label>
                  <input
                    required
                    inputMode="decimal"
                    value={regEditor.amountDue}
                    onChange={(e) => setRegEditor({ ...regEditor, amountDue: e.target.value, amountTouched: true })}
                    className={INPUT}
                  />
                  {regEditor.amountTouched && (
                    <button
                      type="button"
                      onClick={() => {
                        const amount = suggestedAmount(regEditor);
                        setRegEditor({ ...regEditor, amountTouched: false, amountDue: amount === null ? regEditor.amountDue : String(amount) });
                      }}
                      className="mt-1 text-xs text-sky-800 hover:underline cursor-pointer"
                    >
                      {t("pay.reg.recompute")}
                    </button>
                  )}
                </div>
                <div className="sm:col-span-3">
                  <label className={LABEL}>{t("pay.reg.notes")}</label>
                  <input maxLength={4000} value={regEditor.adminNotes} onChange={(e) => setRegEditor({ ...regEditor, adminNotes: e.target.value })} className={INPUT} />
                </div>
              </div>
              {!regEditor.id && <p className="text-xs text-slate-500">{t("pay.reg.addHint")}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                  {t("admin.save")}
                </button>
                <button type="button" onClick={() => setRegEditor(null)} className={BTN_SECONDARY}>
                  {t("admin.cancel")}
                </button>
              </div>
            </form>
          )}

          {loaded && eventRegs.length === 0 && <p className="text-sm text-slate-500">{t("pay.noRegistrations")}</p>}
          {eventRegs.length > 0 && visible.length === 0 && <p className="text-sm text-slate-500">{t("pay.noMatch")}</p>}

          {/* --------------------------------------------------- liste */}
          <ul className="space-y-3">
            {visible.map((r) => {
              const balance = balanceDue(r.amountDue, r.amountPaid);
              const closed = r.status === "annule" || r.status === "rembourse";
              const payingThis = payment?.id === r.id;
              return (
                <li key={r.id} className={`p-4 rounded-xl border space-y-3 ${closed ? "bg-slate-50 border-slate-200" : "bg-white border-slate-200"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                        {r.fullName}
                        <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">{r.reference}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${REG_STATUS_STYLES[r.status]}`}>
                          {t(`pay.status.${r.status}` as TranslationKey)}
                        </span>
                        {r.memberId ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            {t("pay.member")} {r.memberId}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">{t("pay.guest")}</span>
                        )}
                        {r.memberId && unpaidMembers.includes(r.memberId) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {t("pay.duesUnpaid")}
                          </span>
                        )}
                        {r.source === "bureau" && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">{t("pay.addedByBureau")}</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>{peopleLabel(r.adults, r.children, lang, r.freeChildren)}</span>
                        {r.email && (
                          <a href={`mailto:${r.email}`} className="flex items-center gap-1 hover:underline">
                            <Mail className="w-3.5 h-3.5" />
                            {r.email}
                          </a>
                        )}
                        {r.phone && (
                          <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1 hover:underline">
                            <Phone className="w-3.5 h-3.5" />
                            {r.phone}
                          </a>
                        )}
                        <span className="text-slate-400">
                          {t("pay.registeredOn")} {formatDay(r.createdAt.slice(0, 10))}
                        </span>
                      </p>
                      <p className="text-xs text-slate-700">
                        {t("pay.reg.amountDue")} : <strong>{money(r.amountDue)}</strong>
                        {r.amountPaid > 0 && (
                          <>
                            {" "}
                            · {t("pay.received")} : <strong className="text-emerald-700">{money(r.amountPaid)}</strong>
                            {r.paidOn && <> ({formatDay(r.paidOn)}{r.paymentMethod && <>, {t(`pay.method.${r.paymentMethod}` as TranslationKey)}</>})</>}
                          </>
                        )}
                        {!closed && balance > 0 && r.amountPaid > 0 && (
                          <>
                            {" "}
                            · {t("pay.balance")} : <strong className="text-amber-700">{money(balance)}</strong>
                          </>
                        )}
                      </p>
                      {(r.receiptNumber || r.paymentNote || r.confirmedByName) && (
                        <p className="text-xs text-slate-500">
                          {r.receiptNumber && (
                            <>
                              {t("pay.receipt")} {r.receiptNumber}
                              {r.receiptSentAt ? <> · {t("pay.receiptSent")} {formatDay(r.receiptSentAt.slice(0, 10))}</> : <> · {t("pay.receiptNotSent")}</>}
                            </>
                          )}
                          {r.paymentNote && <> · {r.paymentNote}</>}
                          {r.confirmedByName && <> · {t("pay.confirmedBy")} {r.confirmedByName}</>}
                        </p>
                      )}
                      {r.reminderSentAt && (
                        <p className="text-xs text-slate-500">
                          {t("pay.reminderSent")} {formatDay(r.reminderSentAt.slice(0, 10))}
                        </p>
                      )}
                      {r.adminNotes && <p className="text-xs text-slate-700 italic whitespace-pre-line">{r.adminNotes}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {!closed && (r.status === "en_attente" || r.status === "partiel") && (
                        <button onClick={() => startPayment(r)} className={BTN_PRIMARY}>
                          <Wallet className="w-4 h-4" />
                          {t("pay.confirmBtn")}
                        </button>
                      )}
                      {r.receiptNumber && r.amountPaid > 0 && (
                        <button onClick={() => openReceipt(r)} title={t("pay.printReceipt")} aria-label={t("pay.printReceipt")} className={`${ICON_BTN} hover:text-emerald-700 hover:bg-emerald-50`}>
                          <Printer className="w-4 h-4" />
                          <span>{t("pay.btnReceipt")}</span>
                        </button>
                      )}
                      {r.receiptNumber && r.amountPaid > 0 && r.email && (
                        <button
                          onClick={() => run("payments-resend-receipt", { id: r.id }, t("pay.receiptResentNotice"))}
                          title={t("pay.resendReceipt")}
                          aria-label={t("pay.resendReceipt")}
                          className={`${ICON_BTN} hover:text-emerald-700 hover:bg-emerald-50`}
                        >
                          <Send className="w-4 h-4" />
                          <span>{t("pay.btnResend")}</span>
                        </button>
                      )}
                      {(r.status === "en_attente" || r.status === "partiel") && r.email && (
                        <button
                          onClick={() => window.confirm(t("pay.remindConfirm")) && run("payments-remind", { id: r.id }, t("pay.remindedNotice"))}
                          title={t("pay.remind")}
                          aria-label={t("pay.remind")}
                          className={`${ICON_BTN} hover:text-amber-700 hover:bg-amber-50`}
                        >
                          <BellRing className="w-4 h-4" />
                          <span>{t("pay.btnRemind")}</span>
                        </button>
                      )}
                      {r.status === "paye" && (
                        <button onClick={() => startPayment(r)} title={t("pay.editPayment")} aria-label={t("pay.editPayment")} className={`${ICON_BTN} hover:text-sky-700 hover:bg-sky-50`}>
                          <Receipt className="w-4 h-4" />
                          <span>{t("pay.editPayment")}</span>
                        </button>
                      )}
                      <button onClick={() => startEditRegistration(r)} title={t("admin.edit")} aria-label={t("admin.edit")} className={`${ICON_BTN} hover:text-emerald-700 hover:bg-emerald-50`}>
                        <Pencil className="w-4 h-4" />
                        <span>{t("admin.edit")}</span>
                      </button>
                      {!closed && r.amountPaid > 0 && (
                        <button
                          onClick={() => window.confirm(t("pay.undoPaymentConfirm")) && run("payments-registration-status", { id: r.id, status: "en_attente" })}
                          title={t("pay.undoPayment")}
                          aria-label={t("pay.undoPayment")}
                          className={`${ICON_BTN} hover:text-amber-700 hover:bg-amber-50`}
                        >
                          <Undo2 className="w-4 h-4" />
                          <span>{t("pay.btnUndo")}</span>
                        </button>
                      )}
                      {!closed && r.amountPaid > 0 && (
                        <button
                          onClick={() => window.confirm(t("pay.refundConfirm")) && run("payments-registration-status", { id: r.id, status: "rembourse" })}
                          title={t("pay.markRefunded")}
                          aria-label={t("pay.markRefunded")}
                          className={`${ICON_BTN} hover:text-violet-700 hover:bg-violet-50`}
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>{t("pay.btnRefunded")}</span>
                        </button>
                      )}
                      {!closed && (
                        <button
                          onClick={() => window.confirm(t("pay.cancelConfirm")) && run("payments-registration-status", { id: r.id, status: "annule" })}
                          title={t("pay.cancelRegistration")}
                          aria-label={t("pay.cancelRegistration")}
                          className={`${ICON_BTN} hover:text-rose-700 hover:bg-rose-50`}
                        >
                          <Ban className="w-4 h-4" />
                          <span>{t("pay.btnCancel")}</span>
                        </button>
                      )}
                      {closed && (
                        <button
                          onClick={() => run("payments-registration-status", { id: r.id, status: "en_attente" })}
                          title={t("pay.reopen")}
                          aria-label={t("pay.reopen")}
                          className={`${ICON_BTN} hover:text-emerald-700 hover:bg-emerald-50`}
                        >
                          <Undo2 className="w-4 h-4" />
                          <span>{t("pay.reopen")}</span>
                        </button>
                      )}
                      {!r.receiptNumber && (
                        <button
                          onClick={() => window.confirm(t("pay.deleteRegistrationConfirm")) && run("payments-registration-delete", { id: r.id })}
                          title={t("admin.delete")}
                          aria-label={t("admin.delete")}
                          className={`${ICON_BTN} hover:text-rose-700 hover:bg-rose-50`}
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{t("admin.delete")}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* ------------------------------ confirmation du paiement */}
                  {payingThis && payment && (
                    <form onSubmit={confirmPayment} className="grid gap-2 sm:grid-cols-[130px_150px_150px_1fr] items-end p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                      <div>
                        <label className={LABEL}>{t("pay.amountReceived")}</label>
                        <input
                          required
                          inputMode="decimal"
                          value={payment.amountPaid}
                          onChange={(e) => setPayment({ ...payment, amountPaid: e.target.value })}
                          className={INPUT}
                        />
                      </div>
                      <div>
                        <label className={LABEL}>{t("pay.paidOn")}</label>
                        <input type="date" required max={today} value={payment.paidOn} onChange={(e) => setPayment({ ...payment, paidOn: e.target.value })} className={INPUT} />
                      </div>
                      <div>
                        <label className={LABEL}>{t("pay.methodLabel")}</label>
                        <select value={payment.paymentMethod} onChange={(e) => setPayment({ ...payment, paymentMethod: e.target.value as PaymentMethod })} className={INPUT}>
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {t(`pay.method.${m}` as TranslationKey)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL}>{t("pay.paymentNote")}</label>
                        <input
                          maxLength={200}
                          placeholder={t("pay.paymentNoteHint")}
                          value={payment.paymentNote}
                          onChange={(e) => setPayment({ ...payment, paymentNote: e.target.value })}
                          className={INPUT}
                        />
                      </div>
                      <p className="sm:col-span-4 text-xs text-slate-600">{t("pay.amountReceivedHint").replace("{due}", money(r.amountDue))}</p>
                      <label className="sm:col-span-4 flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={payment.sendReceipt}
                          disabled={!r.email}
                          onChange={(e) => setPayment({ ...payment, sendReceipt: e.target.checked })}
                        />
                        {r.email ? t("pay.sendReceipt").replace("{email}", r.email) : t("pay.noEmailReceipt")}
                      </label>
                      <div className="sm:col-span-4 flex gap-2">
                        <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                          <CheckCircle2 className="w-4 h-4" />
                          {t("pay.confirmSubmit")}
                        </button>
                        <button type="button" onClick={() => setPayment(null)} className={BTN_SECONDARY}>
                          {t("admin.cancel")}
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
};
