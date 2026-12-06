// Contrôles de sécurité du routeur admin unique (src/server/adminRouter.ts) :
// session, droits du profil, lecture seule du compte invité et journal d'activité.
// La base de données est remplacée par des doublures : aucun accès réseau.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminIdentity } from "../src/server/adminHandlers";

const session = vi.hoisted(() => ({ current: null as AdminIdentity | null }));

vi.mock("../src/server/adminHandlers.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/server/adminHandlers")>();
  return {
    ...real,
    verifyAdminSession: vi.fn(async (token: unknown) =>
      token === "jeton-valide" && session.current
        ? { status: 200, admin: session.current }
        : { status: 401, error: "Session requise" }
    ),
  };
});

vi.mock("../src/server/accountHandlers.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/server/accountHandlers")>();
  return { ...real, logAdminActivity: vi.fn(async () => {}) };
});

vi.mock("../src/server/planningHandlers.js", () => ({
  handleAdminPlanningList: vi.fn(async () => ({ status: 200, body: { events: [], tasks: [] } })),
  handleAdminPlanningEventSave: vi.fn(async () => ({ status: 200, body: { id: "evt-1" } })),
  handleAdminPlanningEventDelete: vi.fn(async () => ({ status: 200, body: {} })),
  handleAdminPlanningTaskSave: vi.fn(async () => ({ status: 200, body: {} })),
  handleAdminPlanningTaskDelete: vi.fn(async () => ({ status: 200, body: {} })),
}));

const { runAdminAction } = await import("../src/server/adminRouter");
const { logAdminActivity } = await import("../src/server/accountHandlers.js");
const planning = await import("../src/server/planningHandlers.js");

function asAdmin(profile: string, permissions: AdminIdentity["permissions"], readOnly = false) {
  session.current = { email: "membre@example.org", name: "Membre test", profile, permissions, readOnly };
}

const saveEvent = { token: "jeton-valide", title: "Réunion du Bureau", starts_on: "2026-12-11" };

beforeEach(() => {
  vi.clearAllMocks();
  session.current = null;
});

describe("runAdminAction", () => {
  it("répond 404 à une action inconnue, avant même de vérifier la session", async () => {
    const result = await runAdminAction("planning-drop-all", { token: "jeton-valide" }, "127.0.0.1");
    expect(result.status).toBe(404);
  });

  it("exige une session valide", async () => {
    const result = await runAdminAction("planning-list", { token: "faux" }, "127.0.0.1");
    expect(result.status).toBe(401);
    expect(planning.handleAdminPlanningList).not.toHaveBeenCalled();
  });

  it("refuse un onglet absent des droits du profil", async () => {
    asAdmin("tresorerie", ["members", "payments", "documents", "partners", "assistant"]);
    const result = await runAdminAction("planning-event-save", saveEvent, "127.0.0.1");
    expect(result.status).toBe(403);
    expect(result.body.code).toBe("forbidden");
    expect(planning.handleAdminPlanningEventSave).not.toHaveBeenCalled();
  });

  it("laisse le compte invité consulter, sans rien modifier", async () => {
    asAdmin("invite", ["planning", "assistant"], true);

    const list = await runAdminAction("planning-list", { token: "jeton-valide" }, "127.0.0.1");
    expect(list.status).toBe(200);

    const save = await runAdminAction("planning-event-save", saveEvent, "127.0.0.1");
    expect(save.status).toBe(403);
    expect(save.body.code).toBe("read_only");
    expect(planning.handleAdminPlanningEventSave).not.toHaveBeenCalled();
  });

  it("inscrit au journal une modification réussie, mais pas une simple lecture", async () => {
    asAdmin("activites", ["workshops", "family", "planning", "assistant"]);

    await runAdminAction("planning-list", { token: "jeton-valide" }, "127.0.0.1");
    expect(logAdminActivity).not.toHaveBeenCalled();

    const save = await runAdminAction("planning-event-save", saveEvent, "127.0.0.1");
    expect(save.status).toBe(200);
    expect(logAdminActivity).toHaveBeenCalledTimes(1);
    expect(vi.mocked(logAdminActivity).mock.calls[0][1]).toBe("planning-event-save");
  });
});
