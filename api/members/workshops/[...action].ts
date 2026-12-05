import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  handleMemberWorkshopsList,
  handleMemberWorkshopRegister,
  handleMemberWorkshopUnregister,
  handlePublicActivities,
  handleGuestRegister,
} from "../../../src/server/handlers.js";
import { handlePublicPaidEvents, handlePaidEventRegister } from "../../../src/server/eventPaymentHandlers.js";
import { getClientIp } from "../../../src/server/requestIp.js";

// Les inscriptions payantes (Réveillon...) passent aussi par cette fonction,
// pour garder libre la 12e et dernière fonction de l'offre Hobby.

// One catch-all function for /api/members/workshops/* — see api/admin/[...action].ts
// for why (Vercel Hobby plan's 12-function-per-deployment cap).
export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Parsed straight from the raw URL rather than req.query's dynamic-segment
  // population, which proved unreliable for nested catch-all paths here.
  const path = (req.url || "").split("?")[0];
  const prefix = "/api/members/workshops/";
  const action = path.startsWith(prefix) ? path.slice(prefix.length).replace(/\/+$/, "") : "";

  // The public showcase is a plain cacheable GET (no login): Vercel's CDN
  // serves it for 5 minutes, so homepage visits don't each hit the database.
  if (action === "public") {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }
    const result = await handlePublicActivities();
    if (result.status === 200) res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    res.status(result.status).json(result.body);
    return;
  }

  // Événements payants ouverts : courte mise en cache, les places restantes changent.
  if (action === "paid-events") {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method Not Allowed" });
      return;
    }
    const result = await handlePublicPaidEvents();
    if (result.status === 200) res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    res.status(result.status).json(result.body);
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }

  const body = req.body || {};
  const ip = getClientIp(req);

  switch (action) {
    case "paid-event-register": {
      const result = await handlePaidEventRegister(body, ip);
      res.status(result.status).json(result.body);
      return;
    }
    case "guest-register": {
      const result = await handleGuestRegister(body, ip);
      res.status(result.status).json(result.body);
      return;
    }
    case "list": {
      const result = await handleMemberWorkshopsList(body, ip);
      res.status(result.status).json(result.body);
      return;
    }
    case "register": {
      const result = await handleMemberWorkshopRegister(body, ip);
      res.status(result.status).json(result.body);
      return;
    }
    case "unregister": {
      const result = await handleMemberWorkshopUnregister(body, ip);
      res.status(result.status).json(result.body);
      return;
    }
    default:
      res.status(404).json({ error: "Not Found" });
  }
}
