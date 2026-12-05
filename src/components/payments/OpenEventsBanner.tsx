import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, PartyPopper } from "lucide-react";
import { useTranslation } from "../../i18n/translations";
import { useLanguage } from "../../i18n/LanguageContext";
import { PublicPaidEvent, formatEventDate } from "../../lib/eventPayments";

// Bandeau d'accueil vers /evenements quand un événement payant est ouvert
// (Réveillon...). Ne s'affiche pas sinon.
export const OpenEventsBanner: React.FC = () => {
  const { t, lang } = useTranslation();
  const { localizePath } = useLanguage();
  const [events, setEvents] = useState<PublicPaidEvent[]>([]);

  useEffect(() => {
    fetch("/api/members/workshops/paid-events")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setEvents(data.events || []))
      .catch(() => setEvents([]));
  }, []);

  if (events.length === 0) return null;
  const first = events[0];

  return (
    <section aria-label={t("events.bannerLabel")} className="bg-sun text-forest border-y-4 border-emerald-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-800 text-sun flex items-center justify-center shrink-0">
            <PartyPopper className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">{t("events.bannerEyebrow")}</p>
            <p className="text-base sm:text-lg font-extrabold font-display">
              {events.length === 1 ? first.title : t("events.bannerMany").replace("{n}", String(events.length))}
            </p>
            {events.length === 1 && (
              <p className="text-sm text-forest/80 first-letter:uppercase">
                {formatEventDate(first.startsOn, first.startTime, lang)}
                {first.location ? ` · ${first.location}` : ""}
              </p>
            )}
          </div>
        </div>
        <Link
          to={localizePath("/evenements")}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-emerald-800 hover:bg-emerald-900 text-white"
        >
          {t("events.bannerCta")}
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </section>
  );
};
