// Rôles et droits du Bureau dans l'espace admin. Partagé par le serveur
// (src/server/adminRouter.ts, qui vérifie chaque action) et le tableau de bord
// (onglets affichés). Les valeurs de profil doivent rester identiques à la
// contrainte `check` de admins.profile dans supabase/schema.sql.

// Une permission = un onglet du tableau de bord. « Paramètres » (mot de passe)
// est toujours permis.
export const ADMIN_PERMISSIONS = [
  "members",
  "family",
  "workshops",
  "payments",
  "planning",
  "partners",
  "surveys",
  "messages",
  "documents",
  "assistant",
  "accounts",
  "journal",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PROFILES = ["gestionnaire", "secretariat", "tresorerie", "activites", "communication", "personnalise", "invite"] as const;
export type AdminProfile = (typeof ADMIN_PROFILES)[number];

// Droits de départ de chaque profil (modifiables ensuite compte par compte,
// sauf Gestionnaire qui a toujours tout).
export const PROFILE_PERMISSIONS: Record<AdminProfile, AdminPermission[]> = {
  gestionnaire: [...ADMIN_PERMISSIONS],
  // Kocc Barma (assistant) pour tous : il ne reçoit que les chiffres des onglets du compte.
  secretariat: ["members", "planning", "messages", "surveys", "documents", "assistant"],
  tresorerie: ["members", "payments", "documents", "partners", "assistant"],
  activites: ["workshops", "family", "planning", "assistant"],
  communication: ["messages", "surveys", "partners", "assistant"],
  personnalise: [],
  // Compte invité partagé : tout consulter, rien modifier (lecture seule imposée
  // par le serveur), sans la gestion des comptes ni le journal.
  invite: ADMIN_PERMISSIONS.filter((p) => p !== "accounts" && p !== "journal"),
};

// Le profil invité est en lecture seule : le serveur refuse toute action qui modifie.
export function isReadOnlyProfile(profile: unknown): boolean {
  return profile === "invite";
}

// Postes du Bureau Exécutif et profil proposé pour chacun.
export const BUREAU_POSITIONS: { position: string; profile: AdminProfile }[] = [
  { position: "Président", profile: "gestionnaire" },
  { position: "Adjoint (Vice-président)", profile: "gestionnaire" },
  { position: "Secrétaire général", profile: "gestionnaire" },
  { position: "Secrétaire général adjoint", profile: "secretariat" },
  { position: "Trésorier général", profile: "tresorerie" },
  { position: "Trésorier adjoint", profile: "tresorerie" },
  { position: "Controller", profile: "tresorerie" },
  { position: "Assistant contrôle et support", profile: "tresorerie" },
  { position: "Président Commission organisation", profile: "activites" },
  { position: "Présidente Commission féminine", profile: "activites" },
  { position: "Responsable communication", profile: "communication" },
  { position: "Webmestre", profile: "gestionnaire" },
  { position: "Accès invité (temporaire)", profile: "invite" },
];

export function isAdminProfile(value: unknown): value is AdminProfile {
  return typeof value === "string" && (ADMIN_PROFILES as readonly string[]).includes(value);
}

export function cleanPermissions(value: unknown): AdminPermission[] {
  if (!Array.isArray(value)) return [];
  return ADMIN_PERMISSIONS.filter((p) => value.includes(p));
}

// Droits effectifs : un Gestionnaire a tout, y compris les onglets ajoutés plus tard.
export function effectivePermissions(profile: unknown, permissions: unknown): AdminPermission[] {
  // Base sans la colonne profile (SQL pas encore exécuté) : comportement d'avant, tout est permis.
  if (profile === undefined || profile === null || profile === "gestionnaire") return [...ADMIN_PERMISSIONS];
  return cleanPermissions(permissions);
}

// Permission exigée par chaque action de /api/admin/<action>. null = toute
// personne connectée (mot de passe, profil). Une action absente est refusée.
export function permissionForAction(action: string): AdminPermission | null | undefined {
  if (action === "change-password" || action === "me") return null;
  if (action === "family-stats") return "family";
  const prefix = action.split("-")[0];
  const byPrefix: Record<string, AdminPermission> = {
    members: "members",
    documents: "documents",
    workshops: "workshops",
    payments: "payments",
    planning: "planning",
    partners: "partners",
    surveys: "surveys",
    messages: "messages",
    accounts: "accounts",
    journal: "journal",
    assistant: "assistant",
  };
  return byPrefix[prefix];
}
