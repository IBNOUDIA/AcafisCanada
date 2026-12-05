import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleKeepAlive } from "../../src/server/adminHandlers.js";
import { runAdminAction } from "../../src/server/adminRouter.js";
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

  // Droits du compte, exécution et journal : src/server/adminRouter.ts
  const result = await runAdminAction(action, body, getClientIp(req));
  res.status(result.status).json(result.body);
}
