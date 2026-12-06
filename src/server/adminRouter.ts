// Point d'entrée unique de toutes les actions /api/admin/<action>, utilisé par
// la fonction Vercel (api/admin/[...action].ts) et par le serveur local
// (server.ts). Ici, et seulement ici :
//   1. la session et les droits du compte sont vérifiés pour chaque action ;
//   2. les actions qui modifient quelque chose sont inscrites au journal.
// Ajouter une action = l'ajouter à ROUTES ; son droit vient de
// permissionForAction (src/lib/adminRoles.ts) : une action sans droit connu est refusée.
import {
  AdminIdentity,
  handleAdminLogin,
  handleAdminChangePassword,
  handleAdminMembersList,
  handleAdminSetPaymentStatus,
  handleAdminUpdateMember,
  handleAdminDeleteMember,
  handleAdminSendWelcome,
  handleAdminFamilyStats,
  handleAdminDocumentsList,
  handleAdminDocumentAdd,
  handleAdminDocumentRemove,
  handleAdminWorkshopsList,
  handleAdminWorkshopAdd,
  handleAdminWorkshopRemove,
  handleAdminWorkshopUpdate,
  handleAdminWorkshopRegistrationRemove,
  handleAdminWorkshopGuestRemove,
  handleAdminWorkshopRegistrationUpdate,
  verifyAdminSession,
} from "./adminHandlers.js";
import {
  handleAdminSurveysList,
  handleAdminSurveySave,
  handleAdminSurveySetStatus,
  handleAdminSurveyDelete,
  handleAdminSurveyResults,
  handleAdminSurveyAnnounce,
} from "./surveyHandlers.js";
import { handleAdminMessagesList, handleAdminMessageSend } from "./messageHandlers.js";
import {
  handleAdminPlanningList,
  handleAdminPlanningEventSave,
  handleAdminPlanningEventDelete,
  handleAdminPlanningTaskSave,
  handleAdminPlanningTaskDelete,
} from "./planningHandlers.js";
import {
  handleAdminPartnersList,
  handleAdminPartnerSave,
  handleAdminPartnerDelete,
  handleAdminPartnerInteractionAdd,
  handleAdminPartnerInteractionDelete,
} from "./partnerHandlers.js";
import {
  handleAdminPaymentsList,
  handleAdminPaidEventSave,
  handleAdminPaidEventDelete,
  handleAdminRegistrationAdd,
  handleAdminRegistrationUpdate,
  handleAdminRegistrationSetStatus,
  handleAdminRegistrationDelete,
  handleAdminConfirmPayment,
  handleAdminResendReceipt,
  handleAdminPaymentReminder,
} from "./eventPaymentHandlers.js";
import {
  handleAccountsMe,
  handleAccountsList,
  handleAccountSave,
  handleAccountSetActive,
  handleAccountInvite,
  handleInviteInfo,
  handleInviteAccept,
  handleJournalList,
  logAdminActivity,
} from "./accountHandlers.js";
import { handleAdminAssistantChat, handleAdminAssistantPreview } from "./adminAssistantHandlers.js";
import { permissionForAction } from "../lib/adminRoles.js";

export interface AdminResult {
  status: number;
  body: any;
}

type Body = Record<string, any>;
type Handler = (body: Body, ctx: { ip: string; admin: AdminIdentity | null }) => Promise<AdminResult>;

// Sans session : connexion et invitation (le jeton d'invitation sert d'identifiant).
const PUBLIC_ROUTES: Record<string, Handler> = {
  login: (b, { ip }) => handleAdminLogin(b, ip),
  "invite-info": (b, { ip }) => handleInviteInfo(b, ip),
  "invite-accept": (b, { ip }) => handleInviteAccept(b, ip),
};

