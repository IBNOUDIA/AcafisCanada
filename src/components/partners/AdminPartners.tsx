import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Handshake,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { useTranslation, TranslationKey } from "../../i18n/translations";
import { todayIso } from "../../lib/planning";
import {
  INTERACTION_KINDS,
  PARTNER_CATEGORIES,
  PARTNER_STATUSES,
  InteractionKind,
  Partner,
  PartnerCategory,
  PartnerStatus,
  agreementState,
  isActionOverdue,
} from "../../lib/partners";

const INPUT = "w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white";
const LABEL = "block text-xs font-semibold text-slate-600 mb-1";

const STATUS_STYLES: Record<PartnerStatus, string> = {
  prospect: "bg-sky-100 text-sky-800",
  actif: "bg-emerald-700 text-white",
  en_pause: "bg-amber-100 text-amber-800",
  termine: "bg-slate-200 text-slate-600",
};

// Formulaire : tous les champs texte sont des chaînes (vides = non renseignés).
interface PartnerEditor {
  id?: string;
  name: string;
  category: PartnerCategory;
  status: PartnerStatus;
  website: string;
  description: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  agreement: string;
  agreementEndsOn: string;
  nextAction: string;
  nextActionOn: string;
  owner: string;
}

interface InteractionDraft {
  occurredOn: string;
  kind: InteractionKind;
  summary: string;
}

function blankEditor(): PartnerEditor {
  return {
    name: "",
    category: "communautaire",
    status: "actif",
    website: "",
    description: "",
    contactName: "",
    contactRole: "",
    contactEmail: "",
    contactPhone: "",
    agreement: "",
    agreementEndsOn: "",
    nextAction: "",
    nextActionOn: "",
    owner: "",
  };
}

