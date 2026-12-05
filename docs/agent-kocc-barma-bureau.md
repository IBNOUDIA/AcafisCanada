# Kocc Barma Bureau — assistant IA de l'espace admin

Onglet « Kocc Barma » du tableau de bord admin.

## Ce qu'il fait

- Analyse, rapports, procès-verbaux, courriels, lettres, communiqués, demandes de subvention, point hebdo.
- 8 tâches rapides qui préremplissent une demande modifiable (`assistant.task.*` dans translations.ts).
- Option « Utiliser les données du site » : le serveur ajoute une photographie de l'Association en totaux
  (adhésions, familles, activités, événements payants, planification, tâches, partenaires, sondages,
  communications). Bouton « Voir ce que l'IA reçoit » pour la vérifier (sans appel à Gemini).
- Pièce jointe : PDF, image, .txt, .md, .csv (3 Mo max).
- Réponses : copier en texte brut, Word (.doc), .md, imprimer / PDF.
- Recherche Google activée (programmes de subvention, dates officielles).

## Confidentialité (Loi 25)

Aucun nom, courriel, téléphone de membre ni réponse de sondage n'est envoyé à Gemini : seulement des totaux et
des données d'organisation (titres, partenaires, tâches et responsables du Bureau). La conversation reste dans
l'onglet du navigateur (sessionStorage) ; rien n'est stocké côté serveur. Aucune nouvelle table.

## Code

- Serveur : `src/server/adminAssistantHandlers.ts` (actions `assistant-chat`, `assistant-preview`).
- Faits officiels partagés avec Kocc Barma public : `src/server/koccBarmaKnowledge.ts` (à tenir à jour là).
- Règles pures : `src/lib/adminAssistant.ts`. Interface : `src/components/assistant/`.
- Coût : modèle `gemini-3.8-flash`, 40 demandes/heure par admin, 150/jour pour tout le Bureau.

## Pistes pour la suite

- Enregistrer un procès-verbal rédigé directement dans la réunion correspondante (Planification).
- Préremplir un message de l'onglet Communications à partir d'un courriel rédigé.

## Rôles et droits (intégration du 5 déc. 2026)

- Droit « assistant » (onglet Kocc Barma), coché par défaut pour tous les profils ; modifiable compte par compte.
- Actions `assistant-chat` et `assistant-preview` dans `src/server/adminRouter.ts` (routeur unique), jamais inscrites
  au journal : les conversations restent privées.
- Les données du site envoyées à l'IA se limitent aux onglets permis au compte (`buildOrgSnapshot(permissions)`) :
  les sections hors droits sont signalées comme non incluses, sans chiffres.
