# ACAFIS Canada — acafis.ca

[![CI](https://github.com/IBNOUDIA/AcafisCanada/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/IBNOUDIA/AcafisCanada/actions/workflows/ci.yml)

Plateforme bilingue (français, anglais) d'ACAFIS Canada (Association Communautaire d'Aide aux Familles Immigrantes Sénégalaises) : site public, espace membre, inscriptions et paiements des événements, administration du Bureau avec rôles et droits, et assistants IA (Kocc Barma).

Site en ligne : [www.acafis.ca](https://www.acafis.ca)

## Pile technique

React 19, TypeScript, Vite, Tailwind CSS 4 · Supabase (PostgreSQL) · fonctions Vercel · Resend (courriels) · Gemini (assistants IA)

## Qualité

À chaque push et à chaque pull request, [GitHub Actions](.github/workflows/ci.yml) :

1. vérifie les types (`npm run lint`) ;
2. lance les tests unitaires Vitest (`npm test`) : calculs de paiement, rôles et droits, contrôles d'accès du routeur admin ;
3. compile le site (`npm run build`) ;
4. lance les tests de bout en bout Playwright (`npm run test:e2e`) : parcours d'inscription au Réveillon dans un vrai navigateur, avec une API simulée.

Les tests n'utilisent ni la vraie base ni l'envoi de courriels.

## Développement local

```bash
npm install
npm run dev        # serveur local (nécessite un fichier .env, jamais versionné)
npm test           # tests unitaires
npm run test:e2e   # tests Playwright (PW_CHANNEL=msedge pour utiliser Edge)
```
