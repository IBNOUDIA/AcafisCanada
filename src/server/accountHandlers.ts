import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import { getSupabaseClient } from "./supabaseClient.js";
import { AdminIdentity, createAdminSession, identityFromRow } from "./adminHandlers.js";
import { getResendClient, EMAIL_FROM } from "./email.js";
import { isValidEmail } from "./validation.js";
import { checkRateLimit, RATE_LIMIT_ERROR } from "./rateLimit.js";
import {
  AdminPermission,
  AdminProfile,
  PROFILE_PERMISSIONS,
  cleanPermissions,
  effectivePermissions,
  isAdminProfile,
} from "../lib/adminRoles.js";

// Comptes du Bureau (invitation, droits, suspension) et journal d'activité.
// Le droit d'appeler ces actions (« accounts », « journal ») est vérifié en
// amont par src/server/adminRouter.ts.

interface HandlerResult<T> {
  status: number;
  body: T;
}

type Row = Record<string, any>;

const SERVER_ERROR = "Erreur serveur, réessayez dans un instant.";
const INVITE_TTL_DAYS = 7;
const INVITE_URL = "https://www.acafis.ca/admin/invitation";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------

export async function logAdminActivity(
  admin: { email: string; name: string } | null,
  action: string,
  target: string | null,
  details: string | null = null
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("admin_activity_log").insert({
    admin_email: admin?.email ?? null,
    admin_name: admin?.name ?? null,
    action,
    target: target ? target.slice(0, 300) : null,
    details: details ? details.slice(0, 1000) : null,
  });
  // Un journal qui échoue (table pas encore créée...) ne bloque jamais l'action.
  if (error) console.error("Admin activity log failed:", error.message);
}

export async function handleJournalList(
  data: { email?: string | null; from?: string | null; to?: string | null; action?: string | null },
  _admin: AdminIdentity
): Promise<HandlerResult<{ entries?: Row[]; error?: string }>> {
  const supabase = getSupabaseClient()!;
  let query = supabase.from("admin_activity_log").select("*").order("created_at", { ascending: false }).limit(500);
  if (data.email) query = query.eq("admin_email", String(data.email).toLowerCase());
  if (data.action) query = query.eq("action", String(data.action));
  // Dates AAAA-MM-JJ, heure de Montréal approximée par UTC-5 : suffisant pour un filtre par jour.
  if (data.from && /^\d{4}-\d{2}-\d{2}$/.test(data.from)) query = query.gte("created_at", `${data.from}T05:00:00Z`);
  if (data.to && /^\d{4}-\d{2}-\d{2}$/.test(data.to)) {
    const next = new Date(`${data.to}T05:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    query = query.lt("created_at", next.toISOString());
  }
  const { data: rows, error } = await query;
  if (error) {
    console.error("Admin journal list failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return {
    status: 200,
    body: {
      entries: (rows || []).map((r: Row) => ({
        id: r.id,
        createdAt: r.created_at,
        adminEmail: r.admin_email,
        adminName: r.admin_name,
        action: r.action,
        target: r.target,
        details: r.details,
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Comptes
// ---------------------------------------------------------------------------

export async function handleAccountsMe(_data: unknown, admin: AdminIdentity): Promise<HandlerResult<AdminIdentity>> {
  return { status: 200, body: admin };
}

export async function handleAccountsList(
  _data: unknown,
  _admin: AdminIdentity
): Promise<HandlerResult<{ accounts?: Row[]; error?: string }>> {
  const supabase = getSupabaseClient()!;
  const [admins, invites] = await Promise.all([
    supabase.from("admins").select("*").order("created_at", { ascending: true }),
    supabase.from("admin_invites").select("admin_email, expires_at, used_at"),
  ]);
  if (admins.error) {
    console.error("Admin accounts list failed:", admins.error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  const inviteRows: Row[] = invites.data || [];
  return {
    status: 200,
    body: {
      accounts: (admins.data || []).map((a: Row) => {
        const mine = inviteRows.filter((i) => i.admin_email === a.email);
        // En attente : invité, mais aucune invitation encore acceptée.
        const pending = mine.length > 0 && !mine.some((i) => i.used_at);
        const lastInvite = mine.map((i) => i.expires_at as string).sort().pop() || null;
        return {
          email: a.email,
          name: a.name,
          position: a.position ?? null,
          profile: a.profile ?? "gestionnaire",
          permissions: effectivePermissions(a.profile, a.permissions),
          isActive: a.is_active !== false,
          createdAt: a.created_at,
          lastLoginAt: a.last_login_at ?? null,
          invitePending: pending,
          inviteExpiresAt: pending ? lastInvite : null,
        };
      }),
    },
  };
}

// Nombre de Gestionnaires actifs, en excluant éventuellement un compte.
async function activeManagers(exceptEmail: string | null): Promise<number> {
  const supabase = getSupabaseClient()!;
  let query = supabase.from("admins").select("email", { count: "exact", head: true }).eq("profile", "gestionnaire").neq("is_active", false);
  if (exceptEmail) query = query.neq("email", exceptEmail);
  const { count } = await query;
  return count || 0;
}

async function sendInvite(email: string, name: string, invitedBy: AdminIdentity): Promise<string | null> {
  const supabase = getSupabaseClient()!;
  const token = randomBytes(32).toString("base64url");
  // Une seule invitation valable à la fois : les anciennes non utilisées sont retirées.
  await supabase.from("admin_invites").delete().eq("admin_email", email).is("used_at", null);
  const { error } = await supabase.from("admin_invites").insert({
    token_hash: hashToken(token),
    admin_email: email,
    expires_at: new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  });
  if (error) {
    console.error("Admin invite insert failed:", error);
    return SERVER_ERROR;
  }

  const resend = getResendClient();
  if (!resend) return "Courriel non configuré (RESEND_API_KEY) : invitation créée mais non envoyée.";
  const link = `${INVITE_URL}?jeton=${token}`;
  try {
    const { error: sendError } = await resend.emails.send({
      from: EMAIL_FROM,
      to: [email],
      replyTo: invitedBy.email,
      subject: "Votre accès à l'espace admin d'ACAFIS Canada",
      text: [
        `Bonjour ${name},`,
        "",
        `${invitedBy.name} vous envoie votre accès à l'espace admin du site d'ACAFIS Canada (tableau de bord du Bureau Exécutif).`,
        "",
        `Choisissez votre mot de passe avec ce lien, valable ${INVITE_TTL_DAYS} jours :`,
        link,
        "",
        "Vous vous connecterez ensuite sur https://www.acafis.ca/admin/connexion avec cette adresse courriel.",
        "",
        "Si vous n'attendiez pas ce message, ignorez-le simplement.",
        "",
        "ACAFIS Canada",
      ].join("\n"),
      html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
  <p>Bonjour ${escapeHtml(name)},</p>
  <p>${escapeHtml(invitedBy.name)} vous envoie votre accès à l'espace admin du site d'ACAFIS Canada (tableau de bord du Bureau Exécutif).</p>
  <p style="margin:24px 0"><a href="${link}" style="background:#065f46;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Choisir mon mot de passe</a></p>
  <p style="font-size:13px;color:#475569">Ce lien est valable ${INVITE_TTL_DAYS} jours. Vous vous connecterez ensuite sur <a href="https://www.acafis.ca/admin/connexion">acafis.ca/admin/connexion</a> avec cette adresse courriel.</p>
  <p style="font-size:13px;color:#475569">Si vous n'attendiez pas ce message, ignorez-le simplement.</p>
</div>`,
    });
    if (sendError) {
      console.error("Admin invite email failed:", sendError);
      return "L'invitation est créée, mais le courriel n'est pas parti. Réessayez « Renvoyer l'invitation ».";
    }
  } catch (sendError) {
    console.error("Admin invite email failed:", sendError);
    return "L'invitation est créée, mais le courriel n'est pas parti. Réessayez « Renvoyer l'invitation ».";
  }
  return null;
}

