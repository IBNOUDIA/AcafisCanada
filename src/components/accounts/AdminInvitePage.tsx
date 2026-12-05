import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, Lock, ArrowRight } from "lucide-react";
import { useTranslation } from "../../i18n/translations";
import { useLanguage } from "../../i18n/LanguageContext";
import { ADMIN_SESSION_KEY } from "../../lib/adminSession";

const INPUT =
  "w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-hidden focus:border-slate-600 focus:ring-1 focus:ring-slate-600";

// /admin/invitation?jeton=… : lien reçu par courriel (valable 7 jours) pour
// choisir son mot de passe de l'espace admin. Ouvre ensuite le tableau de bord.
export const AdminInvitePage: React.FC = () => {
  const { t } = useTranslation();
  const { localizePath } = useLanguage();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("jeton") || "";
  const [invite, setInvite] = useState<{ name: string; email: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = `${t("invite.title")} — ACAFIS Canada`;
    fetch("/api/admin/invite-info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setInvite(data);
        else setError(data.error || t("invite.invalid"));
      })
      .catch(() => setError(t("admin.errorGeneric")))
      .finally(() => setChecking(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 10) return setError(t("invite.tooShort"));
    if (password !== confirm) return setError(t("invite.mismatch"));
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/invite-accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || t("admin.errorGeneric"));
        return;
      }
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(data));
      navigate(localizePath("/admin"), { replace: true });
    } catch {
      setError(t("admin.errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 sm:py-24 bg-gradient-to-b from-slate-100 via-white to-slate-100 min-h-[70vh] flex items-center">
      <div className="max-w-md mx-auto px-4 sm:px-6 w-full">
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-800 text-white flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 font-display">{t("invite.title")}</h1>
            {invite && (
              <p className="text-sm text-slate-600">
                {t("invite.hello").replace("{name}", invite.name)} <strong>{invite.email}</strong>
              </p>
            )}
          </div>

          {checking && <p className="text-sm text-center text-slate-500">{t("invite.checking")}</p>}

          {!checking && !invite && (
            <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</p>
          )}

          {invite && (
            <form onSubmit={submit} className="space-y-4">
              {[
                { value: password, set: setPassword, label: t("invite.password"), auto: "new-password" },
                { value: confirm, set: setConfirm, label: t("invite.confirm"), auto: "new-password" },
              ].map((field) => (
                <div key={field.label}>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">{field.label}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      minLength={10}
                      autoComplete={field.auto}
                      value={field.value}
                      onChange={(e) => field.set(e.target.value)}
                      className={INPUT}
                    />
                  </div>
                </div>
              ))}
              <p className="text-xs text-slate-500">{t("invite.rules")}</p>
              {error && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{submitting ? t("admin.loggingIn") : t("invite.submit")}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
