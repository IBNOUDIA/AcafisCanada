import React, { useEffect, useRef, useState } from "react";
import { UserPlus, Pencil, Send, PauseCircle, PlayCircle, X } from "lucide-react";
import { useTranslation, TranslationKey } from "../../i18n/translations";
import {
  ADMIN_PERMISSIONS,
  ADMIN_PROFILES,
  AdminPermission,
  AdminProfile,
  BUREAU_POSITIONS,
  PROFILE_PERMISSIONS,
} from "../../lib/adminRoles";

interface Account {
  email: string;
  name: string;
  position: string | null;
  profile: AdminProfile;
  permissions: AdminPermission[];
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  invitePending: boolean;
  inviteExpiresAt: string | null;
}

interface Editor {
  isNew: boolean;
  email: string;
  name: string;
  position: string;
  profile: AdminProfile;
  permissions: AdminPermission[];
}

export const PERMISSION_LABEL_KEYS: Record<AdminPermission, TranslationKey> = {
  members: "admin.tabMembers",
  family: "admin.tabFamily",
  workshops: "admin.tabWorkshops",
  payments: "admin.tabPayments",
  planning: "admin.tabPlanning",
  partners: "admin.tabPartners",
  surveys: "admin.tabSurveys",
  messages: "admin.tabMessages",
  documents: "admin.tabDocuments",
  assistant: "admin.tabAssistant",
  accounts: "admin.tabAccounts",
  journal: "admin.tabJournal",
};

const INPUT =
  "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-hidden focus:border-slate-600 focus:ring-1 focus:ring-slate-600";
const LABEL = "block text-xs font-bold text-slate-700 mb-1";