function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const AdminPartners: React.FC<{ token: string }> = ({ token }) => {
  const { t, lang } = useTranslation();
  const locale = lang === "en" ? "en-CA" : "fr-CA";
  const today = todayIso();

  const [partners, setPartners] = useState<Partner[]>([]);
  const [bureau, setBureau] = useState<string[]>([]);
  const [editor, setEditor] = useState<PartnerEditor | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PartnerStatus | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState<PartnerCategory | "all">("all");
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [draft, setDraft] = useState<InteractionDraft>({ occurredOn: today, kind: "reunion", summary: "" });
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const editorRef = useRef<HTMLFormElement>(null);

  // Le formulaire s'ouvre en haut de l'onglet : on y fait défiler la page et on
  // place le curseur dans le premier champ, sinon le clic sur « Modifier »
  // semble sans effet quand la liste a été défilée.
  const editorKey = editor ? editor.id ?? "new" : null;
  useEffect(() => {
    if (!editorKey || !editorRef.current) return;
    editorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    editorRef.current.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [editorKey]);

  const post = async (action: string, body: Record<string, unknown>) => {
    const response = await fetch(`/api/admin/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, ...body }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || t("admin.errorGeneric"));
    return data;
  };

  const load = () =>
    post("partners-list", {})
      .then((data) => {
        setPartners(data.partners || []);
        setBureau(data.bureau || []);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoaded(true));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const run = async (action: string, body: Record<string, unknown>) => {
    setError("");
    try {
      await post(action, body);
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const formatDay = (iso: string) => parseDay(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partners.filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (categoryFilter === "all" || p.category === categoryFilter) &&
        (!q || [p.name, p.contactName, p.description, p.owner].some((v) => v && v.toLowerCase().includes(q)))
    );
  }, [partners, query, statusFilter, categoryFilter]);

  const activeCount = partners.filter((p) => p.status === "actif").length;
  const renewCount = partners.filter(
    (p) => p.status !== "termine" && ["soon", "expired"].includes(agreementState(p.agreementEndsOn, today))
  ).length;
  const lateCount = partners.filter((p) => p.status !== "termine" && isActionOverdue(p.nextActionOn, today)).length;

  const startNew = () => {
    setError("");
    setEditor(blankEditor());
  };

  const startEdit = (p: Partner) => {
    setError("");
    setEditor({
      id: p.id,
      name: p.name,
      category: p.category,
      status: p.status,
      website: p.website || "",
      description: p.description || "",
      contactName: p.contactName || "",
      contactRole: p.contactRole || "",
      contactEmail: p.contactEmail || "",
      contactPhone: p.contactPhone || "",
      agreement: p.agreement || "",
      agreementEndsOn: p.agreementEndsOn || "",
      nextAction: p.nextAction || "",
      nextActionOn: p.nextActionOn || "",
      owner: p.owner || "",
    });
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editor) return;
    const ok = await run("partners-save", {
      ...editor,
      agreementEndsOn: editor.agreementEndsOn || null,
      nextActionOn: editor.nextActionOn || null,
    });
    if (ok) setEditor(null);
  };

  const toggleHistory = (id: string) => {
    setDraft({ occurredOn: today, kind: "reunion", summary: "" });
    setOpenHistory((prev) => (prev === id ? null : id));
  };

  const addInteraction = async (ev: React.FormEvent, partnerId: string) => {
    ev.preventDefault();
    const ok = await run("partners-interaction-add", { partnerId, ...draft });
    if (ok) setDraft({ occurredOn: today, kind: draft.kind, summary: "" });
  };

  const field = (key: keyof PartnerEditor, labelKey: TranslationKey, props: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    editor && (
      <div>
        <label className={LABEL}>{t(labelKey)}</label>
        <input
          {...props}
          value={(editor[key] as string) || ""}
          onChange={(e) => setEditor({ ...editor, [key]: e.target.value })}
          className={INPUT}
        />
      </div>
    );

  return (
    <div className="space-y-5">
      <datalist id="partners-bureau">
        {bureau.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t("partners.title")}</h2>
          <p className="text-sm text-slate-600 max-w-2xl">{t("partners.desc")}</p>
          {loaded && (
            <p className={`text-xs mt-1 font-semibold ${renewCount || lateCount ? "text-rose-700" : "text-slate-500"}`}>
              {t("partners.summary")
                .replace("{active}", String(activeCount))
                .replace("{soon}", String(renewCount))
                .replace("{late}", String(lateCount))}
            </p>
          )}
        </div>
        <button
          onClick={startNew}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {t("partners.new")}
        </button>
      </div>

      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}

      {/* ------------------------------------------------------------ éditeur */}
      {editor && (
        <form ref={editorRef} onSubmit={save} className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 scroll-mt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("name", "partners.field.name", { required: true, maxLength: 200 })}</div>
            <div>
              <label className={LABEL}>{t("partners.field.category")}</label>
              <select
                value={editor.category}
                onChange={(e) => setEditor({ ...editor, category: e.target.value as PartnerCategory })}
                className={INPUT}
              >
                {PARTNER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`partners.cat.${c}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL}>{t("partners.field.status")}</label>
              <select
                value={editor.status}
                onChange={(e) => setEditor({ ...editor, status: e.target.value as PartnerStatus })}
                className={INPUT}
              >
                {PARTNER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`partners.status.${s}` as TranslationKey)}
                  </option>
                ))}
              </select>
            </div>
            {field("website", "partners.field.website", { maxLength: 200, placeholder: "exemple.ca" })}
            {field("owner", "partners.field.owner", { maxLength: 200, list: "partners-bureau" })}
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("partners.field.description")}</label>
              <textarea
                rows={2}
                maxLength={4000}
                value={editor.description || ""}
                onChange={(e) => setEditor({ ...editor, description: e.target.value })}
                className={INPUT}
              />
            </div>
            {field("contactName", "partners.field.contactName", { maxLength: 200 })}
            {field("contactRole", "partners.field.contactRole", { maxLength: 200 })}
            {field("contactEmail", "partners.field.contactEmail", { type: "email", maxLength: 200 })}
            {field("contactPhone", "partners.field.contactPhone", { type: "tel", maxLength: 200 })}
            <div className="sm:col-span-2">
              <label className={LABEL}>{t("partners.field.agreement")}</label>
              <textarea
                rows={3}
                maxLength={4000}
                value={editor.agreement || ""}
                onChange={(e) => setEditor({ ...editor, agreement: e.target.value })}
                className={INPUT}
              />
            </div>
            {field("agreementEndsOn", "partners.field.agreementEndsOn", { type: "date" })}
            <div />
            {field("nextAction", "partners.field.nextAction", { maxLength: 200 })}
            {field("nextActionOn", "partners.field.nextActionOn", { type: "date" })}
          </div>
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
              {t("admin.save")}
            </button>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      )}

      {/* ------------------------------------------------------------ filtres */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("partners.search")}
            aria-label={t("partners.search")}
            className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white w-56"
          />
        </div>
        {(["all", ...PARTNER_STATUSES] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer ${
              statusFilter === s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {s === "all" ? t("partners.filterAll") : t(`partners.status.${s}` as TranslationKey)}
          </button>
        ))}
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as PartnerCategory | "all")}
          aria-label={t("partners.field.category")}
          className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="all">{t("partners.field.category")} : {t("partners.filterAll")}</option>
          {PARTNER_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`partners.cat.${c}` as TranslationKey)}
            </option>
          ))}
        </select>
      </div>

      {loaded && partners.length === 0 && <p className="text-sm text-slate-500">{t("partners.empty")}</p>}
      {loaded && partners.length > 0 && visible.length === 0 && <p className="text-sm text-slate-500">{t("partners.noMatch")}</p>}

      {/* -------------------------------------------------------------- liste */}
      <ul className="space-y-3">
        {visible.map((p) => {
          const agreement = agreementState(p.agreementEndsOn, today);
          const late = p.status !== "termine" && isActionOverdue(p.nextActionOn, today);
          const historyOpen = openHistory === p.id;
          return (
            <li key={p.id} className={`p-4 rounded-xl border space-y-3 ${p.status === "termine" ? "bg-slate-50 border-slate-200" : "bg-white border-slate-200"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-2">
                    <Handshake className="w-4 h-4 text-emerald-700" />
                    {p.name}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                      {t(`partners.cat.${p.category}` as TranslationKey)}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLES[p.status]}`}>
                      {t(`partners.status.${p.status}` as TranslationKey)}
                    </span>
                    {p.status !== "termine" && agreement === "soon" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">{t("partners.agreementSoon")}</span>
                    )}
                    {p.status !== "termine" && agreement === "expired" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">{t("partners.agreementExpired")}</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {p.website && (
                      <a href={p.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-700 hover:underline">
                        <ExternalLink className="w-3.5 h-3.5" />
                        {p.website.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    )}
                    {p.contactName && (
                      <span className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5" />
                        {p.contactName}
                        {p.contactRole && <> · {p.contactRole}</>}
                      </span>
                    )}
                    {p.contactEmail && (
                      <a href={`mailto:${p.contactEmail}`} className="flex items-center gap-1 hover:underline">
                        <Mail className="w-3.5 h-3.5" />
                        {p.contactEmail}
                      </a>
                    )}
                    {p.contactPhone && (
                      <a href={`tel:${p.contactPhone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1 hover:underline">
                        <Phone className="w-3.5 h-3.5" />
                        {p.contactPhone}
                      </a>
                    )}
                  </p>
                  {p.description && <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">{p.description}</p>}
                  {(p.agreement || p.agreementEndsOn) && (
                    <p className="text-sm text-slate-700 mt-2 whitespace-pre-line">
                      {p.agreement}
                      {p.agreementEndsOn && (
                        <span className={`block text-xs mt-0.5 ${agreement === "expired" ? "text-rose-700 font-semibold" : "text-slate-500"}`}>
                          {t("partners.agreementUntil")} {formatDay(p.agreementEndsOn)}
                        </span>
                      )}
                    </p>
                  )}
                  {(p.nextAction || p.nextActionOn) && (
                    <p className={`text-xs mt-2 font-semibold flex flex-wrap items-center gap-1 ${late ? "text-rose-700" : "text-slate-700"}`}>
                      {late && <AlertTriangle className="w-3.5 h-3.5" />}
                      {t("partners.field.nextAction")} : {p.nextAction || "—"}
                      {p.nextActionOn && <> · {formatDay(p.nextActionOn)}</>}
                      {p.owner && <span className="font-normal text-slate-500"> · {p.owner}</span>}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => startEdit(p)}
                    title={t("admin.edit")}
                    aria-label={t("admin.edit")}
                    className="p-2 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => window.confirm(t("partners.deleteConfirm")) && run("partners-delete", { id: p.id })}
                    title={t("admin.delete")}
                    aria-label={t("admin.delete")}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <button onClick={() => toggleHistory(p.id)} className="flex items-center gap-1 text-xs font-semibold text-sky-800 hover:underline cursor-pointer">
                  {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {t("partners.history")} ({p.interactions.length} {t("partners.historyCount")})
                </button>
                {historyOpen && (
                  <div className="mt-3 space-y-3">
                    <form onSubmit={(ev) => addInteraction(ev, p.id)} className="grid gap-2 sm:grid-cols-[150px_150px_1fr_auto] items-end p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div>
                        <label className={LABEL}>{t("partners.interactionDate")}</label>
                        <input type="date" required value={draft.occurredOn} onChange={(e) => setDraft({ ...draft, occurredOn: e.target.value })} className={INPUT} />
                      </div>
                      <div>
                        <label className={LABEL}>{t("partners.interactionKind")}</label>
                        <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as InteractionKind })} className={INPUT}>
                          {INTERACTION_KINDS.map((k) => (
                            <option key={k} value={k}>
                              {t(`partners.kind.${k}` as TranslationKey)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL}>{t("partners.interactionSummary")}</label>
                        <input required maxLength={4000} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} className={INPUT} />
                      </div>
                      <button type="submit" className="px-3 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer">
                        {t("partners.addInteraction")}
                      </button>
                    </form>
                    {p.interactions.length === 0 ? (
                      <p className="text-xs text-slate-500">{t("partners.historyEmpty")}</p>
                    ) : (
                      <ul className="space-y-2 border-l-2 border-emerald-200 pl-3">
                        {p.interactions.map((i) => (
                          <li key={i.id} className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs text-slate-500">
                                <span className="font-semibold text-slate-700">{formatDay(i.occurredOn)}</span> ·{" "}
                                {t(`partners.kind.${i.kind}` as TranslationKey)}
                                {i.createdByName && <> · {i.createdByName}</>}
                              </p>
                              <p className="text-sm text-slate-800 whitespace-pre-line">{i.summary}</p>
                            </div>
                            <button
                              onClick={() => window.confirm(t("partners.deleteInteractionConfirm")) && run("partners-interaction-delete", { id: i.id })}
                              title={t("admin.delete")}
                              aria-label={t("admin.delete")}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
