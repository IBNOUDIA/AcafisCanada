import { getSupabaseClient } from "./supabaseClient.js";
import { verifyAdminSession } from "./adminHandlers.js";
import { getGeminiClient } from "./handlers.js";
import { checkRateLimit, RATE_LIMIT_ERROR } from "./rateLimit.js";
import { ACAFIS_KNOWLEDGE } from "./koccBarmaKnowledge.js";
import { MAX_ATTACHMENT_TEXT_CHARS, sanitizeHistory } from "../lib/adminAssistant.js";

// Kocc Barma Bureau : la version interne de Kocc Barma, réservée au Bureau
// Exécutif (onglet « Kocc Barma » de l'espace admin). Analyse les données du
// site, rédige rapports, procès-verbaux, courriels et demandes de subvention.
//
// Confidentialité (Loi 25) : l'IA ne reçoit que des TOTAUX et des données
// d'organisation (titres d'activités, partenaires, tâches du Bureau). Aucun
// nom, courriel, téléphone ni réponse de sondage d'un membre n'est envoyé.

interface HandlerResult<T> {
  status: number;
  body: T;
}

type Row = Record<string, any>;

const MODEL = "gemini-3.8-flash";
const SERVER_ERROR = "Erreur serveur, réessayez dans un instant.";
// Plafond commun du Bureau sur 24 h (en plus de la limite par personne), pour
// protéger le budget du site : chaque appel coûte des jetons Gemini.
const DAILY_LIMIT = 150;
const HOURLY_LIMIT_PER_ADMIN = 40;
const LIST_LIMIT = 25;

function torontoToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function money(amount: number): string {
  return `${amount.toFixed(2).replace(".", ",")} $`;
}

function clip(value: unknown, max: number): string {
  const s = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const k = key(item);
    counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

// Une section qui échoue (table absente, erreur réseau) est signalée sans
// empêcher les autres.
async function section(title: string, build: () => Promise<string[]>): Promise<string> {
  try {
    const lines = await build();
    return [`## ${title}`, ...(lines.length ? lines : ["(aucune donnée)"])].join("\n");
  } catch (error) {
    console.error(`Assistant snapshot "${title}" failed:`, error);
    return `## ${title}\n(données indisponibles)`;
  }
}

function must<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return (result.data || []) as T;
}