// Onglet « Comptes du Bureau » : qui a accès à l'espace admin, avec quel
// profil et quels onglets. Les droits sont vérifiés par le serveur à chaque
// action (src/server/adminRouter.ts) ; cet écran ne fait que les régler.
export const AdminAccounts: React.FC<{ token: string; currentEmail: string }> = ({ token, currentEmail }) => {
  const { t, lang } = useTranslation();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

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
    post("accounts-list", {})
      .then((data) => setAccounts(data.accounts || []))
      .catch((e) => setError((e as Error).message));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (editor && formRef.current) formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editor?.isNew, editor?.email]);

  const run = async (action: string, body: Record<string, unknown>, success: string) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await post(action, body);
      await load();
      if (data.warning) setError(data.warning);
      else setNotice(success);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const day = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString(lang === "en" ? "en-CA" : "fr-CA", { day: "numeric", month: "short", year: "numeric" })
      : t("acc.never");

  const startNew = () =>
    setEditor({ isNew: true, email: "", name: "", position: "", profile: "secretariat", permissions: [...PROFILE_PERMISSIONS.secretariat] });

  const startEdit = (a: Account) =>
    setEditor({ isNew: false, email: a.email, name: a.name, position: a.position || "", profile: a.profile, permissions: [...a.permissions] });

  const setProfile = (profile: AdminProfile) =>
    editor && setEditor({ ...editor, profile, permissions: profile === "personnalise" ? editor.permissions : [...PROFILE_PERMISSIONS[profile]] });

  // Choisir un poste du Bureau propose son profil (modifiable ensuite).
  const setPosition = (position: string) => {
    if (!editor) return;
    const preset = BUREAU_POSITIONS.find((p) => p.position === position);
    setEditor(
      preset && editor.isNew
        ? { ...editor, position, profile: preset.profile, permissions: [...PROFILE_PERMISSIONS[preset.profile]] }
        : { ...editor, position }
    );
  };

  const togglePermission = (p: AdminPermission) => {
    if (!editor || editor.profile === "gestionnaire") return;
    const has = editor.permissions.includes(p);
    setEditor({ ...editor, permissions: has ? editor.permissions.filter((x) => x !== p) : [...editor.permissions, p] });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const ok = await run(
      "accounts-save",
      { ...editor, position: editor.position || null },
      editor.isNew ? t("acc.invitedNotice").replace("{email}", editor.email) : t("acc.savedNotice")
    );
    if (ok) setEditor(null);
  };

  const setActive = (a: Account, active: boolean) => {
    if (!active && !window.confirm(t("acc.suspendConfirm").replace("{name}", a.name))) return;
    run("accounts-set-active", { email: a.email, active }, active ? t("acc.reactivatedNotice") : t("acc.suspendedNotice"));
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-3xl">
            <h2 className="text-lg font-extrabold text-slate-900 font-display">{t("acc.title")}</h2>
            <p className="text-sm text-slate-600">{t("acc.intro")}</p>
          </div>
          <button
            onClick={startNew}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {t("acc.new")}
          </button>
        </div>
        {error && <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">{error}</p>}
        {notice && (
          <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">{notice}</p>
        )}
      </div>

      {editor && (
        <form ref={formRef} onSubmit={save} className="bg-white rounded-3xl shadow-sm border-2 border-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-slate-900">{editor.isNew ? t("acc.new") : t("acc.edit")}</h3>
            <button type="button" onClick={() => setEditor(null)} aria-label={t("acc.cancel")} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL}>{t("acc.name")}</label>
              <input required minLength={2} maxLength={120} value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })} className={INPUT} />
            </div>
            <div>
              <label className={LABEL}>{t("acc.email")}</label>
              <input
                required
                type="email"
                disabled={!editor.isNew}
                value={editor.email}
                onChange={(e) => setEditor({ ...editor, email: e.target.value })}
                className={`${INPUT} disabled:bg-slate-100 disabled:text-slate-500`}
              />
            </div>
            <div>
              <label className={LABEL}>{t("acc.position")}</label>
              <input list="acafis-bureau-positions" maxLength={120} value={editor.position} onChange={(e) => setPosition(e.target.value)} className={INPUT} />
              <datalist id="acafis-bureau-positions">
                {BUREAU_POSITIONS.map((p) => (
                  <option key={p.position} value={p.position} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={LABEL}>{t("acc.profile")}</label>
              <select value={editor.profile} onChange={(e) => setProfile(e.target.value as AdminProfile)} className={INPUT}>
                {ADMIN_PROFILES.map((p) => (
                  <option key={p} value={p}>
                    {t(`acc.profile.${p}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className={LABEL}>{t("acc.permissions")}</legend>
            <p className="text-xs text-slate-500">
              {editor.profile === "gestionnaire"
                ? t("acc.managerHint")
                : editor.profile === "invite"
                  ? t("acc.guestHint")
                  : t("acc.permissionsHint")}
            </p>
            <div className="flex flex-wrap gap-2">
              {ADMIN_PERMISSIONS.map((p) => {
                const checked = editor.profile === "gestionnaire" || editor.permissions.includes(p);
                return (
                  <label
                    key={p}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
                      checked ? "bg-emerald-50 border-emerald-300 text-emerald-900" : "bg-white border-slate-200 text-slate-600"
                    } ${editor.profile === "gestionnaire" ? "opacity-80" : "cursor-pointer"}`}
                  >
                    <input type="checkbox" checked={checked} disabled={editor.profile === "gestionnaire"} onChange={() => togglePermission(p)} />
                    {t(PERMISSION_LABEL_KEYS[p])}
                  </label>
                );
              })}
            </div>
          </fieldset>
          {editor.isNew && <p className="text-xs text-slate-600">{t("acc.inviteHint")}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              {editor.isNew ? t("acc.createAndInvite") : t("acc.save")}
            </button>
            <button type="button" onClick={() => setEditor(null)} className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer">
              {t("acc.cancel")}
            </button>
          </div>
        </form>
      )}

      <ul className="grid gap-3 md:grid-cols-2">
        {accounts.map((a) => {
          const isMe = a.email === currentEmail.toLowerCase();
          return (
            <li key={a.email} className={`bg-white rounded-2xl border p-4 space-y-2 ${a.isActive ? "border-slate-200" : "border-red-200 bg-red-50/40"}`}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-900 text-sm">{a.name}</span>
                {isMe && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-white">{t("acc.you")}</span>}
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-900">
                  {t(`acc.profile.${a.profile}` as TranslationKey)}
                </span>
                {!a.isActive && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">{t("acc.suspended")}</span>}
                {a.isActive && a.invitePending && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">{t("acc.pending")}</span>
                )}
              </div>
              <p className="text-xs text-slate-600">
                {a.position ? `${a.position} · ` : ""}
                {a.email}
              </p>
              <p className="text-xs text-slate-600">
                {a.profile === "gestionnaire"
                  ? t("acc.allTabs")
                  : a.permissions.map((p) => t(PERMISSION_LABEL_KEYS[p])).join(" · ") || "—"}
              </p>
              <p className="text-[11px] text-slate-500">
                {t("acc.lastLogin")} : {day(a.lastLoginAt)}
                {a.invitePending && a.inviteExpiresAt && <> · {t("acc.inviteUntil").replace("{date}", day(a.inviteExpiresAt))}</>}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => startEdit(a)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t("acc.editBtn")}
                </button>
                {/* Invitation en attente : la renvoyer. Compte déjà actif (mot de passe oublié,
                    jamais connecté) : envoyer un lien pour choisir un mot de passe. */}
                {a.isActive && (a.invitePending || !isMe) && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (!a.invitePending && !window.confirm(t("acc.passwordLinkConfirm").replace("{name}", a.name))) return;
                      run("accounts-invite", { email: a.email }, t("acc.invitedNotice").replace("{email}", a.email));
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 hover:bg-amber-200 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {a.invitePending ? t("acc.resendInvite") : t("acc.passwordLink")}
                  </button>
                )}
                {!isMe &&
                  (a.isActive ? (
                    <button
                      disabled={busy}
                      onClick={() => setActive(a, false)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      {t("acc.suspend")}
                    </button>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => setActive(a, true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      {t("acc.reactivate")}
                    </button>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
