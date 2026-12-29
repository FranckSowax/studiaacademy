-- ============================================================
-- Concours CAPESA 2027 : fiche corrigée d'après le guide et la brochure du concours.
--
-- Demande de Franck (29/12/2026) : corriger les informations de la page, et garder
-- les contacts des centres d'examen dans l'admin.
--
-- `contacts_internes` : visible seulement dans Admin › Concours. Ne jamais l'ajouter aux
-- colonnes publiques ni à la réponse de l'API agent. Ce dépôt est public : les contacts
-- eux-mêmes ne sont pas écrits ici, ils se collent dans l'admin.
--
-- Rejouable. Ne change ni la publication, ni l'image, ni un prix ou une vidéo déjà saisis.
-- ============================================================

alter table public.concours add column if not exists contacts_internes text;
comment on column public.concours.contacts_internes is 'Contacts des centres d''examen et des organisateurs. Admin seulement, jamais public.';

update public.concours set
  resume = 'Devenir ingénieur statisticien économiste en trois ans : un seul concours de niveau licence pour quatre grandes écoles africaines, à Abidjan, Dakar, Yaoundé et Cotonou, avec un centre d''examen prévu à Libreville.',
  conditions = 'Option Économie : être au moins en troisième année de licence d''économie (année en cours acceptée). Option Mathématiques : licence de mathématiques ou classe préparatoire. Diplôme ITS ou AS, obtenu ou en dernière année : accepté. Être né après le 31/12/2000 ; fonctionnaires et assimilés : né après le 31/12/1986. Trois participations au maximum, les deux options additionnées. L''admission reste soumise à l''obtention du diplôme en cours.',
  epreuves = 'Cinq écrits, sans oral. Option Économie : ordre général (4 h, coef. 15), mathématiques 1 (4 h, coef. 30), économie (4 h, coef. 30), mathématiques 2 (3 h, coef. 20), anglais (1 h, coef. 5). Sous 5 sur 20 en mathématiques 1, les autres copies ne sont pas corrigées. Anglais : 75 questions à choix (20 de vocabulaire, 30 de grammaire, 25 de compréhension), sans point négatif.',
  inscription_mode = 'dossier papier à remettre au centre d''examen, pas d''inscription en ligne',
  dates_note = 'Dossier à remettre au centre au plus tard le 29/01/2027. Écrits les 7 et 8 avril 2027. Jury en juin, lettres d''admission envoyées par courriel début juillet.',
  frais = 'Non précisés dans la brochure : à demander avant de déposer le dossier',
  etapes = array[
    'Vérifier son âge, son diplôme et le nombre de participations déjà utilisées',
    'Télécharger le dossier d''inscription sur le site officiel et choisir son option',
    'Réunir les pièces et faire certifier les copies',
    'Remettre le dossier papier au centre d''examen avant le 29/01/2027 et garder une preuve de dépôt',
    'Attendre la convocation envoyée par le centre avant les épreuves',
    'Composer les 7 et 8 avril 2027',
    'En cas d''admission, renvoyer les documents demandés par l''école d''affectation'
  ]::text[],
  pieges = array[
    'Mathématiques 1 est éliminatoire en option Économie : sous 5 sur 20, vos autres copies ne sont pas corrigées',
    'Le CAPESA ne prend aucun dossier : tout passe par le centre d''examen, et il n''y a pas de centre en France',
    'Trois participations au maximum, les deux options additionnées',
    'En anglais, une réponse fausse ne retire rien : répondre aux 75 questions',
    'La réussite ne donne pas de bourse : la demande se fait à part, auprès de son pays'
  ]::text[],
  prepa_titre = 'Prépa concours CAPESA ISE, option Économie',
  prepa_description = 'Préparation en ligne aux cinq épreuves de l''option Économie : mathématiques 1 et 2, économie, ordre général et anglais. 24 chapitres, démonstrations à bâtir, laboratoires interactifs, copies notées au barème et trois concours blancs. L''option Mathématiques n''est pas couverte. Préparation indépendante, sans lien avec le CAPESA ni les écoles ; aucune admission garantie.',
  prepa_prix_fcfa = coalesce(prepa_prix_fcfa, 50000),
  prepa_video_url = coalesce(nullif(trim(prepa_video_url), ''), 'https://www.studia.academy/concours-videos/prepa-capesa.mp4'),
  date_verif = '2026-12-29',
  updated_at = now()
where slug = 'concours-capesa-ise';
