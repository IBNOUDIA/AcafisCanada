import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslation } from "../../i18n/translations";

interface Entry {
  id: number;
  createdAt: string;
  adminEmail: string | null;
  adminName: string | null;
  action: string;
  target: string | null;
  details: string | null;
}

// Libellé de chaque action du journal (nom technique sinon).
const ACTION_LABELS: Record<string, { fr: string; en: string }> = {
  login: { fr: "Connexion", en: "Signed in" },
  "invite-accept": { fr: "Invitation acceptée (première connexion)", en: "Invitation accepted (first sign-in)" },
  "change-password": { fr: "Mot de passe changé", en: "Password changed" },
  "members-set-payment-status": { fr: "Cotisation modifiée", en: "Membership fee updated" },
  "members-update": { fr: "Membre modifié", en: "Member edited" },
  "members-delete": { fr: "Membre supprimé", en: "Member deleted" },
  "members-send-welcome": { fr: "Courriel de bienvenue envoyé", en: "Welcome email sent" },
  "documents-add": { fr: "Document ajouté", en: "Document added" },
  "documents-remove": { fr: "Document retiré", en: "Document removed" },
  "workshops-add": { fr: "Activité créée", en: "Activity created" },
  "workshops-update": { fr: "Activité modifiée", en: "Activity edited" },
  "workshops-remove": { fr: "Activité supprimée", en: "Activity deleted" },
  "workshops-registration-remove": { fr: "Inscrit retiré d'une activité", en: "Participant removed" },
  "workshops-guest-remove": { fr: "Invité retiré d'une activité", en: "Guest removed" },
  "workshops-registration-update": { fr: "Inscription à une activité modifiée", en: "Registration updated" },
  "surveys-save": { fr: "Sondage enregistré", en: "Survey saved" },
  "surveys-set-status": { fr: "Statut d'un sondage changé", en: "Survey status changed" },
  "surveys-delete": { fr: "Sondage supprimé", en: "Survey deleted" },
  "surveys-announce": { fr: "Sondage annoncé par courriel", en: "Survey announced by email" },
  "messages-send": { fr: "Message envoyé", en: "Message sent" },
  "planning-event-save": { fr: "Événement du calendrier enregistré", en: "Calendar event saved" },
  "planning-event-delete": { fr: "Événement du calendrier supprimé", en: "Calendar event deleted" },
  "planning-task-save": { fr: "Tâche enregistrée", en: "Task saved" },
  "planning-task-delete": { fr: "Tâche supprimée", en: "Task deleted" },
  "partners-save": { fr: "Partenaire enregistré", en: "Partner saved" },
  "partners-delete": { fr: "Partenaire supprimé", en: "Partner deleted" },
  "partners-interaction-add": { fr: "Échange avec un partenaire noté", en: "Partner interaction logged" },
  "partners-interaction-delete": { fr: "Échange avec un partenaire retiré", en: "Partner interaction removed" },
  "payments-event-save": { fr: "Événement payant enregistré", en: "Paid event saved" },
  "payments-event-delete": { fr: "Événement payant supprimé", en: "Paid event deleted" },
  "payments-registration-add": { fr: "Inscription payante ajoutée", en: "Paid registration added" },
  "payments-registration-update": { fr: "Inscription payante modifiée", en: "Paid registration edited" },
  "payments-registration-status": { fr: "Inscription annulée ou remboursée", en: "Registration cancelled or refunded" },
  "payments-registration-delete": { fr: "Inscription payante supprimée", en: "Paid registration deleted" },
  "payments-confirm": { fr: "Paiement confirmé", en: "Payment confirmed" },
  "payments-resend-receipt": { fr: "Reçu renvoyé", en: "Receipt resent" },
  "payments-remind": { fr: "Rappel de paiement envoyé", en: "Payment reminder sent" },
  "accounts-save": { fr: "Compte du Bureau créé ou modifié", en: "Bureau account created or edited" },
  "accounts-set-active": { fr: "Compte suspendu ou réactivé", en: "Account suspended or reactivated" },
  "accounts-invite": { fr: "Invitation envoyée", en: "Invitation sent" },
};

const INPUT =
  "w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-hidden focus:border-slate-600 focus:ring-1 focus:ring-slate-600";
const LABEL = "block text-xs font-bold text-slate-700 mb-1";

// Onglet « Journal » : qui a fait quoi dans l'espace admin, et quand.
// Filtres par personne, par action et par période (500 entrées au plus).
export const AdminJournal: React.FC<{ token: string }> = ({ token }) => {
  const { t, lang } = useTranslation();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [people, setPeople] = useState<{ email: string; name: string }[]>([]);
  const [email, setEmail] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/admin/journal-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email: email || null, action: action || null, from: from || null, to: to || null }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || t("admin.errorGeneric"));
      const list: Entry[] = data.entries || [];
      setEntries(list);
      // Personnes connues : on garde celles déjà vues, pour que le filtre ne se vide pas.
      setPeople((prev) => {
        const map = new Map<string, string>(prev.map((p) => [p.email, p.name]));
        for (const e of list) if (e.adminEmail) map.set(e.adminEmail, e.adminName || e.adminEmail);
        return [...map.entries()].map(([mail, name]) => ({ email: mail, name })).sort((a, b) => a.name.localeCompare(b.name));
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, email, action, from, to]);

  const label = (a: string) => ACTION_LABELS[a]?.[lang === "en" ? "en" : "fr"] ?? a;
  const actionOptions = useMemo(() => Object.keys(ACTION_LABELS).sort((a, b) => label(a).localeCompare(label(b))), [lang]);
  const when = (iso: string) =>
    new Date(iso).toLocaleString(lang === "en" ? "en-CA" : "fr-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Toronto" });

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <h2 className="text-lg font-extrabold text-slate-900 font-display">{t("journal.title")}</h2>
          <p className="text-sm text-slate-600">{t("journal.intro")}</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          {t("journal.refresh")}
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={LABEL}>{t("journal.person")}</label>
          <select value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT}>
            <option value="">{t("journal.everyone")}</option>
            {people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL}>{t("journal.action")}</label>
          <select value={action} onChange={(e) => setAction(e.target.value)} className={INPUT}>
            <option value="">{t("journal.allActions")}</option>
            {actionOptions.map((a) => (
              <option key={a} value={a}>
                {label(a)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL}>{t("journal.from")}</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className={LABEL}>{t("journal.to")}</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={INPUT} />
        </div>
      </div>

      {error && <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</p>}

      {entries.length === 0 && !loading ? (
        <p className="text-sm text-slate-500">{t("journal.empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="py-2 pr-4">{t("journal.when")}</th>
                <th className="py-2 pr-4">{t("journal.person")}</th>
                <th className="py-2 pr-4">{t("journal.action")}</th>
                <th className="py-2">{t("journal.target")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-4 whitespace-nowrap text-slate-600">{when(e.createdAt)}</td>
                  <td className="py-2 pr-4 font-semibold text-slate-900">{e.adminName || e.adminEmail || "—"}</td>
                  <td className="py-2 pr-4 text-slate-800">{label(e.action)}</td>
                  <td className="py-2 text-slate-600">
                    {e.target || "—"}
                    {e.details && <span className="block text-xs text-slate-500">{e.details}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries.length >= 500 && <p className="text-xs text-slate-500 mt-2">{t("journal.limit")}</p>}
        </div>
      )}
    </div>
  );
};