export interface AccountSaveBody {
  isNew?: boolean;
  email?: string;
  name?: string;
  position?: string | null;
  profile?: string;
  permissions?: string[];
}

export async function handleAccountSave(
  data: AccountSaveBody,
  admin: AdminIdentity
): Promise<HandlerResult<{ success?: boolean; warning?: string; error?: string }>> {
  const email = (data.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) return { status: 400, body: { error: "Adresse courriel invalide." } };
  const name = text(data.name, 120);
  if (!name || name.length < 2) return { status: 400, body: { error: "Nom requis." } };
  if (!isAdminProfile(data.profile)) return { status: 400, body: { error: "Profil invalide." } };
  const profile: AdminProfile = data.profile;
  const permissions: AdminPermission[] =
    profile === "gestionnaire" ? PROFILE_PERMISSIONS.gestionnaire : cleanPermissions(data.permissions);
  if (profile !== "gestionnaire" && permissions.length === 0) {
    return { status: 400, body: { error: "Cochez au moins un onglet." } };
  }

  const supabase = getSupabaseClient()!;
  const { data: existing } = await supabase.from("admins").select("*").eq("email", email).maybeSingle();
  const columns = { name, position: text(data.position, 120), profile, permissions };

  if (data.isNew) {
    if (existing) return { status: 409, body: { error: "Cette adresse a déjà un compte." } };
    // Mot de passe inutilisable tant que l'invitation n'est pas acceptée.
    const placeholder = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    const { error } = await supabase
      .from("admins")
      .insert({ email, password_hash: placeholder, is_active: true, invited_by: admin.email, ...columns });
    if (error) {
      console.error("Admin account insert failed:", error);
      return { status: 500, body: { error: SERVER_ERROR } };
    }
    const warning = await sendInvite(email, name, admin);
    return { status: 200, body: { success: true, warning: warning || undefined } };
  }

  if (!existing) return { status: 404, body: { error: "Compte introuvable." } };
  if ((existing.profile ?? "gestionnaire") === "gestionnaire" && profile !== "gestionnaire" && existing.is_active !== false) {
    if ((await activeManagers(email)) === 0) {
      return { status: 409, body: { error: "Il doit rester au moins un Gestionnaire actif." } };
    }
  }
  const { error } = await supabase.from("admins").update(columns).eq("email", email);
  if (error) {
    console.error("Admin account update failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  return { status: 200, body: { success: true } };
}

export async function handleAccountSetActive(
  data: { email?: string; active?: boolean },
  admin: AdminIdentity
): Promise<HandlerResult<{ success?: boolean; error?: string }>> {
  const email = (data.email || "").trim().toLowerCase();
  const active = data.active === true;
  if (!email) return { status: 400, body: { error: "Compte manquant." } };
  if (!active && email === admin.email) return { status: 409, body: { error: "Vous ne pouvez pas suspendre votre propre accès." } };

  const supabase = getSupabaseClient()!;
  const { data: existing } = await supabase.from("admins").select("*").eq("email", email).maybeSingle();
  if (!existing) return { status: 404, body: { error: "Compte introuvable." } };
  if (!active && (existing.profile ?? "gestionnaire") === "gestionnaire" && (await activeManagers(email)) === 0) {
    return { status: 409, body: { error: "Il doit rester au moins un Gestionnaire actif." } };
  }

  const { error } = await supabase.from("admins").update({ is_active: active }).eq("email", email);
  if (error) {
    console.error("Admin account status failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  // Suspendu : ses sessions ouvertes sont fermées tout de suite.
  if (!active) await supabase.from("admin_sessions").delete().eq("admin_email", email);
  return { status: 200, body: { success: true } };
}

export async function handleAccountInvite(
  data: { email?: string },
  admin: AdminIdentity
): Promise<HandlerResult<{ success?: boolean; warning?: string; error?: string }>> {
  const email = (data.email || "").trim().toLowerCase();
  const supabase = getSupabaseClient()!;
  const { data: existing } = await supabase.from("admins").select("*").eq("email", email).maybeSingle();
  if (!existing) return { status: 404, body: { error: "Compte introuvable." } };
  if (existing.is_active === false) return { status: 409, body: { error: "Réactivez d'abord ce compte." } };
  const warning = await sendInvite(email, existing.name, admin);
  if (warning === SERVER_ERROR) return { status: 500, body: { error: SERVER_ERROR } };
  return { status: 200, body: { success: true, warning: warning || undefined } };
}

// ---------------------------------------------------------------------------
// Invitation (publique : le jeton reçu par courriel tient lieu d'identifiant)
// ---------------------------------------------------------------------------

async function findInvite(token: unknown): Promise<{ invite: Row; admin: Row } | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data: invite } = await supabase.from("admin_invites").select("*").eq("token_hash", hashToken(token)).maybeSingle();
  if (!invite || invite.used_at || new Date(invite.expires_at).getTime() < Date.now()) return null;
  const { data: admin } = await supabase.from("admins").select("*").eq("email", invite.admin_email).maybeSingle();
  if (!admin || admin.is_active === false) return null;
  return { invite, admin };
}

const INVALID_INVITE = "Ce lien d'invitation n'est plus valable. Demandez au Bureau de vous en renvoyer un.";

export async function handleInviteInfo(
  data: { token?: string },
  ip: string
): Promise<HandlerResult<{ name?: string; email?: string; error?: string }>> {
  if (!(await checkRateLimit(ip, { bucket: "admin-invite", limit: 20, windowMinutes: 60 }))) {
    return { status: 429, body: { error: RATE_LIMIT_ERROR } };
  }
  const found = await findInvite(data.token);
  if (!found) return { status: 404, body: { error: INVALID_INVITE } };
  return { status: 200, body: { name: found.admin.name, email: found.admin.email } };
}

export async function handleInviteAccept(
  data: { token?: string; password?: string },
  ip: string
): Promise<HandlerResult<Partial<AdminIdentity> & { token?: string; error?: string }>> {
  if (!(await checkRateLimit(ip, { bucket: "admin-invite", limit: 20, windowMinutes: 60 }))) {
    return { status: 429, body: { error: RATE_LIMIT_ERROR } };
  }
  const password = typeof data.password === "string" ? data.password : "";
  if (password.length < 10 || password.length > 200) {
    return { status: 400, body: { error: "Le mot de passe doit contenir au moins 10 caractères." } };
  }
  const found = await findInvite(data.token);
  if (!found) return { status: 404, body: { error: INVALID_INVITE } };

  const supabase = getSupabaseClient()!;
  // Le jeton est consommé d'abord (condition used_at vide) : deux clics simultanés n'en valident qu'un.
  const { data: consumed } = await supabase
    .from("admin_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", found.invite.token_hash)
    .is("used_at", null)
    .select("token_hash");
  if (!consumed || consumed.length === 0) return { status: 404, body: { error: INVALID_INVITE } };

  const { error } = await supabase
    .from("admins")
    .update({ password_hash: await bcrypt.hash(password, 10) })
    .eq("email", found.admin.email);
  if (error) {
    console.error("Admin invite accept failed:", error);
    return { status: 500, body: { error: SERVER_ERROR } };
  }
  const token = await createAdminSession(found.admin.email);
  if (!token) return { status: 500, body: { error: SERVER_ERROR } };
  return { status: 200, body: { token, ...identityFromRow(found.admin) } };
}
