# Module Paiements — Réveillon et événements payants

Branche : `module-paiements-evenements` (pas encore fusionnée dans `main`).

## Ce qui est fait

- **Page publique `/evenements`** (`src/components/payments/EventsPage.tsx`) : formulaire d'inscription
  (adultes / enfants, total calculé), puis référence et instructions de virement Interac
  (acafisfinance2@gmail.com, question « Pays ? » / Senegal).
  Le tarif membre exige la connexion de l'Espace Membre (courriel + code à 6 chiffres), faite dans la page.
- **Bandeau d'accueil** (`OpenEventsBanner.tsx`) quand un événement est ouvert.
- **Onglet Paiements de l'admin** (`AdminPayments.tsx`) : fiche d'événement (tarifs, capacité, date limite,
  statut), bilan, confirmation de paiement (complet ou partiel), reçu numéroté `REC-<CODE>-001`
  envoyé par courriel et imprimable, rappels, annulation / remboursement, ajout manuel, export CSV.
- **Serveur** : `src/server/eventPaymentHandlers.ts` ; règles pures dans `src/lib/eventPayments.ts`.
  Actions admin `payments-*` dans `api/admin/[...action].ts` et `server.ts`.
  Actions publiques `paid-events` (GET) et `paid-event-register` dans `api/members/workshops/[...action].ts`,
  pour garder libre la 12e fonction Vercel.
- **Base** : tables `paid_events`, `paid_event_registrations` et fonctions `register_for_paid_event`,
  `next_paid_event_receipt`, à la fin de `supabase/schema.sql` (bloc « Paiements d'événements »).

## Reste à faire

1. Amar exécute le bloc SQL « Paiements d'événements » dans Supabase → SQL Editor (requête vide).
2. Fusionner la branche dans `main` après son accord, puis les vérifications habituelles
   (pages en 200, `/page-inexistante` en 404, `payments-list` sans jeton → « Session requise »).
3. Dans Admin → Paiements : créer le Réveillon (pré-rempli : 31 déc. 20 h, date limite 24 déc.),
   saisir les tarifs, le lieu et la capacité, passer le statut à « Ouvert ».
4. Premier essai avec le courriel d'Amar avant d'annoncer la page sur WhatsApp.

## À savoir

- Le reçu précise qu'il n'est pas un reçu officiel pour fins d'impôt.
- Un reçu émis empêche de supprimer l'inscription (on l'annule) ; des paiements reçus empêchent de
  supprimer l'événement (on le passe à « Terminé »).
- Avis de nouvelle inscription : `PAYMENTS_TO_EMAIL`, sinon `MEMBERSHIP_TO_EMAIL`, sinon infos@acafis.ca
  et la trésorerie.