const ROUTES: Record<string, Handler> = {
  me: (b, { admin }) => handleAccountsMe(b, admin!),
  "change-password": (b) => handleAdminChangePassword(b),
  "family-stats": (b) => handleAdminFamilyStats(b),
  "members-list": (b) => handleAdminMembersList(b),
  "members-set-payment-status": (b) => handleAdminSetPaymentStatus(b),
  "members-update": (b) => handleAdminUpdateMember(b),
  "members-delete": (b) => handleAdminDeleteMember(b),
  "members-send-welcome": (b) => handleAdminSendWelcome(b),
  "documents-list": (b) => handleAdminDocumentsList(b),
  "documents-add": (b) => handleAdminDocumentAdd(b),
  "documents-remove": (b) => handleAdminDocumentRemove(b),
  "workshops-list": (b) => handleAdminWorkshopsList(b),
  "workshops-add": (b) => handleAdminWorkshopAdd(b),
  "workshops-remove": (b) => handleAdminWorkshopRemove(b),
  "workshops-update": (b) => handleAdminWorkshopUpdate(b),
  "workshops-registration-remove": (b) => handleAdminWorkshopRegistrationRemove(b),
  "workshops-guest-remove": (b) => handleAdminWorkshopGuestRemove(b),
  "workshops-registration-update": (b) => handleAdminWorkshopRegistrationUpdate(b),
  "surveys-list": (b) => handleAdminSurveysList(b),
  "surveys-save": (b) => handleAdminSurveySave(b),
  "surveys-set-status": (b) => handleAdminSurveySetStatus(b),
  "surveys-delete": (b) => handleAdminSurveyDelete(b),
  "surveys-results": (b) => handleAdminSurveyResults(b),
  "surveys-announce": (b) => handleAdminSurveyAnnounce(b),
  "messages-list": (b) => handleAdminMessagesList(b),
  "messages-send": (b) => handleAdminMessageSend(b),
  "planning-list": (b) => handleAdminPlanningList(b),
  "planning-event-save": (b) => handleAdminPlanningEventSave(b),
  "planning-event-delete": (b) => handleAdminPlanningEventDelete(b),
  "planning-task-save": (b) => handleAdminPlanningTaskSave(b),
  "planning-task-delete": (b) => handleAdminPlanningTaskDelete(b),
  "partners-list": (b) => handleAdminPartnersList(b),
  "partners-save": (b) => handleAdminPartnerSave(b),
  "partners-delete": (b) => handleAdminPartnerDelete(b),
  "partners-interaction-add": (b) => handleAdminPartnerInteractionAdd(b),
  "partners-interaction-delete": (b) => handleAdminPartnerInteractionDelete(b),
  "payments-list": (b) => handleAdminPaymentsList(b),
  "payments-event-save": (b) => handleAdminPaidEventSave(b),
  "payments-event-delete": (b) => handleAdminPaidEventDelete(b),
  "payments-registration-add": (b) => handleAdminRegistrationAdd(b),
  "payments-registration-update": (b) => handleAdminRegistrationUpdate(b),
  "payments-registration-status": (b) => handleAdminRegistrationSetStatus(b),
  "payments-registration-delete": (b) => handleAdminRegistrationDelete(b),
  "payments-confirm": (b) => handleAdminConfirmPayment(b),
  "payments-resend-receipt": (b) => handleAdminResendReceipt(b),
  "payments-remind": (b) => handleAdminPaymentReminder(b),
  "accounts-list": (b, { admin }) => handleAccountsList(b, admin!),
  "accounts-save": (b, { admin }) => handleAccountSave(b, admin!),
  "accounts-set-active": (b, { admin }) => handleAccountSetActive(b, admin!),
  "accounts-invite": (b, { admin }) => handleAccountInvite(b, admin!),
  "journal-list": (b, { admin }) => handleJournalList(b, admin!),
  "assistant-chat": (b) => handleAdminAssistantChat(b),
  "assistant-preview": (b) => handleAdminAssistantPreview(b),
};

// Lectures, et conversations avec Kocc Barma (confidentialité) : pas d'entrée au journal.
const NOT_LOGGED = new Set(["me", "family-stats", "surveys-results", "assistant-chat", "assistant-preview"]);
const isReadOnly = (action: string) => action.endsWith("-list") || NOT_LOGGED.has(action);

// Cible lisible de l'action, à partir de champs connus du corps de la requête
// (jamais de mot de passe, de jeton ni de fichier).
function describeTarget(body: Body): string | null {
  const parts: string[] = [];
  for (const key of ["memberId", "email", "fullName", "name", "title", "subject", "code", "reference", "id"]) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) {
      parts.push(value.trim().slice(0, 120));
      if (parts.length === 2) break;
    }
  }
  if (Array.isArray(body.memberIds)) parts.push(`${body.memberIds.length} membre(s)`);
  return parts.length ? parts.join(" · ") : null;
}

function describeDetails(action: string, body: Body, result: AdminResult): string | null {
  const bits: string[] = [];
  if (typeof body.paymentStatus === "string") bits.push(`cotisation : ${body.paymentStatus === "paid" ? "payée" : "en attente"}`);
  if (typeof body.status === "string") bits.push(`statut : ${body.status}`);
  if (typeof body.audience === "string") bits.push(`destinataires : ${body.audience}`);
  if (body.test === true) bits.push("envoi test");
  if (typeof body.profile === "string" && action.startsWith("accounts")) bits.push(`profil : ${body.profile}`);
  if (typeof body.active === "boolean") bits.push(body.active ? "réactivé" : "suspendu");
  if (typeof body.amountPaid === "number") bits.push(`montant reçu : ${body.amountPaid} $`);
  if (typeof result.body?.sent === "number") bits.push(`${result.body.sent} courriel(s) envoyé(s)`);
  return bits.length ? bits.join(" · ") : null;
}

export async function runAdminAction(action: string, rawBody: unknown, ip: string): Promise<AdminResult> {
  const body: Body = rawBody && typeof rawBody === "object" ? (rawBody as Body) : {};

  const publicHandler = PUBLIC_ROUTES[action];
  if (publicHandler) {
    const result = await publicHandler(body, { ip, admin: null });
    // Connexion réussie (mot de passe ou invitation acceptée) : au journal.
    if (result.status === 200 && result.body?.email) {
      await logAdminActivity(
        { email: result.body.email, name: result.body.name },
        action === "login" ? "login" : "invite-accept",
        null
      );
    }
    return result;
  }

  const handler = ROUTES[action];
  const permission = permissionForAction(action);
  if (!handler || permission === undefined) return { status: 404, body: { error: "Not Found" } };

  const verification = await verifyAdminSession(body.token);
  if (verification.status !== 200 || !verification.admin) {
    return { status: verification.status, body: { error: verification.error } };
  }
  const admin = verification.admin;
  if (permission !== null && !admin.permissions.includes(permission)) {
    return { status: 403, body: { code: "forbidden", error: "Votre profil ne donne pas accès à cette section. Voyez avec un Gestionnaire du Bureau." } };
  }
  // Accès invité : consultation seulement (listes, aperçus, Kocc Barma), y compris le mot de passe.
  if (admin.readOnly && !isReadOnly(action)) {
    return { status: 403, body: { code: "read_only", error: "Accès invité en lecture seule : vous pouvez consulter, mais pas modifier." } };
  }

  const result = await handler(body, { ip, admin });
  if (result.status >= 200 && result.status < 300 && !isReadOnly(action)) {
    await logAdminActivity(admin, action, describeTarget(body), describeDetails(action, body, result));
  }
  return result;
}
