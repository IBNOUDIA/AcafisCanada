export const ADMIN_SESSION_KEY = "acafisAdminSession";

export interface AdminSession {
  token: string;
  email: string;
  name: string;
  // Absents d'une session ouverte avant les rôles : rafraîchis par l'action « me ».
  profile?: string;
  permissions?: string[];
  readOnly?: boolean;
}
