# acafis.ca — instructions pour Claude Code

Site de l'association ACAFIS Canada (www.acafis.ca), maintenu par Amar Dia.
Répondre et écrire en français ; l'interface du site est bilingue FR/EN.

## Stack et structure

- React 19 + TypeScript + Vite + Tailwind 4 ; hébergé sur Vercel (projet `ibnoudias-projects/acafis-canada`, offre Hobby).
- API : fonctions Vercel dans `api/`. L'offre Hobby limite à 12 fonctions : toutes les actions admin passent par
  le catch-all `api/admin/[...action].ts`, avec des noms d'action à **un seul segment** (`planning-list`, pas `planning/list`).
- Actions admin : un seul routeur, `src/server/adminRouter.ts`, utilisé par la fonction Vercel et par `server.ts`
  (Express, en local). Une nouvelle action s'ajoute à `ROUTES` dans ce fichier ; son droit (onglet) vient de
  `permissionForAction` dans `src/lib/adminRoles.ts`. Le routeur vérifie la session et les droits du compte, puis
  note au journal (`admin_activity_log`) toute action qui modifie quelque chose. Les autres routes (`api/members/...`)
  restent à ajouter **aux deux** endroits.
- Base : Supabase (Postgres), accès uniquement par la clé service role côté serveur. RLS activée sur toutes les tables, aucune politique publique.
- Courriels : Resend (`src/server/email.ts`). Assistant Kocc Barma : Gemini (`src/server/handlers.ts`, modèle `gemini-3.8-flash`).
- Limites de requêtes : `checkRateLimit()` dans `src/server/rateLimit.ts` (table `rate_limit_hits`).

## Commandes

- `npm run dev` : serveur local (tsx server.ts).
- `npx tsc --noEmit` : vérification des types (script `lint`). À lancer avant chaque commit.
- `npm test` : tests Vitest (`tests/`, sans réseau ni base : les accès Supabase sont remplacés par des doublures). GitHub Actions (`.github/workflows/ci.yml`) lance types, tests et compilation à chaque push.
- `npx vite build` : compilation. Le build Vercel est défini dans `vercel.json` (`buildCommand`), pas dans `package.json`.
- Statut d'un déploiement : `gh` n'est pas connecté ; utiliser l'API publique
  `https://api.github.com/repos/IBNOUDIA/AcafisCanada/commits/<sha>/status`.

## Ajouter un module admin (modèle : Planification, Partenariats, Sondages)

1. Tables à la fin de `supabase/schema.sql` (idempotent : `create table if not exists`, `enable row level security`).
2. `src/lib/<module>.ts` : types, listes de valeurs (identiques aux `check` SQL) et règles pures, testables avec `npx tsx`.
3. `src/server/<module>Handlers.ts` : chaque handler commence par `verifyAdminSession(data.token)` ; valider et tronquer toutes les entrées.
4. Brancher les actions dans `api/admin/[...action].ts` **et** `server.ts`.
5. `src/components/<module>/Admin<Module>.tsx` + onglet dans `src/components/AdminDashboard.tsx` (type `Tab`, liste des onglets, rendu).
   Un formulaire qui s'ouvre en haut de l'onglet doit faire défiler la page jusqu'à lui (sinon « Modifier » semble inactif).
6. Textes dans `src/i18n/translations.ts` : objet `fr`, puis `en: typeof fr` — chaque clé doit exister dans les deux.

## Routes et pages

- `vercel.json` ne réécrit vers `index.html` que les pages connues ; toute autre adresse renvoie un vrai 404 (`dist/404.html`,
  créé par `scripts/make-404.mjs`). Une nouvelle page doit être ajoutée aux `rewrites` **et** à `scripts/generate-sitemap.ts`.

## Base de données : procédure

- Les tables sont créées **par Amar**, à la main, dans Supabase → SQL Editor (organisation « ACAFIS Canada »,
  projet « IBNOUDIA's Project »), **avant** la fusion du code. Lui fournir uniquement le bloc SQL des nouvelles tables,
  à coller dans une requête **vide** (attention aux anciennes requêtes enregistrées), sans rien surligner.
- Les données de départ vont dans un fichier séparé (`supabase/seed-*.sql`), à exécuter une seule fois.
- Pas de base de test : les 2 projets Supabase gratuits sont pris. Les modules réservés au Bureau sont testés sur le site
  en ligne après fusion. Un module qui envoie des courriels aux membres (Communications) ne doit **pas** être testé ainsi.

## Méthode de travail

- Toujours travailler sur une branche, pousser, attendre la version de test Vercel, puis fusionner dans `main` sur accord d'Amar.
- Les versions de test sont protégées par Vercel (connexion requise) et n'ont **pas** les variables Supabase :
  la connexion y affiche « pas encore configuré ». C'est normal ; ne jamais y copier les clés de production.
- Après chaque mise en ligne, vérifier : pages publiques en 200, `/page-inexistante` en 404, et toute action admin
  sans jeton qui répond « Session requise ».
- Messages de commit en français, terminés par la ligne `Co-Authored-By` demandée par Claude Code.
- Ne jamais committer `.env` ni une clé (Supabase, Resend, Gemini).

## Contexte

- Président d'ACAFIS Canada : Moustapha Sané. Superviseur du stage d'Amar : Oumar Cissé.
- Budget annuel du site : 200 $ CA. Domaine chez Go Get Canada (Namecheap), DNS chez Vercel, courriel Namecheap Private Email.
