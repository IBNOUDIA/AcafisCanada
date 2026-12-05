import React, { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Clock, Copy, MapPin, PartyPopper, Users } from "lucide-react";
import { useTranslation } from "../../i18n/translations";
import { PublicPaidEvent, computeAmountDue, formatEventDate, formatMoney } from "../../lib/eventPayments";

const INPUT = "w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900";
const LABEL = "block text-xs font-semibold text-slate-700 mb-1";

interface Confirmation {
  reference: string;
  amountDue: number;
  fullName: string;
  email: string;
}

const CopyButton: React.FC<{ value: string }> = ({ value }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 cursor-pointer"
    >
      <Copy className="w-3.5 h-3.5" />
      {copied ? t("common.copied") : t("events.copy")}
    </button>
  );
};

const RegistrationForm: React.FC<{ event: PublicPaidEvent }> = ({ event }) => {
  const { t, lang } = useTranslation();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [isMember, setIsMember] = useState(false);
  const [memberId, setMemberId] = useState("");
  const [adults, setAdults] = useState("1");
  const [children, setChildren] = useState("0");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const adultCount = Math.max(0, Number(adults) || 0);
  const childCount = Math.max(0, Number(children) || 0);
  const total = computeAmountDue(event, isMember, adultCount, childCount);
  const money = (amount: number) => formatMoney(amount, lang);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (adultCount + childCount < 1) {
      setError(t("events.errorPeople"));
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/members/workshops/paid-event-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.id,
          fullName,
          email,
          phone,
          isMember,
          memberId: isMember ? memberId : "",
          adults: adultCount,
          children: childCount,
          website,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Messages du serveur en français ; en anglais, on traduit les cas connus.
        const known: Record<string, string> = {
          full: t("events.errorFull"),
          duplicate: t("events.errorDuplicate"),
          closed: t("events.errorClosed"),
          member_not_found: t("events.errorMember"),
        };
        setError((data.code && known[data.code]) || (lang === "fr" && data.error) || t("events.errorGeneric"));
        return;
      }
      setConfirmation({ reference: data.reference, amountDue: data.amountDue, fullName, email });
    } catch {
      setError(t("events.errorGeneric"));
    } finally {
      setSending(false);
    }
  };

  if (confirmation) {
    const memo = `${confirmation.reference} — ${confirmation.fullName}`;
    return (
      <div role="status" className="space-y-4 p-5 rounded-2xl bg-emerald-50 border border-emerald-200">
        <p className="flex items-center gap-2 text-base font-bold text-emerald-900">
          <CheckCircle2 className="w-5 h-5" />
          {t("events.successTitle")}
        </p>
        <p className="text-sm text-slate-700">{t("events.successText").replace("{email}", confirmation.email)}</p>
        {confirmation.amountDue > 0 ? (
          <div className="space-y-2 p-4 rounded-xl bg-white border border-emerald-200 text-sm">
            <p className="font-bold text-slate-900">{t("events.payTitle")}</p>
            <p className="flex flex-wrap items-center gap-2">
              {t("events.payTo")} <strong className="font-mono text-emerald-800">{event.interacEmail}</strong>
              <CopyButton value={event.interacEmail} />
            </p>
            <p>
              {t("events.payAmount")} <strong>{money(confirmation.amountDue)}</strong>
            </p>
            {event.interacQuestion && event.interacAnswer && (
              <p>
                {t("events.payQuestion")} <strong>{event.interacQuestion}</strong> — {t("events.payAnswer")} <strong>{event.interacAnswer}</strong>
              </p>
            )}
            <p className="flex flex-wrap items-center gap-2">
              {t("events.payMemo")} <strong className="font-mono">{memo}</strong>
              <CopyButton value={memo} />
            </p>
            {event.registrationDeadline && (
              <p className="text-slate-600">
                {t("events.payBefore")} {formatEventDate(event.registrationDeadline, null, lang)}
              </p>
            )}
            <p className="text-xs text-slate-500 pt-1">{t("events.payAfter")}</p>
          </div>
        ) : (
          <p className="text-sm font-semibold text-emerald-900">{t("events.freeConfirmed")}</p>
        )}
        <p className="text-xs text-slate-600">
          {t("events.yourReference")} <strong className="font-mono">{confirmation.reference}</strong>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Piège à robots : invisible pour les personnes */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor={`name-${event.id}`}>
            {t("events.fullName")}
          </label>
          <input id={`name-${event.id}`} required minLength={2} maxLength={120} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL} htmlFor={`email-${event.id}`}>
            {t("events.email")}
          </label>
          <input id={`email-${event.id}`} required type="email" maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL} htmlFor={`phone-${event.id}`}>
            {t("events.phone")}
          </label>
          <input id={`phone-${event.id}`} type="tel" maxLength={25} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={INPUT} />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className={LABEL}>{t("events.memberQuestion")}</legend>
        <div className="flex flex-wrap gap-2">
          {[
            { value: true, label: t("events.memberYes") },
            { value: false, label: t("events.memberNo") },
          ].map((option) => (
            <label
              key={String(option.value)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${
                isMember === option.value ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900" : "border-slate-300 bg-white text-slate-700"
              }`}
            >
              <input type="radio" name={`member-${event.id}`} checked={isMember === option.value} onChange={() => setIsMember(option.value)} />
              {option.label}
            </label>
          ))}
        </div>
        {isMember && (
          <div>
            <label className={LABEL} htmlFor={`member-id-${event.id}`}>
              {t("events.memberId")}
            </label>
            <input
              id={`member-id-${event.id}`}
              maxLength={40}
              placeholder="ACAFIS-0042"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className={INPUT}
            />
            <p className="text-xs text-slate-500 mt-1">{t("events.memberIdHint")}</p>
          </div>
        )}
      </fieldset>

      <div className="grid gap-3 grid-cols-2">
        <div>
          <label className={LABEL} htmlFor={`adults-${event.id}`}>
            {t("events.adults")} ({money(isMember ? event.priceMemberAdult : event.priceGuestAdult)})
          </label>
          <input id={`adults-${event.id}`} required type="number" min={0} max={20} value={adults} onChange={(e) => setAdults(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL} htmlFor={`children-${event.id}`}>
            {t("events.children")} ({money(event.priceChild)})
          </label>
          <input id={`children-${event.id}`} required type="number" min={0} max={20} value={children} onChange={(e) => setChildren(e.target.value)} className={INPUT} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-900 text-white">
        <span className="text-sm font-semibold">{t("events.total")}</span>
        <span className="text-xl font-extrabold tabular-nums">{money(total)}</span>
      </div>
      <p className="text-xs text-slate-500">{t("events.privacy")}</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="w-full px-4 py-3 rounded-xl text-sm font-bold bg-sun hover:bg-amber-300 disabled:opacity-60 text-forest cursor-pointer"
      >
        {sending ? t("events.sending") : t("events.submit")}
      </button>
    </form>
  );
};

// Page publique /evenements : événements payants ouverts (Réveillon...), avec
// le formulaire d'inscription et les instructions de paiement Interac.
export const EventsPage: React.FC = () => {
  const { t, lang } = useTranslation();
  const [events, setEvents] = useState<PublicPaidEvent[] | null>(null);

  useEffect(() => {
    fetch("/api/members/workshops/paid-events")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setEvents(data.events || []))
      .catch(() => setEvents([]));
  }, []);

  useEffect(() => {
    document.title = t("page.title.evenements");
  }, [t]);

  const money = (amount: number) => formatMoney(amount, lang);

  return (
    <section className="py-12 sm:py-16 min-h-[60vh]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{t("events.eyebrow")}</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-display text-balance">{t("events.title")}</h1>
          <p className="text-sm text-slate-600">{t("events.subtitle")}</p>
        </div>

        {events === null && <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />}
        {events !== null && events.length === 0 && (
          <p className="p-5 rounded-2xl bg-white border border-slate-200 text-sm text-slate-600">{t("events.none")}</p>
        )}

        {events?.map((event) => {
          const full = event.spotsLeft !== null && event.spotsLeft <= 0;
          return (
            <article key={event.id} className="grid gap-6 lg:grid-cols-[1fr_420px] p-5 sm:p-6 rounded-3xl bg-white border border-slate-200 shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-800 text-sun flex items-center justify-center shrink-0">
                    <PartyPopper className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display">{event.title}</h2>
                </div>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="first-letter:uppercase">{formatEventDate(event.startsOn, event.startTime, lang)}</span>
                  </li>
                  {event.location && (
                    <li className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                      {event.location}
                    </li>
                  )}
                  {event.registrationDeadline && (
                    <li className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
                      {t("events.deadline")} {formatEventDate(event.registrationDeadline, null, lang)}
                    </li>
                  )}
                  {event.spotsLeft !== null && (
                    <li className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                      {full ? t("events.full") : t("events.spotsLeft").replace("{n}", String(event.spotsLeft))}
                    </li>
                  )}
                </ul>
                {event.description && <p className="text-sm text-slate-700 whitespace-pre-line">{event.description}</p>}
                <div className="rounded-2xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-sm">
                    <tbody>
                      <tr className="border-b border-slate-100">
                        <td className="px-4 py-2.5 text-slate-600">{t("events.priceMember")}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{money(event.priceMemberAdult)}</td>
                      </tr>
                      <tr className="border-b border-slate-100">
                        <td className="px-4 py-2.5 text-slate-600">{t("events.priceGuest")}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{money(event.priceGuestAdult)}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 text-slate-600">{t("events.priceChild")}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{event.priceChild === 0 ? t("events.free") : money(event.priceChild)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {event.priceNote && <p className="text-xs text-slate-600 whitespace-pre-line">{event.priceNote}</p>}
                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-100 text-sm text-slate-700 space-y-1">
                  <p className="font-bold text-slate-900">{t("events.howTitle")}</p>
                  <ol className="list-decimal list-inside space-y-0.5">
                    <li>{t("events.how1")}</li>
                    <li>{t("events.how2").replace("{email}", event.interacEmail)}</li>
                    <li>{t("events.how3")}</li>
                  </ol>
                </div>
              </div>
              <div>
                {full ? (
                  <p className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">{t("events.fullText")}</p>
                ) : (
                  <RegistrationForm event={event} />
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
