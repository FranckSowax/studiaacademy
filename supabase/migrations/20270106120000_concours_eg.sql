-- ============================================================
-- Concours commun EG@ 2027 (Euro Graduation Access) : fiche publiée.
--
-- Faits relevés le 28/12/2026 sur le site officiel et dans le règlement 2027.
-- Demande de Franck (28/12/2026) : publier la fiche sur l'exemple des autres
-- concours, avec le logo du concours.
--
-- Logo : fichier du dépôt (public/logos-concours), copie de image_origine.
-- Rejouable : crée la fiche, ou complète le brouillon déposé par la veille (même
-- ref_agent). Une fiche déjà publiée n'est jamais modifiée. Le prix saisi par
-- l'équipe est gardé.
-- ============================================================

-- Même colonne que 20270105120000_concours_suivi.sql : sans effet si elle existe déjà.
alter table public.concours add column if not exists date_resultats date;

insert into public.concours as c (
  ref_agent, slug, famille, zone, intitule, organisme, resume, nationalites, conditions, epreuves,
  inscription_mode, date_ouverture, date_limite, date_epreuve, date_resultats, dates_note, statut, frais,
  pieces, etapes, pieges, url_officielle, source_secondaire, fiabilite, date_verif,
  prepa_titre, prepa_description, priorite, prepa_prix_fcfa, notes_internes,
  image_url, image_type, image_origine, image_page, publie, mis_en_avant, source
) values (
  'CC-025',
  'concours-eg-ecoles-ingenieurs',
  'concours_ecole',
  'europe',
  'Concours commun EG@ 2027 – écoles d''ingénieurs françaises',
  'Euro Graduation Access (EG@)',
  'Un seul concours pour douze écoles d''ingénieurs en France : CESI, EFREI Paris, ESA, ISMANS, ISTOM, ENSIM, ESGT, EBI, ESB, Geodata Paris, EIVP et ITECH Lyon. 180 places annoncées, écrit dans un centre à Libreville, puis oral à distance.',
  'Toutes, pour les étudiants inscrits dans le supérieur et résidant hors de France',
  'Deuxième année d''études supérieures au minimum, L2 et L3 scientifiques prioritaires ; 25 ans au plus au 31/12/2027 (né en 2002 ou après) ; deux participations au maximum ; trois écoles au choix',
  'Écrit : mathématiques, physique et informatique (QCM de 1 h 30 chacun), français et anglais (QCM de 1 h chacun, note éliminatoire en anglais). Biologie-chimie pour EBI, ESA, ISTOM et ITECH ; chimie approfondie pour ITECH. Puis oral à distance de 20 à 30 minutes.',
  'En ligne, sur le site officiel du concours',
  null,
  '2027-04-17',
  '2027-04-24',
  '2027-06-15',
  'Préinscription jusqu''au 10/04/2027, dossier jusqu''au 17/04 à minuit. Admissibilité au plus tard le 30/04. Oraux du 03/05 au 04/06.',
  'ouvert',
  '50 000 FCFA au centre d''examen de Libreville, après validation du dossier',
  array[
    'Numéro Études en France (numéro CEF)',
    'Copie certifiée conforme de la carte d''identité ou du passeport',
    'CV à jour',
    'Lettre de recommandation signée d''un professeur ou d''un tuteur de stage, avec son adresse mail (non manuscrite)',
    'Une lettre de motivation par école choisie, trois au maximum (non manuscrite)',
    'Relevé de notes du baccalauréat, copie certifiée conforme',
    'Relevés de notes post-bac, copies certifiées conformes',
    'Certificat de scolarité le plus récent, copie certifiée conforme'
  ]::text[],
  array[
    'Créer son compte sur le site Études en France et noter son numéro CEF',
    'Se préinscrire sur le site officiel du concours avant le 10/04/2027',
    'Compléter le dossier : vœux, centre d''examen, parcours et pièces',
    'Valider le dossier avant le 17/04/2027 à minuit ; réponse sous 72 heures environ',
    'Payer les frais au centre après la validation, au plus tard le premier jour des épreuves',
    'Passer les écrits le samedi 24/04/2027 à l''Université Bisségué, PK8, Libreville'
  ]::text[],
  array[
    'Un dossier incomplet à la date limite est rejeté : demandez tôt la lettre de recommandation et les copies certifiées',
    'Les vœux sont définitifs dès que le dossier est validé',
    'L''absence à une épreuve élimine',
    'La scolarité est payante et à la charge de l''étudiant : de 701 € à 9 800 € par an selon l''école',
    'La réussite au concours ne garantit ni bourse ni visa'
  ]::text[],
  'https://www.euro-graduation-access.org/concours/sinscrire/',
  null,
  'officiel',
  '2026-12-28',
  'Prépa concours EG@ – écoles d''ingénieurs',
  'Préparation en ligne aux cinq épreuves communes : maths, physique, informatique, français et anglais. 24 chapitres, laboratoires interactifs, trois concours blancs chronométrés avec points négatifs, dossier et oral. Biologie-chimie et chimie approfondie non comprises. Préparation indépendante, sans lien avec l''organisateur ni les écoles ; aucune admission garantie.',
  'P0',
  50000,
  'Inscriptions conseillées : Standard jusqu''au 30/01/2027, Intensif jusqu''au 13/03, Commando ensuite. Coefficients non trouvés. Page et règlement à relire le 01/02/2027. Accord d''EG@ sur l''usage du logo non demandé à ce jour.',
  '/logos-concours/eg-euro-graduation-access.jpg',
  'logo',
  'https://www.euro-graduation-access.org/wp-content/uploads/2026/12/ega.jpg',
  'https://www.euro-graduation-access.org/',
  true,
  true,
  'equipe'
)
on conflict (ref_agent) do update set
  slug = excluded.slug, famille = excluded.famille, zone = excluded.zone, intitule = excluded.intitule,
  organisme = excluded.organisme, resume = excluded.resume, nationalites = excluded.nationalites,
  conditions = excluded.conditions, epreuves = excluded.epreuves, inscription_mode = excluded.inscription_mode,
  date_limite = excluded.date_limite, date_epreuve = excluded.date_epreuve, date_resultats = excluded.date_resultats,
  dates_note = excluded.dates_note, statut = excluded.statut, frais = excluded.frais,
  pieces = excluded.pieces, etapes = excluded.etapes, pieges = excluded.pieges,
  url_officielle = excluded.url_officielle, fiabilite = excluded.fiabilite, date_verif = excluded.date_verif,
  prepa_titre = excluded.prepa_titre, prepa_description = excluded.prepa_description, priorite = excluded.priorite,
  prepa_prix_fcfa = coalesce(c.prepa_prix_fcfa, excluded.prepa_prix_fcfa),
  notes_internes = excluded.notes_internes,
  image_url = coalesce(c.image_url, excluded.image_url),
  image_type = case when c.image_url is null then excluded.image_type else c.image_type end,
  image_origine = case when c.image_url is null then excluded.image_origine else c.image_origine end,
  image_page = case when c.image_url is null then excluded.image_page else c.image_page end,
  publie = true, mis_en_avant = true, updated_at = now()
where c.publie = false;
