import React, { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  Database,
  Download,
  Eye,
  FileSearch,
  FileText,
  HandCoins,
  Loader2,
  Mail,
  Megaphone,
  Paperclip,
  PartyPopper,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslation, TranslationKey } from "../../i18n/translations";
import { todayIso } from "../../lib/planning";
import { ASSISTANT_TASKS, AssistantMessage, AssistantTaskId, downloadName } from "../../lib/adminAssistant";
import { readFileAsBase64, EncodedFile } from "../../lib/fileToBase64";
import { ReportMarkdown, markdownToPlainText } from "./ReportMarkdown";

// Onglet « Kocc Barma » de l'espace admin : l'assistant IA du Bureau.
// La conversation reste dans l'onglet du navigateur (sessionStorage) : rien
// n'est conservé sur le serveur.

const STORAGE_KEY = "acafisAdminAssistant";
// 3 Mo : une fois en base64, la requête reste sous la limite de 4,5 Mo de Vercel.
const MAX_ADMIN_UPLOAD_BYTES = 3 * 1024 * 1024;

const TASK_ICONS: Record<AssistantTaskId, React.ReactNode> = {
  rapport_adhesions: <BarChart3 className="w-4 h-4" />,
  bilan_evenement: <PartyPopper className="w-4 h-4" />,
  courriel_membres: <Mail className="w-4 h-4" />,
  proces_verbal: <ClipboardList className="w-4 h-4" />,
  communique: <Megaphone className="w-4 h-4" />,
  subvention: <HandCoins className="w-4 h-4" />,
  suivi_bureau: <FileText className="w-4 h-4" />,
  analyse_document: <FileSearch className="w-4 h-4" />,
};

function loadConversation(): AssistantMessage[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AssistantMessage[]) : [];
  } catch {
    return [];
  }
}

const DOC_STYLES = `body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:12pt;line-height:1.5;max-width:720px;margin:24px auto}
h2{font-size:16pt;margin:16px 0 6px}h3{font-size:13pt;margin:14px 0 4px}h4{font-size:12pt;margin:10px 0 4px}
table{border-collapse:collapse;margin:8px 0}th,td{border:1px solid #94a3b8;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f1f5f9}
ul,ol{padding-left:22px}.entete{border-bottom:3px solid #065f46;padding-bottom:6px;margin-bottom:14px;color:#065f46;font-weight:bold}`;

function documentHtml(bodyHtml: string, title: string): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><style>${DOC_STYLES}</style></head>
<body><div class="entete">ACAFIS Canada — Bureau Exécutif</div>${bodyHtml}</body></html>`;
}

const MessageActions: React.FC<{ message: AssistantMessage; contentRef: React.RefObject<HTMLDivElement | null> }> = ({ message, contentRef }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const day = todayIso();
  const btn = "inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 cursor-pointer";

  const copy = async () => {
    await navigator.clipboard?.writeText(markdownToPlainText(message.text));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const download = (content: string, type: string, name: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const print = () => {
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(
      documentHtml(
        `<p style="text-align:center" class="no-print"><button onclick="window.print()">Imprimer / Enregistrer en PDF</button></p>
