-- Programme 2027 de l'Association (proposition du Bureau, réunion de validation
-- du 20 novembre 2026). À exécuter UNE fois dans Supabase -> SQL Editor, après
-- schema.sql. Tous les événements sont au statut 'propose' : le Bureau les confirme depuis l'onglet Planification ;
-- les dates « été » sont à préciser.
insert into planning_events (title, kind, starts_on, status, description) values
  ('Rencontre avec le Mentor Kocc Barma', 'evenement', '2027-01-23', 'propose', 'IA, quiz et orientation. Ajout proposé au programme.'),
  ('Conférence du Ramadan et Ndoggu', 'evenement', '2027-02-27', 'propose', null),
  ('Journée de la famille avec le RGSC (Mois du Sénégal)', 'evenement', '2027-04-17', 'propose', 'Mois du Sénégal du 4 avril au 2 mai. Ajout proposé ; courriel au RGSC à envoyer après accord du Bureau.'),
  ('Assemblée générale et conférence sur l''IA', 'reunion', '2027-05-22', 'propose', null),
  ('BBQ de l''été', 'evenement', '2027-06-26', 'propose', null),
  ('Grande Sortie', 'evenement', '2027-07-31', 'propose', null),
  ('Soccer des ados et pique-nique (Laval / Mercier)', 'evenement', '2027-07-01', 'propose', 'Date à préciser pendant l''été.'),
  ('Soirée de fin d''année', 'evenement', '2027-12-31', 'propose', null);
