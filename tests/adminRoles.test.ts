// Rôles et droits de l'espace admin : quel profil voit quel onglet, et quel
// droit exige chaque action de /api/admin/<action>.
import { describe, expect, it } from "vitest";
import {
  ADMIN_PERMISSIONS,
  PROFILE_PERMISSIONS,
  cleanPermissions,
  effectivePermissions,
  isReadOnlyProfile,
  permissionForAction,
} from "../src/lib/adminRoles";

describe("effectivePermissions", () => {
  it("donne tout au Gestionnaire, même des droits enregistrés vides", () => {
    expect(effectivePermissions("gestionnaire", [])).toEqual([...ADMIN_PERMISSIONS]);
  });

  it("garde le comportement d'avant la migration (pas de colonne profile)", () => {
    expect(effectivePermissions(undefined, undefined)).toEqual([...ADMIN_PERMISSIONS]);
    expect(effectivePermissions(null, null)).toEqual([...ADMIN_PERMISSIONS]);
  });

  it("ne garde que les droits connus des autres profils", () => {
    expect(effectivePermissions("tresorerie", ["payments", "pirate", "members"])).toEqual(["members", "payments"]);
    expect(cleanPermissions("payments")).toEqual([]);
  });
});

describe("profils prédéfinis", () => {
  it("donne Kocc Barma (assistant) à tous les profils sauf Personnalisé", () => {
    for (const [profile, permissions] of Object.entries(PROFILE_PERMISSIONS)) {
      if (profile === "personnalise") continue;
      expect(permissions, profile).toContain("assistant");
    }
  });

  it("ne donne ni les comptes ni le journal au profil invité, en lecture seule", () => {
    expect(PROFILE_PERMISSIONS.invite).not.toContain("accounts");
    expect(PROFILE_PERMISSIONS.invite).not.toContain("journal");
    expect(isReadOnlyProfile("invite")).toBe(true);
    expect(isReadOnlyProfile("tresorerie")).toBe(false);
  });
});

describe("permissionForAction", () => {
  it("associe chaque action à l'onglet de son préfixe", () => {
    expect(permissionForAction("payments-confirm")).toBe("payments");
    expect(permissionForAction("planning-event-save")).toBe("planning");
    expect(permissionForAction("accounts-invite")).toBe("accounts");
    expect(permissionForAction("family-stats")).toBe("family");
  });

  it("laisse le mot de passe et le profil à toute personne connectée", () => {
    expect(permissionForAction("change-password")).toBeNull();
    expect(permissionForAction("me")).toBeNull();
  });

  it("refuse une action inconnue (undefined)", () => {
    expect(permissionForAction("drop-database")).toBeUndefined();
  });
});
