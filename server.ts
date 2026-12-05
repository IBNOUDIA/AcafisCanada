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
  handleMemberSurveysList,
  handleMemberSurveySubmit,
  handleMemberSurveyResults,
} from "./src/server/surveyHandlers";
import { handlePublicPaidEvents, handlePaidEventRegister } from "./src/server/eventPaymentHandlers";
import { runAdminAction } from "./src/server/adminRouter";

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

// Espace admin : toutes les actions passent par le même routeur que sur Vercel
// (droits du compte et journal d'activité : src/server/adminRouter.ts).
app.post("/api/admin/:action", async (req, res) => {
  const result = await runAdminAction(req.params.action, req.body, getClientIp(req));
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

// Paiements d'événements (Réveillon...) : public, puis onglet Paiements de l'admin
app.get("/api/members/workshops/paid-events", async (_req, res) => {
  const result = await handlePublicPaidEvents();
  res.status(result.status).json(result.body);
});
app.post("/api/members/workshops/paid-event-register", async (req, res) => {
  const result = await handlePaidEventRegister(req.body, getClientIp(req));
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
