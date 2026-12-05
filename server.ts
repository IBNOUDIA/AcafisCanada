import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import {
  handleMentorRequest,
  handleContactRequest,
  handleMemberRegister,
  handleMemberLogin,
  handleMemberClaimInfo,
  handleMemberClaim,
  handleMemberDocuments,
  handlePublicActivities,
  handleMemberUpdateContact,
  handleMemberChildrenList,
  handleMemberChildAdd,
  handleMemberChildRemove,
  handleMemberChildSportFile,
  handleMemberWorkshopsList,
  handleMemberWorkshopRegister,
  handleMemberWorkshopUnregister,
} from "./src/server/handlers";
import { getClientIp } from "./src/server/requestIp";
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
  handleAdminWorkshopRegistrationUpdate,
} from "./src/server/adminHandlers";
import {
  handleMemberSurveysList,
  handleMemberSurveySubmit,
  handleMemberSurveyResults,
  handleAdminSurveysList,
  handleAdminSurveySave,
  handleAdminSurveySetStatus,
  handleAdminSurveyDelete,
  handleAdminSurveyResults,
  handleAdminSurveyAnnounce,
} from "./src/server/surveyHandlers";
import { handleAdminMessagesList, handleAdminMessageSend } from "./src/server/messageHandlers";
import {
  handleAdminPlanningList,
  handleAdminPlanningEventSave,
  handleAdminPlanningEventDelete,
  handleAdminPlanningTaskSave,
  handleAdminPlanningTaskDelete,
} from "./src/server/planningHandlers";
import {
  handleAdminPartnersList,
  handleAdminPartnerSave,
  handleAdminPartnerDelete,
  handleAdminPartnerInteractionAdd,
  handleAdminPartnerInteractionDelete,
} from "./src/server/partnerHandlers";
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
  handlePublicPaidEvents,
  handlePaidEventRegister,
} from "./src/server/eventPaymentHandlers";
import { handleAdminAssistantChat, handleAdminAssistantPreview } from "./src/server/adminAssistantHandlers";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "5mb" }));

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mentor ACAFIS API endpoint
app.post("/api/mentor", async (req, res) => {
  const result = await handleMentorRequest(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Contact message endpoint
app.post("/api/contact", async (req, res) => {
  const result = await handleContactRequest(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Membership registration endpoint
app.post("/api/members/register", async (req, res) => {
  const result = await handleMemberRegister(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Member login endpoint
app.post("/api/auth/login", async (req, res) => {
  const result = await handleMemberLogin(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/claim/info", async (req, res) => {
  const result = await handleMemberClaimInfo(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/members/claim/confirm", async (req, res) => {
  const result = await handleMemberClaim(req.body);
  res.status(result.status).json(result.body);
});

// Members-only documents endpoint
app.post("/api/members/documents", async (req, res) => {
  const result = await handleMemberDocuments(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/contact", async (req, res) => {
  const result = await handleMemberUpdateContact(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Family census (children under 18) endpoints
app.post("/api/members/children/list", async (req, res) => {
  const result = await handleMemberChildrenList(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/children/add", async (req, res) => {
  const result = await handleMemberChildAdd(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/children/remove", async (req, res) => {
  const result = await handleMemberChildRemove(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/children/sport-file", async (req, res) => {
  const result = await handleMemberChildSportFile(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Public "Prochaines activités" showcase (no login)
app.get("/api/members/workshops/public", async (_req, res) => {
  const result = await handlePublicActivities();
  res.status(result.status).json(result.body);
});

// nTIC workshop sign-up endpoints
app.post("/api/members/workshops/list", async (req, res) => {
  const result = await handleMemberWorkshopsList(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/workshops/register", async (req, res) => {
  const result = await handleMemberWorkshopRegister(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/workshops/unregister", async (req, res) => {
  const result = await handleMemberWorkshopUnregister(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

// Admin dashboard endpoints (Bureau Exécutif access)
app.post("/api/admin/login", async (req, res) => {
  const result = await handleAdminLogin(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/admin/change-password", async (req, res) => {
  const result = await handleAdminChangePassword(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/members-list", async (req, res) => {
  const result = await handleAdminMembersList(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/members-set-payment-status", async (req, res) => {
  const result = await handleAdminSetPaymentStatus(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/members-update", async (req, res) => {
  const result = await handleAdminUpdateMember(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/members-delete", async (req, res) => {
  const result = await handleAdminDeleteMember(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/members-send-welcome", async (req, res) => {
  const result = await handleAdminSendWelcome(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/family-stats", async (req, res) => {
  const result = await handleAdminFamilyStats(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/documents-list", async (req, res) => {
  const result = await handleAdminDocumentsList(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/documents-add", async (req, res) => {
  const result = await handleAdminDocumentAdd(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/documents-remove", async (req, res) => {
  const result = await handleAdminDocumentRemove(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-list", async (req, res) => {
  const result = await handleAdminWorkshopsList(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-add", async (req, res) => {
  const result = await handleAdminWorkshopAdd(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-remove", async (req, res) => {
  const result = await handleAdminWorkshopRemove(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-update", async (req, res) => {
  const result = await handleAdminWorkshopUpdate(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-registration-remove", async (req, res) => {
  const result = await handleAdminWorkshopRegistrationRemove(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/workshops-registration-update", async (req, res) => {
  const result = await handleAdminWorkshopRegistrationUpdate(req.body);
  res.status(result.status).json(result.body);
});

// Surveys (sondages)
app.post("/api/members/surveys/list", async (req, res) => {
  const result = await handleMemberSurveysList(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/surveys/submit", async (req, res) => {
  const result = await handleMemberSurveySubmit(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/members/surveys/results", async (req, res) => {
  const result = await handleMemberSurveyResults(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-list", async (req, res) => {
  const result = await handleAdminSurveysList(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-save", async (req, res) => {
  const result = await handleAdminSurveySave(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-set-status", async (req, res) => {
  const result = await handleAdminSurveySetStatus(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-delete", async (req, res) => {
  const result = await handleAdminSurveyDelete(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-results", async (req, res) => {
  const result = await handleAdminSurveyResults(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/surveys-announce", async (req, res) => {
  const result = await handleAdminSurveyAnnounce(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/messages-list", async (req, res) => {
  const result = await handleAdminMessagesList(req.body);
  res.status(result.status).json(result.body);
});

app.post("/api/admin/messages-send", async (req, res) => {
  const result = await handleAdminMessageSend(req.body);
  res.status(result.status).json(result.body);
});

// Planification (calendrier, réunions, tâches du Bureau)
app.post("/api/admin/planning-list", async (req, res) => {
  const result = await handleAdminPlanningList(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/planning-event-save", async (req, res) => {
  const result = await handleAdminPlanningEventSave(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/planning-event-delete", async (req, res) => {
  const result = await handleAdminPlanningEventDelete(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/planning-task-save", async (req, res) => {
  const result = await handleAdminPlanningTaskSave(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/planning-task-delete", async (req, res) => {
  const result = await handleAdminPlanningTaskDelete(req.body);
  res.status(result.status).json(result.body);
});

// Partenariats (fiches, ententes, historique des échanges)
app.post("/api/admin/partners-list", async (req, res) => {
  const result = await handleAdminPartnersList(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/partners-save", async (req, res) => {
  const result = await handleAdminPartnerSave(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/partners-delete", async (req, res) => {
  const result = await handleAdminPartnerDelete(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/partners-interaction-add", async (req, res) => {
  const result = await handleAdminPartnerInteractionAdd(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/partners-interaction-delete", async (req, res) => {
  const result = await handleAdminPartnerInteractionDelete(req.body);
  res.status(result.status).json(result.body);
});

// Paiements d'événements (Réveillon...) : public, puis onglet Paiements de l'admin
app.get("/api/members/workshops/paid-events", async (_req, res) => {
  const result = await handlePublicPaidEvents();
  res.status(result.status).json(result.body);
});
app.post("/api/members/workshops/paid-event-register", async (req, res) => {
  const result = await handlePaidEventRegister(req.body, getClientIp(req));
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-list", async (req, res) => {
  const result = await handleAdminPaymentsList(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-event-save", async (req, res) => {
  const result = await handleAdminPaidEventSave(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-event-delete", async (req, res) => {
  const result = await handleAdminPaidEventDelete(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-registration-add", async (req, res) => {
  const result = await handleAdminRegistrationAdd(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-registration-update", async (req, res) => {
  const result = await handleAdminRegistrationUpdate(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-registration-status", async (req, res) => {
  const result = await handleAdminRegistrationSetStatus(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-registration-delete", async (req, res) => {
  const result = await handleAdminRegistrationDelete(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-confirm", async (req, res) => {
  const result = await handleAdminConfirmPayment(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-resend-receipt", async (req, res) => {
  const result = await handleAdminResendReceipt(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/payments-remind", async (req, res) => {
  const result = await handleAdminPaymentReminder(req.body);
  res.status(result.status).json(result.body);
});

// Kocc Barma Bureau (assistant IA de l'espace admin)
app.post("/api/admin/assistant-chat", async (req, res) => {
  const result = await handleAdminAssistantChat(req.body);
  res.status(result.status).json(result.body);
});
app.post("/api/admin/assistant-preview", async (req, res) => {
  const result = await handleAdminAssistantPreview(req.body);
  res.status(result.status).json(result.body);
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ACAFIS Canada server running on port ${PORT}`);
  });
}

startServer();
