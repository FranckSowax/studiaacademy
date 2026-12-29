-- Concours SESAME 2027 : met à jour la page https://www.studia.academy/concours/concours-sesame
-- À coller dans l'éditeur SQL de Supabase (base Studia Academy).
-- Rejouable. Ne change ni la publication, ni l'image, ni les pièces, ni un prix ou une vidéo déjà saisis.
-- À exécuter une fois la vidéo en ligne sur le site (fusion puis redéploiement).
-- Faits relevés le 29/12/2026 sur le site officiel du concours. Aucun contact.

update public.concours set
  resume = 'Un seul concours pour treize écoles de commerce françaises et quinze programmes après le bac, en quatre ou cinq ans. Sept épreuves écrites en une journée, à distance, sur votre ordinateur, puis des oraux.',
  conditions = 'Être en terminale (toute série) ou bachelier non diplômé du supérieur. Avec un bac gabonais, deux voies existent : le concours par Parcoursup, ou la candidature directe auprès de l''école (sauf EM Normandie). Les deux ne se cumulent pas pour une même école.',
  epreuves = 'Écrits à distance : compétences digitales (20 questions, 20 min), enjeux contemporains (40, 30 min), mathématiques (20, 40 min), français (40, 30 min), anglais (40, 30 min), autre langue (40, 30 min), analyse documentaire (20, 2 h). Pas de point négatif ; retour en arrière impossible, sauf en analyse documentaire. Puis oraux selon l''école, à distance possible pour les candidats à l''étranger.',
  inscription_mode = 'en ligne, sur Parcoursup',
  date_resultats = '2027-06-01',
  dates_note = 'Inscription sur Parcoursup du 18/01 au 11/03/2027, confirmation et paiement avant le 01/04. Session préparatoire obligatoire le 13/03. Écrits le 07/04, de 7 h à 15 h 30, heure de Libreville. Admissibilité le 22/04, oraux du 24/04 au 15/05, résultats le 01/06.',
  etapes = array[
    'S''inscrire sur Parcoursup entre le 18/01 et le 11/03/2027 et choisir ses programmes',
    'Passer la session préparatoire obligatoire le samedi 13/03/2027, sur l''ordinateur du concours',
    'Confirmer ses vœux et payer les frais avant le 01/04/2027',
    'Passer les sept écrits à distance le mercredi 07/04/2027',
    'Consulter l''admissibilité le 22/04, puis réserver ses oraux',
    'Passer les oraux entre le 24/04 et le 15/05/2027'
  ]::text[],
  pieges = array[
    'Sans paiement ou sans la session préparatoire du 13/03, pas de convocation aux écrits',
    'Il faut un ordinateur Windows ou macOS avec webcam et micro : tablette, téléphone et Chromebook sont refusés',
    'Prévoyez une connexion de secours : il n''y a pas de session de rattrapage',
    'Une réponse fausse ne retire rien : répondez à toutes les questions',
    'Vérifier avec Campus France Gabon la procédure de visa à suivre',
    'Frais de scolarité des écoles à la charge de l''étudiant'
  ]::text[],
  prepa_titre = 'Prépa concours SESAME, écoles de commerce',
  prepa_description = 'Préparation en ligne aux sept épreuves écrites et aux oraux : 24 chapitres, simulateur sans retour en arrière, dossiers documentaires et trois concours blancs, dont une journée complète. Autre langue couverte : l''espagnol. Préparation indépendante, sans lien avec le concours ni avec les écoles ; aucune admission garantie.',
  prepa_prix_fcfa = coalesce(prepa_prix_fcfa, 50000),
  prepa_video_url = coalesce(nullif(trim(prepa_video_url), ''), 'https://www.studia.academy/concours-videos/prepa-sesame.mp4'),
  date_verif = '2026-12-29',
  updated_at = now()
where slug = 'concours-sesame';

-- Contrôle : une ligne attendue, avec publie = true et un prix et une vidéo.
select slug, publie, prepa_prix_fcfa, prepa_video_url, date_resultats, date_verif from public.concours where slug = 'concours-sesame';