// Photographie de l'Association en totaux, recalculée à chaque demande.
// Seules les sections des onglets permis au compte sont incluses : un profil
// Activités n'obtient pas, par l'IA, les chiffres de la Trésorerie.
export async function buildOrgSnapshot(permissions: readonly string[]): Promise<string> {
  const supabase = getSupabaseClient()!;
  const allowed = new Set(permissions);
  const skipped: string[] = [];
  const sec = (permission: string, title: string, build: () => Promise<string[]>): Promise<string | null> => {
    if (allowed.has(permission)) return section(title, build);
    skipped.push(title);
    return Promise.resolve(null);
  };
  const today = torontoToday();
  const year = Number(today.slice(0, 4));
  const in90 = addDays(today, 90);
  const ago30 = addDays(today, -30);
  const ago90 = addDays(today, -90);

  const parts = await Promise.all([
    sec("members", "Adhésions", async () => {
      const members = must<Row[]>(
        await supabase.from("members").select("membership_year, payment_status, city, coop_interest, created_at")
      );
      const lines = [`- Membres inscrits (toutes années) : ${members.length}`];
      const years = [...new Set(members.map((m) => m.membership_year as number))].sort((a, b) => b - a).slice(0, 4);
      for (const y of years) {
        const ofYear = members.filter((m) => m.membership_year === y);
        const paid = ofYear.filter((m) => m.payment_status === "paid").length;
        lines.push(`- Année ${y} : ${ofYear.length} membres, ${paid} cotisations payées, ${ofYear.length - paid} en attente`);
      }
      const recent = members.filter((m) => String(m.created_at).slice(0, 10) >= ago30).length;
      lines.push(`- Nouvelles adhésions des 30 derniers jours : ${recent}`);
      lines.push(`- Intéressés par Coop-ACAFIS / Cité-Jardin : ${members.filter((m) => m.coop_interest).length}`);
      const cities = Object.entries(countBy(members, (m) => clip(m.city, 40) || "Non précisée"))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([city, n]) => `${city} (${n})`);
      if (cities.length) lines.push(`- Villes principales : ${cities.join(", ")}`);
      lines.push(`- Cotisation annuelle : 25 $ (référence : année en cours ${year})`);
      return lines;
    }),

    sec("family", "Familles (recensement des enfants)", async () => {
      const children = must<Row[]>(await supabase.from("member_children").select("birth_year, gender"));
      if (!children.length) return [];
      const band = (c: Row) => {
        const age = year - c.birth_year;
        return age <= 5 ? "0-5 ans" : age <= 12 ? "6-12 ans" : age <= 17 ? "13-17 ans" : "18 ans et +";
      };
      const bands = countBy(children, band);
      const genders = countBy(children, (c) => c.gender);
      return [
        `- Enfants déclarés : ${children.length}`,
        `- Par âge : ${Object.entries(bands).map(([k, n]) => `${k} : ${n}`).join(", ")}`,
        `- Par genre : ${Object.entries(genders).map(([k, n]) => `${k} : ${n}`).join(", ")}`,
      ];
    }),

    sec("workshops", "Activités (ateliers nTIC, sport, autres)", async () => {
      const workshops = must<Row[]>(
        await supabase
          .from("workshops")
          .select("id, title, starts_at, location, capacity, category, registrations_open")
          .gte("starts_at", `${ago90}T00:00:00Z`)
          .order("starts_at", { ascending: true })
          .limit(LIST_LIMIT)
      );
      if (!workshops.length) return [];
      const ids = workshops.map((w) => w.id);
      const [regs, guests] = await Promise.all([
        supabase.from("workshop_registrations").select("workshop_id").in("workshop_id", ids),
        supabase.from("workshop_guest_registrations").select("workshop_id").in("workshop_id", ids),
      ]);
      const counts = countBy([...must<Row[]>(regs), ...((guests.data as Row[]) || [])], (r) => r.workshop_id);
      return workshops.map((w) => {
        const day = String(w.starts_at).slice(0, 10);
        const when = day >= today ? "à venir" : "passée";
        return `- ${clip(w.title, 120)} (${w.category}) — ${day}, ${clip(w.location, 80)} — ${counts[w.id] || 0} inscrits / ${w.capacity} places — ${when}${
          w.registrations_open ? "" : ", inscriptions fermées"
        }`;
      });
    }),

    sec("payments", "Événements payants (Réveillon...)", async () => {
      const events = must<Row[]>(
        await supabase
          .from("paid_events")
          .select("id, title, starts_on, status, capacity")
          .gte("starts_on", addDays(today, -365))
          .order("starts_on", { ascending: false })
          .limit(10)
      );
      if (!events.length) return [];
      const regs = must<Row[]>(
        await supabase
          .from("paid_event_registrations")
          .select("event_id, adults, children, amount_due, amount_paid, status, is_member")
          .in(
            "event_id",
            events.map((e) => e.id)
          )
      );
      return events.map((e) => {
        const all = regs.filter((r) => r.event_id === e.id);
        const active = all.filter((r) => r.status !== "annule" && r.status !== "rembourse");
        const people = active.reduce((n, r) => n + r.adults + r.children, 0);
        const children = active.reduce((n, r) => n + r.children, 0);
        const expected = active.reduce((n, r) => n + Number(r.amount_due), 0);
        const collected = all.filter((r) => r.status !== "rembourse").reduce((n, r) => n + Number(r.amount_paid), 0);
        const st = countBy(all, (r) => r.status);
        return `- ${clip(e.title, 120)} — ${e.starts_on} — statut ${e.status} — ${active.length} inscriptions (${
          active.filter((r) => r.is_member).length
        } de membres), ${people} personnes dont ${children} enfants${e.capacity ? ` / ${e.capacity} places` : ""} — attendu ${money(
          expected
        )}, encaissé ${money(collected)}, reste ${money(Math.max(0, expected - collected))} — statuts : ${Object.entries(st)
          .map(([k, n]) => `${k} ${n}`)
          .join(", ")}`;
      });
    }),

    sec("planning", "Planification du Bureau (réunions, événements, échéances)", async () => {
      const events = must<Row[]>(
        await supabase
          .from("planning_events")
          .select("title, kind, starts_on, start_time, location, status, owner, agenda, minutes")
          .gte("starts_on", ago30)
          .lte("starts_on", in90)
          .order("starts_on", { ascending: true })
          .limit(LIST_LIMIT)
      );
      return events.map(
        (e) =>
          `- ${e.starts_on}${e.start_time ? ` ${e.start_time}` : ""} — ${e.kind} — ${clip(e.title, 120)} — ${e.status}${
            e.location ? `, ${clip(e.location, 80)}` : ""
          }${e.owner ? `, responsable : ${clip(e.owner, 60)}` : ""}${e.agenda ? ` — ordre du jour : ${clip(e.agenda, 500)}` : ""}${
            e.starts_on < today && e.kind === "reunion" ? (e.minutes ? " — PV rédigé" : " — PV à rédiger") : ""
          }`
      );
    }),

    sec("planning", "Tâches du Bureau non terminées", async () => {
      const tasks = must<Row[]>(
        await supabase
          .from("planning_tasks")
          .select("title, owner, due_on, status")
          .neq("status", "termine")
          .order("due_on", { ascending: true, nullsFirst: false })
          .limit(LIST_LIMIT)
      );
      return tasks.map(
        (t) =>
          `- ${clip(t.title, 120)} — ${t.status}${t.owner ? `, ${clip(t.owner, 60)}` : ""}${
            t.due_on ? `, échéance ${t.due_on}${t.due_on < today ? " (EN RETARD)" : ""}` : ""
          }`
      );
    }),

    sec("partners", "Partenaires", async () => {
      const partners = must<Row[]>(
        await supabase
          .from("partners")
          .select("name, category, status, agreement_ends_on, next_action, next_action_on")
          .order("name", { ascending: true })
          .limit(LIST_LIMIT)
      );
      return partners.map(
        (p) =>
          `- ${clip(p.name, 100)} (${p.category}, ${p.status})${p.agreement_ends_on ? `, entente jusqu'au ${p.agreement_ends_on}` : ""}${
            p.next_action ? `, prochaine action : ${clip(p.next_action, 150)}${p.next_action_on ? ` le ${p.next_action_on}` : ""}` : ""
          }`
      );
    }),

    sec("surveys", "Sondages", async () => {
      const surveys = must<Row[]>(
        await supabase.from("surveys").select("id, title, status, closes_at").neq("status", "draft").order("created_at", { ascending: false }).limit(10)
      );
      if (!surveys.length) return [];
      const parts = must<Row[]>(
        await supabase
          .from("survey_participants")
          .select("survey_id")
          .in(
            "survey_id",
            surveys.map((s) => s.id)
          )
      );
      const counts = countBy(parts, (p) => p.survey_id);
      return surveys.map((s) => `- ${clip(s.title, 120)} — ${s.status} — ${counts[s.id] || 0} participants`);
    }),

    sec("messages", "Communications envoyées aux membres (90 derniers jours)", async () => {
      const messages = must<Row[]>(
        await supabase
          .from("member_messages")
          .select("subject, audience, sent_count, created_at")
          .gte("created_at", `${ago90}T00:00:00Z`)
          .order("created_at", { ascending: false })
          .limit(15)
      );
      return messages.map((m) => `- ${String(m.created_at).slice(0, 10)} — « ${clip(m.subject, 120)} » — public : ${m.audience}, ${m.sent_count} envois`);
    }),
  ]);

  const included = parts.filter((p): p is string => p !== null);
  if (skipped.length) {
    included.push(
      `## Sections non incluses\nHors des onglets permis à ce compte : ${skipped.join(", ")}. N'en donne aucun chiffre ; si la demande en a besoin, dis-le et renvoie vers un Gestionnaire du Bureau.`
    );
  }
  return [`Données du site acafis.ca au ${today} (totaux, sans renseignements personnels) :`, ...included].join("\n\n");
}

function systemInstruction(adminName: string, snapshot: string | null): string {
  return `Tu es "Kocc Barma Bureau", la version interne de Kocc Barma, l'agent IA d'ACAFIS Canada. Tu travailles UNIQUEMENT pour le Bureau Exécutif, dans l'espace admin du site acafis.ca. Tu t'adresses à ${adminName}, membre du Bureau.

TON RÔLE : bras droit du Bureau (Présidence, Secrétariat général, Trésorerie, commissions).
1. Analyser : lire les données du site fournies plus bas et en tirer des constats chiffrés, des tendances et des points d'attention (cotisations en attente, tâches en retard, ententes à renouveler, places restantes...).
2. Faire des rapports : rapport d'activités, bilan d'événement, rapport des adhésions, bilan pour l'Assemblée Générale.
3. Rédiger : procès-verbaux à partir de notes, courriels aux membres, lettres officielles, communiqués aux partenaires, demandes de subvention, annonces WhatsApp.
4. Conseiller : proposer des prochaines étapes concrètes, sans jamais décider à la place du Bureau.

RÈGLES DE TRAVAIL :
- Réponds dans la langue de la demande (français par défaut ; anglais si on t'écrit en anglais).
- Chiffres : utilise UNIQUEMENT ceux des données fournies ou donnés par ${adminName}. N'invente jamais un chiffre, un nom, une date ni un montant. S'il manque une information, écris [À COMPLÉTER : ...] à sa place et dis-le à la fin.
- Si aucune donnée du site n'est fournie et que la demande en a besoin, dis-le et propose de cocher « Utiliser les données du site ».
- Documents à envoyer (courriel, lettre, communiqué, PV) : donne directement le texte prêt à copier, avec un objet pour les courriels, au ton institutionnel, chaleureux et sobre d'ACAFIS (Teranga), signé « Le Bureau Exécutif d'ACAFIS Canada » sauf indication contraire.
- Procès-verbal : en-tête (date, lieu ou mode, présents, ordre du jour), points traités, décisions, actions (responsable, échéance), levée de séance.
- Annonce WhatsApp : courte, avec *gras* et emojis sobres.
- Rapports : titres courts, puces, chiffres clés d'abord, puis constats et recommandations.
- Mise en forme : Markdown simple (titres ##, **gras**, listes à puces, tableaux simples si utile).
- Confidentialité (Loi 25 du Québec) : tu ne reçois volontairement aucun renseignement personnel sur les membres. Ne demande pas de noms, courriels ou téléphones de membres ; pour un envoi ciblé, renvoie à l'onglet Messages de l'espace admin.
- Recherche Google : seulement pour des informations publiques récentes (programmes de subvention, dates officielles). Cite la source et rappelle de vérifier les montants et dates limites sur le site officiel.
- Tu ne peux rien envoyer ni modifier toi-même : tu prépares, le Bureau valide et envoie.

${ACAFIS_KNOWLEDGE}

${snapshot ? snapshot : "Aucune donnée du site n'est jointe à cette demande."}`;
}

export interface AdminAssistantBody {
  token?: string;
  messages?: unknown;
  includeData?: boolean;
  attachment?: { data?: string; mimeType?: string; name?: string } | null;
}

const ALLOWED_BINARY = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"];
// 3 Mo de fichier, soit ~4 Mo en base64 : sous la limite de 4,5 Mo par requête de Vercel.
const MAX_ATTACHMENT_BASE64 = 4_200_000;

export async function handleAdminAssistantChat(
  data: AdminAssistantBody
): Promise<HandlerResult<{ reply?: string; usedData?: boolean; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  const admin = verification.admin!;

  const history = sanitizeHistory(data.messages);
  if (!history.length) return { status: 400, body: { error: "Écrivez votre demande." } };

  const attachment = data.attachment && data.attachment.data ? data.attachment : null;
  if (attachment) {
    const mime = String(attachment.mimeType || "");
    if (!mime.startsWith("text/") && !ALLOWED_BINARY.includes(mime)) {
      return { status: 400, body: { error: "Type de fichier non pris en charge (PDF, image, .txt, .md ou .csv)." } };
    }
    if (typeof attachment.data !== "string" || attachment.data.length > MAX_ATTACHMENT_BASE64) {
      return { status: 400, body: { error: "Fichier trop volumineux (max 3 Mo)." } };
    }
  }

  const ai = getGeminiClient();
  if (!ai) return { status: 503, body: { error: "Kocc Barma n'est pas configuré (clé GEMINI_API_KEY manquante)." } };

  if (!(await checkRateLimit(`admin:${admin.email}`, { bucket: "admin-assistant", limit: HOURLY_LIMIT_PER_ADMIN, windowMinutes: 60 }))) {
    return { status: 429, body: { error: RATE_LIMIT_ERROR } };
  }
  if (!(await checkRateLimit("site", { bucket: "admin-assistant-daily", limit: DAILY_LIMIT, windowMinutes: 24 * 60 }))) {
    return { status: 429, body: { error: "Le quota quotidien de Kocc Barma Bureau est atteint (budget du site). Réessayez demain." } };
  }

  const snapshot = data.includeData ? await buildOrgSnapshot(admin.permissions) : null;

  const contents = history.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.text }] as Array<Record<string, unknown>>,
  }));
  if (attachment) {
    const last = contents[contents.length - 1];
    const mime = attachment.mimeType!;
    if (mime.startsWith("text/")) {
      const decoded = Buffer.from(attachment.data!, "base64").toString("utf-8").slice(0, MAX_ATTACHMENT_TEXT_CHARS);
      last.parts.push({ text: `\n\n[Document joint : « ${clip(attachment.name, 120) || "document"} »]\n${decoded}` });
    } else {
      last.parts.push({ inlineData: { mimeType: mime, data: attachment.data } });
    }
  }

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction: systemInstruction(admin.name || admin.email, snapshot),
        temperature: 0.4,
        tools: [{ googleSearch: {} }],
      },
    });
    const reply = (response.text || "").trim();
    if (!reply) return { status: 502, body: { error: "Kocc Barma n'a pas pu répondre. Reformulez ou réessayez." } };
    return { status: 200, body: { reply, usedData: Boolean(snapshot) } };
  } catch (error) {
    console.error("Admin assistant Gemini call failed:", error);
    return { status: 502, body: { error: SERVER_ERROR } };
  }
}

// Aperçu, pour le Bureau, de ce que l'IA reçoit quand « Utiliser les données
// du site » est coché (transparence ; ne consomme pas de jetons Gemini).
export async function handleAdminAssistantPreview(data: { token?: string }): Promise<HandlerResult<{ snapshot?: string; error?: string }>> {
  const verification = await verifyAdminSession(data.token);
  if (verification.status !== 200) return { status: verification.status, body: { error: verification.error } };
  if (!getSupabaseClient()) return { status: 503, body: { error: SERVER_ERROR } };
  return { status: 200, body: { snapshot: await buildOrgSnapshot(verification.admin!.permissions) } };
}