<style>@media print{.no-print{display:none}}</style>${contentRef.current?.innerHTML || ""}`,
        "Kocc Barma Bureau"
      )
    );
    win.document.close();
  };

  return (
    <div className="flex flex-wrap gap-1 pt-2 mt-2 border-t border-slate-100">
      <button onClick={copy} className={btn}>
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? t("common.copied") : t("assistant.copy")}
      </button>
      <button
        onClick={() =>
          // HTML enregistré en .doc : Word l'ouvre directement, mise en forme comprise.
          download(
            "﻿" + documentHtml(contentRef.current?.innerHTML || "", "Kocc Barma Bureau"),
            "application/msword",
            downloadName(day).replace(/\.md$/, ".doc")
          )
        }
        className={btn}
      >
        <Download className="w-3.5 h-3.5" />
        Word
      </button>
      <button onClick={() => download(message.text, "text/markdown;charset=utf-8", downloadName(day))} className={btn}>
        <Download className="w-3.5 h-3.5" />
        .md
      </button>
      <button onClick={print} className={btn}>
        <Printer className="w-3.5 h-3.5" />
        {t("assistant.print")}
      </button>
    </div>
  );
};

const AssistantBubble: React.FC<{ message: AssistantMessage }> = ({ message }) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="max-w-[92%] p-4 rounded-2xl rounded-tl-sm bg-white border border-slate-200 text-sm text-slate-800">
      <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 mb-1 flex items-center gap-1.5">
        Kocc Barma
        {message.usedData && (
          <span className="normal-case tracking-normal font-semibold text-slate-500 flex items-center gap-1">
            <Database className="w-3 h-3" />
            {t("assistant.usedData")}
          </span>
        )}
      </p>
      <div ref={ref}>
        <ReportMarkdown text={message.text} />
      </div>
      <MessageActions message={message} contentRef={ref} />
    </div>
  );
};

export const AdminAssistant: React.FC<{ token: string; adminName: string }> = ({ token, adminName }) => {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<AssistantMessage[]>(loadConversation);
  const [input, setInput] = useState("");
  const [includeData, setIncludeData] = useState(true);
  const [attachment, setAttachment] = useState<EncodedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Stockage plein ou désactivé : la conversation reste en mémoire.
    }
  }, [messages]);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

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

  const applyTask = (id: AssistantTaskId, withData: boolean) => {
    setInput(t(`assistant.task.${id}.prompt` as TranslationKey));
    setIncludeData(withData);
    setError("");
    if (id === "analyse_document" || id === "proces_verbal") {
      // Ces tâches partent d'un document ou de notes : on propose la pièce jointe.
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.setSelectionRange(inputRef.current.value.length, inputRef.current.value.length);
      }, 0);
    }
  };

  const pickFile = async (file: File | undefined) => {
    setError("");
    if (!file) return;
    if (file.size > MAX_ADMIN_UPLOAD_BYTES) {
      setError(t("assistant.fileTooBig"));
      return;
    }
    try {
      setAttachment(await readFileAsBase64(file));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const userMessage: AssistantMessage = { role: "user", text, attachmentName: attachment?.name };
    const history = [...messages, userMessage];
    setMessages(history);
    setInput("");
    setError("");
    setBusy(true);
    const sentAttachment = attachment;
    setAttachment(null);
    if (fileRef.current) fileRef.current.value = "";
    try {
      const data = await post("assistant-chat", {
        messages: history.map(({ role, text: body }) => ({ role, text: body })),
        includeData,
        attachment: sentAttachment ? { data: sentAttachment.base64, mimeType: sentAttachment.mimeType, name: sentAttachment.name } : null,
      });
      setMessages([...history, { role: "assistant", text: data.reply, usedData: data.usedData }]);
    } catch (err) {
      // La demande reste dans le champ pour pouvoir la renvoyer.
      setMessages(messages);
      setInput(text);
      setAttachment(sentAttachment);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const showPreview = async () => {
    if (preview !== null) {
      setPreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const data = await post("assistant-preview", {});
      setPreview(data.snapshot || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const reset = () => {
    if (messages.length && !window.confirm(t("assistant.resetConfirm"))) return;
    setMessages([]);
    setInput("");
    setAttachment(null);
    setError("");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{t("assistant.title")}</h2>
          <p className="text-sm text-slate-600 max-w-2xl">{t("assistant.desc").replace("{name}", adminName)}</p>
        </div>
        {messages.length > 0 && (
          <button onClick={reset} className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer">
            <RotateCcw className="w-4 h-4" />
            {t("assistant.newConversation")}
          </button>
        )}
      </div>

      <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <p>{t("assistant.privacy")}</p>
      </div>

      {/* --------------------------------------------- tâches en un clic */}
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">{t("assistant.tasksTitle")}</p>
        <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
          {ASSISTANT_TASKS.map((task) => (
            <button
              key={task.id}
              onClick={() => applyTask(task.id, task.includeData)}
              className="flex items-start gap-2 p-3 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 text-left cursor-pointer"
            >
              <span className="mt-0.5 text-emerald-700">{TASK_ICONS[task.id]}</span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">{t(`assistant.task.${task.id}.label` as TranslationKey)}</span>
                <span className="block text-xs text-slate-500">{t(`assistant.task.${task.id}.hint` as TranslationKey)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* --------------------------------------------------- conversation */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 sm:p-4 space-y-3 min-h-[200px] max-h-[65vh] overflow-y-auto">
        {messages.length === 0 && !busy && (
          <p className="text-sm text-slate-500 text-center py-10">{t("assistant.empty")}</p>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-emerald-800 text-white text-sm whitespace-pre-wrap">
                {m.text}
                {m.attachmentName && (
                  <p className="mt-1.5 text-xs text-emerald-100 flex items-center gap-1">
                    <Paperclip className="w-3 h-3" />
                    {m.attachmentName}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div key={i} className="flex justify-start">
              <AssistantBubble message={m} />
            </div>
          )
        )}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            {includeData ? t("assistant.thinkingData") : t("assistant.thinking")}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}

      {/* ------------------------------------------------------- saisie */}
      <form onSubmit={send} className="space-y-2">
        <textarea
          ref={inputRef}
          rows={5}
          maxLength={12000}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
          }}
          placeholder={t("assistant.placeholder")}
          aria-label={t("assistant.placeholder")}
          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
        />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={includeData} onChange={(e) => setIncludeData(e.target.checked)} />
            <Database className="w-4 h-4 text-emerald-700" />
            {t("assistant.includeData")}
          </label>
          <button type="button" onClick={showPreview} className="flex items-center gap-1 text-xs text-sky-800 hover:underline cursor-pointer">
            {previewLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
            {preview !== null ? t("assistant.hidePreview") : t("assistant.showPreview")}
          </button>
          <input ref={fileRef} type="file" accept="image/*,.pdf,.txt,.md,.csv" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
          {attachment ? (
            <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-xs text-slate-700">
              <Paperclip className="w-3.5 h-3.5" />
              {attachment.name}
              <button
                type="button"
                onClick={() => {
                  setAttachment(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                aria-label={t("assistant.removeFile")}
                className="p-0.5 rounded hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1 text-xs text-slate-700 hover:text-emerald-800 cursor-pointer">
              <Paperclip className="w-3.5 h-3.5" />
              {t("assistant.attach")}
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {t("assistant.send")}
          </button>
        </div>
        <p className="text-xs text-slate-500">{t("assistant.footer")}</p>
      </form>

      {preview !== null && (
        <div className="p-3 rounded-xl bg-white border border-slate-200">
          <p className="text-xs font-bold text-slate-700 mb-1">{t("assistant.previewTitle")}</p>
          <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono max-h-80 overflow-y-auto">{preview}</pre>
        </div>
      )}
    </div>
  );
};
