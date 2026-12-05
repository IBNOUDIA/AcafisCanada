import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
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
  handleKeepAlive,
} from "../../src/server/adminHandlers.js";
import {
  handleAdminSurveysList,
  handleAdminSurveySave,
  handleAdminSurveySetStatus,
  handleAdminSurveyDelete,
  handleAdminSurveyResults,
  handleAdminSurveyAnnounce,
} from "../../src/server/surveyHandlers.js";
import { handleAdminMessagesList, handleAdminMessageSend } from "../../src/server/messageHandlers.js";
import {
  handleAdminPlanningList,
  handleAdminPlanningEventSave,
  handleAdminPlanningEventDelete,
  handleAdminPlanningTaskSave,
  handleAdminPlanningTaskDelete,
} from "../../src/server/planningHandlers.js";
import {
  handleAdminPartnersList,
  handleAdminPartnerSave,
  handleAdminPartnerDelete,
  handleAdminPartnerInteractionAdd,
  handleAdminPartnerInteractionDelete,
} from "../../src/server/partnerHandlers.js";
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
} from "../../src/server/eventPaymentHandlers.js";
import { handleAdminAssistantChat, handleAdminAssistantPreview } from "../../src/server/adminAssistantHandlers.js";
import { getClientIp } from "../../src/server/requestIp.js";

// A single catch-all function for every /api/admin/* route — the Vercel
// Hobby plan caps a deployment at 12 serverless functions, and this project
// already has several other endpoints, so admin actions are dispatched here
// by path instead of getting one file each. Action names are flat single
// segments (e.g. "members-list", not "members/list") because multi-segment
// catch-all paths were observed to never reach this function on this
// project's Vercel routing — only a single path segment after /api/admin/
// actually gets routed here.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Daily Vercel cron (see "crons" in vercel.json) — a GET, unlike every other
  // admin action, and lives here so it doesn't use up the last function slot.
  if ((req.url || "").split("?")[0].replace(/\/+$/, "") === "/api/admin/keepalive") {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }
    const result = await handleKeepAlive(req.headers.authorization);
    res.setHeader("Cache-Control", "no-store");
    res.status(result.status).json(result.body);
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }

  // Parsed straight from the raw URL rather than req.query's dynamic-segment
  // population, which proved unreliable for nested catch-all paths here.
  const path = (req.url || "").split("?")[0];
  const prefix = "/api/admin/";
  const action = path.startsWith(prefix) ? path.slice(prefix.length).replace(/\/+$/, "") : "";
  const body = req.body || {};

  switch (action) {
    case "login": {
      const result = await handleAdminLogin(body, getClientIp(req));
      res.status(result.status).json(result.body);
      return;
    }
    case "change-password": {
      const result = await handleAdminChangePassword(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "family-stats": {
      const result = await handleAdminFamilyStats(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "members-list": {
      const result = await handleAdminMembersList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "members-set-payment-status": {
      const result = await handleAdminSetPaymentStatus(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "members-update": {
      const result = await handleAdminUpdateMember(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "members-delete": {
      const result = await handleAdminDeleteMember(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "members-send-welcome": {
      const result = await handleAdminSendWelcome(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "documents-list": {
      const result = await handleAdminDocumentsList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "documents-add": {
      const result = await handleAdminDocumentAdd(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "documents-remove": {
      const result = await handleAdminDocumentRemove(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-list": {
      const result = await handleAdminWorkshopsList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-add": {
      const result = await handleAdminWorkshopAdd(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-remove": {
      const result = await handleAdminWorkshopRemove(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-update": {
      const result = await handleAdminWorkshopUpdate(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-registration-remove": {
      const result = await handleAdminWorkshopRegistrationRemove(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-guest-remove": {
      const result = await handleAdminWorkshopGuestRemove(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "workshops-registration-update": {
      const result = await handleAdminWorkshopRegistrationUpdate(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-list": {
      const result = await handleAdminSurveysList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-save": {
      const result = await handleAdminSurveySave(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-set-status": {
      const result = await handleAdminSurveySetStatus(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-delete": {
      const result = await handleAdminSurveyDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-results": {
      const result = await handleAdminSurveyResults(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "surveys-announce": {
      const result = await handleAdminSurveyAnnounce(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "messages-list": {
      const result = await handleAdminMessagesList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "messages-send": {
      const result = await handleAdminMessageSend(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "planning-list": {
      const result = await handleAdminPlanningList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "planning-event-save": {
      const result = await handleAdminPlanningEventSave(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "planning-event-delete": {
      const result = await handleAdminPlanningEventDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "planning-task-save": {
      const result = await handleAdminPlanningTaskSave(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "planning-task-delete": {
      const result = await handleAdminPlanningTaskDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "partners-list": {
      const result = await handleAdminPartnersList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "partners-save": {
      const result = await handleAdminPartnerSave(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "partners-delete": {
      const result = await handleAdminPartnerDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "partners-interaction-add": {
      const result = await handleAdminPartnerInteractionAdd(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "partners-interaction-delete": {
      const result = await handleAdminPartnerInteractionDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-list": {
      const result = await handleAdminPaymentsList(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-event-save": {
      const result = await handleAdminPaidEventSave(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-event-delete": {
      const result = await handleAdminPaidEventDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-registration-add": {
      const result = await handleAdminRegistrationAdd(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-registration-update": {
      const result = await handleAdminRegistrationUpdate(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-registration-status": {
      const result = await handleAdminRegistrationSetStatus(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-registration-delete": {
      const result = await handleAdminRegistrationDelete(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-confirm": {
      const result = await handleAdminConfirmPayment(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-resend-receipt": {
      const result = await handleAdminResendReceipt(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "payments-remind": {
      const result = await handleAdminPaymentReminder(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "assistant-chat": {
      const result = await handleAdminAssistantChat(body);
      res.status(result.status).json(result.body);
      return;
    }
    case "assistant-preview": {
      const result = await handleAdminAssistantPreview(body);
      res.status(result.status).json(result.body);
      return;
    }
    default:
      res.status(404).json({ error: "Not Found" });
  }
}
