// Kocc Barma Bureau : assistant IA de l'espace admin (analyse, rapports,
// rédaction, communication). Partagé par src/server/adminAssistantHandlers.ts
// et src/components/assistant/AdminAssistant.tsx.

export type AssistantRole = "user" | "assistant";

export interface AssistantMessage {
  role: AssistantRole;
  text: string;
  // Nom du fichier joint à ce message (affichage seulement ; le contenu
  // n'est envoyé qu'une fois, avec le message).
  attachmentName?: string;
  // La réponse s'appuie sur les données du site (totaux anonymisés).
  usedData?: boolean;
}

// Tâches proposées en un clic. Le texte du modèle de demande est dans
// translations.ts (clés assistant.task.<id>.prompt), modifiable avant l'envoi.
export const ASSISTANT_TASKS = [
  { id: "rapport_adhesions", includeData: true },
  { id: "bilan_evenement", includeData: true },
  { id: "courriel_membres", includeData: false },
  { id: "proces_verbal", includeData: true },
  { id: "communique", includeData: false },
  { id: "subvention", includeData: true },
  { id: "suivi_bureau", includeData: true },
  { id: "analyse_document", includeData: false },
] as const;
export type AssistantTaskId = (typeof ASSISTANT_TASKS)[number]["id"];

// Historique envoyé à chaque appel : les derniers échanges seulement, pour
// borner le coût (le modèle ne garde rien entre deux appels).
export const MAX_HISTORY_MESSAGES = 20;
export const MAX_MESSAGE_CHARS = 12000;
// Texte d'un document joint (.txt, .md, .csv) inséré dans la demande.
export const MAX_ATTACHMENT_TEXT_CHARS = 30000;

// Garde les derniers messages valides, tronqués, en commençant par un message
// de la personne et en finissant par un (exigence de l'API Gemini).
export function sanitizeHistory(input: unknown): AssistantMessage[] {
  if (!Array.isArray(input)) return [];
  const messages: AssistantMessage[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const { role, text } = raw as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof text !== "string") continue;
    const trimmed = text.trim();
    if (!trimmed) continue;
    messages.push({ role, text: trimmed.slice(0, MAX_MESSAGE_CHARS) });
  }
  let recent = messages.slice(-MAX_HISTORY_MESSAGES);
  while (recent.length && recent[0].role !== "user") recent = recent.slice(1);
  if (!recent.length || recent[recent.length - 1].role !== "user") return [];
  return recent;
}

// Nom de fichier pour télécharger une réponse : « kocc-barma-2026-12-05.md ».
export function downloadName(isoDay: string): string {
  return `kocc-barma-${isoDay}.md`;
}
