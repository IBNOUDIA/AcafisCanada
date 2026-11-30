-- Partenaires déjà présentés sur acafis.ca (src/data/acafisData.ts). À exécuter
-- UNE fois dans Supabase -> SQL Editor, après la création des tables.
-- Contacts, ententes et échéances sont à compléter depuis l'onglet Partenariats.
insert into partners (name, category, status, website, description) values
  ('Regroupement Général des Sénégalais du Canada (RGSC)', 'communautaire', 'actif', 'https://rgsc.ca', 'Partenaire fédérateur.'),
  ('Arrondissement de Côte-des-Neiges–Notre-Dame-de-Grâce', 'institution', 'actif', null, 'Partenaire municipal.'),
  ('Afroleck', 'commanditaire', 'actif', 'https://www.afroleck.com', 'Partenaire commanditaire.'),
  ('Coop-ACAFIS', 'communautaire', 'actif', 'https://www.coop-acafis.com', 'Coopérative d''habitat issue de l''ACAFIS (projet Cité-Jardin).');
