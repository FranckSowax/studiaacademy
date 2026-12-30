-- ============================================================
-- Fiches concours : offre « aide à l'inscription seulement », et trois fiches qui l'utilisent
-- (stage UNOPS Dakar, bourses Queen Elizabeth Commonwealth, masters CMU-Africa).
--
-- À appliquer APRÈS la mise en ligne du code : l'ancien code ne connaît pas la famille « stage ».
-- Rejouable. Contient aussi la contrainte de 20270112120000_concours_stage.sql : l'ordre des deux est libre.
-- Faits relevés le 30/12/2026 sur les pages officielles.
-- ============================================================

begin;

alter table public.concours add column if not exists offre text not null default 'preparation';
alter table public.concours drop constraint if exists concours_offre_check;
alter table public.concours add constraint concours_offre_check check (offre in ('preparation', 'inscription_seule'));
comment on column public.concours.offre is
  'Ce que Studia propose : « preparation » (avec aide à l''inscription) ou « inscription_seule » (aucune préparation, bouton masqué).';

alter table public.concours drop constraint if exists concours_famille_check;
alter table public.concours add constraint concours_famille_check check (famille in (
  'certification', 'test_langue', 'concours_emploi', 'concours_ecole',
  'programme_jeunes_pro', 'volontariat', 'competition', 'recrutement', 'bourse', 'stage'));

-- Brouillon déjà déposé par Cléo : on le reprend au lieu de créer un doublon.
-- Une fiche publiée garde son adresse.
update public.concours c set slug = v.slug
from (values
  ('stage-unops-dakar', '%careers.unops.org%/5631%'),
  ('bourse-queen-elizabeth-commonwealth', '%acu.ac.uk%queen-elizabeth-commonwealth-scholarships%'),
  ('masters-cmu-africa', '%africa.engineering.cmu.edu%')
) as v(slug, adresse)
where c.id = (
    select x.id from public.concours x
    where not x.publie and x.url_officielle ilike v.adresse
    order by x.created_at limit 1)
  and not exists (select 1 from public.concours y where y.slug = v.slug);

insert into public.concours as c (
  slug, famille, zone, offre, intitule, organisme, resume, nationalites, conditions, epreuves, inscription_mode,
  date_ouverture, date_limite, date_epreuve, dates_note, statut, frais, pieces, etapes, pieges,
  url_officielle, fiabilite, date_verif, priorite, notes_internes, publie, source
) values
(
  'stage-unops-dakar', 'stage', 'afrique_ouest', 'inscription_seule',
  'Stage UNOPS à Dakar : appui à la gestion de programmes',
  'UNOPS (Bureau des Nations unies pour les services d''appui aux projets)',
  'Un an de stage au bureau de gestion de programmes de l''UNOPS à Dakar : suivi-évaluation, qualité des données, tableaux de bord et rapports. Aucune expérience exigée. Français et anglais courants obligatoires.',
  'L''annonce n''indique aucune restriction de nationalité.',
  'Licence obtenue, ou inscription dans un programme de niveau master, ou fin de ces études depuis moins de trois ans au début du stage. Français et anglais courants, tous les deux obligatoires. Études en données ou en informatique, Google Workspace, BigQuery, Python et suivi-évaluation appréciés, sans être exigés.',
  'Présélection sur dossier, puis évaluation des seuls candidats retenus : en général un test écrit, une étude de cas ou une présentation, puis un entretien fondé sur les compétences. L''annonce ne précise pas le format retenu pour ce stage. Références et antécédents vérifiés à la fin.',
  'En ligne, sur le portail Careers de l''UNOPS (offre 5631)',
  '2026-12-24', '2027-01-07', null,
  'Clôture le 7 janvier 2027 avant minuit, heure de Copenhague (la même qu''à Libreville). Aucun retard accepté.',
  case when current_date > date '2027-01-07' then 'clos' else 'ouvert' end,
  'Gratuit : l''UNOPS ne demande jamais de paiement',
  array[
    'CV à jour, en anglais de préférence',
    'Lettre de motivation d''une page (facultative, mais fortement recommandée)',
    'Diplôme de licence, ou attestation d''inscription en master',
    'Réponses aux questions de l''offre'
  ]::text[],
  array[
    'Vérifier que l''on remplit les critères obligatoires : diplôme et deux langues',
    'Créer son compte sur le portail Careers de l''UNOPS',
    'Ouvrir l''offre 5631 et cliquer sur « Apply »',
    'Compléter le profil : études, expériences, langues',
    'Répondre aux questions propres à l''offre',
    'Joindre le CV et la lettre, relire, puis envoyer avant le 6 janvier par prudence'
  ]::text[],
  array[
    'Il reste peu de jours : ne pas attendre le dernier soir',
    'Ne pas recopier les missions de l''annonce dans son profil : donner ses propres exemples',
    'Les candidats internes ou déjà validés par l''UNOPS sont examinés en priorité',
    'L''annonce ne donne ni indemnité ni date de début : prévoir le coût de la vie à Dakar',
    'Aucune réponse n''est envoyée aux candidats non présélectionnés'
  ]::text[],
  'https://careers.unops.org/careersmarketplace/JobDetail/Programme-Management-Support-Intern/5631',
  'officiel', '2026-12-30', 'P0',
  'Aide à l''inscription seule (Franck, 30/12/2026) : aucun cours à produire. À retirer du site après le 7/01/2027.',
  true, 'equipe'
),
(
  'bourse-queen-elizabeth-commonwealth', 'bourse', 'monde', 'inscription_seule',
  'Bourses Queen Elizabeth Commonwealth 2027 (master)',
  'Association of Commonwealth Universities (ACU)',
  'Bourse complète pour un master de deux ans au plus dans un autre pays du Commonwealth : scolarité, allocation mensuelle, vols aller-retour et aide à l''arrivée. Le Gabon est membre du Commonwealth. Aucune limite d''âge.',
  'Citoyens d''un pays du Commonwealth, dont le Gabon et le Cameroun, et réfugiés dans l''un de ces pays',
  'Licence déjà obtenue, avec un niveau équivalent à la mention britannique « 2:1 ». Master à temps plein, sur place, dans un autre pays que le sien et choisi dans la liste officielle. Pays d''accueil de ce cycle : Eswatini, Ghana, Jamaïque, Kenya, Lesotho, Ouganda et Sri Lanka.',
  'Sélection sur dossier, avec trois textes à rédiger en anglais : projet d''études (200 à 400 mots), impact sur le développement (300 à 500 mots) et réseaux (200 à 400 mots), plus une réponse courte sur les objectifs de développement durable.',
  'En ligne, sur le portail myACU',
  '2026-11-26', '2027-01-13', null,
  'Clôture le 13 janvier 2027 à 15 h UTC, soit 16 h à Libreville. Résultats en juillet. Second cycle annoncé du 3 mars au 27 avril 2027.',
  case when current_date > date '2027-01-13' then 'clos' else 'ouvert' end,
  'Aucun frais annoncé pour la bourse ; certaines universités facturent leur propre dossier d''admission',
  array[
    'Relevés de notes complets, en anglais',
    'Diplôme de licence, en anglais',
    'Deux lettres de référence en anglais, dont une universitaire si possible',
    'Passeport, ou carte d''identité nationale',
    'Les trois textes en anglais',
    'Résultat d''un test d''anglais, si l''université choisie le demande'
  ]::text[],
  array[
    'Choisir un master de la liste officielle et lire les conditions de l''université',
    'Demander à son université comment sa licence se compare à un « 2:1 » britannique',
    'Demander les deux références et faire traduire les pièces en anglais',
    'Déposer aussi la demande d''admission à l''université, avant la bourse quand elle l''exige',
    'Créer son compte myACU et remplir le formulaire',
    'Rédiger soi-même les trois textes, pour ce master et cette université précisément',
    'Relire, car rien n''est modifiable après l''envoi, puis envoyer avant 16 h à Libreville'
  ]::text[],
  array[
    'La bourse et l''admission à l''université sont deux dossiers séparés',
    'Aucune modification et aucun ajout de pièce après l''envoi',
    'Un même texte recopié pour plusieurs universités élimine le dossier, comme le plagiat',
    'L''intelligence artificielle peut aider à clarifier ses idées, pas à écrire le dossier',
    'Une seule candidature par université',
    'De faux organismes de bourses du Commonwealth existent : n''utiliser que le site de l''ACU'
  ]::text[],
  'https://www.acu.ac.uk/funding-opportunities/for-students/scholarships/queen-elizabeth-commonwealth-scholarships/',
  'officiel', '2026-12-30', 'P0',
  'Aide à l''inscription seule (Franck, 30/12/2026) : aucun cours à produire. Après le 13/01 : passer aux dates du second cycle (3 mars au 27 avril 2027) et relire la liste des masters.',
  true, 'equipe'
),
(
  'masters-cmu-africa', 'concours_ecole', 'monde', 'inscription_seule',
  'Masters CMU-Africa à Kigali, rentrée 2027',
  'Carnegie Mellon University Africa',
  'Trois masters de Carnegie Mellon suivis au Rwanda : technologies de l''information (MSIT), génie électrique et informatique (MS ECE), ingénierie et intelligence artificielle (MS EAI). Candidature gratuite. Un score d''anglais valide est obligatoire dès l''envoi.',
  'Ouvert à toutes les nationalités ; coût réduit pour les citoyens de pays africains',
  'Licence en trois ou quatre ans, obtenue ou en dernière année avec au moins les trois quarts du programme validés. Bon niveau en programmation et en anglais. Score recommandé : TOEFL 81, IELTS 6,5 ou Duolingo 120.',
  'Trois rédactions de 300 mots au plus (une quatrième facultative) et une vidéo en anglais : question au hasard, 30 secondes de préparation, 3 minutes de réponse, un seul essai. Après l''envoi, un test technique d''une heure en ligne : analyse, calcul et logique de programmation. Pas de GRE.',
  'En ligne, sur le portail de candidature de CMU-Africa',
  '2026-10-01', '2027-01-15', null,
  'Depuis le 15 décembre, un dossier n''est étudié que s''il est envoyé avec un score Duolingo, TOEFL ou IELTS valide. Décisions en avril et mai, rentrée en septembre 2027.',
  case when current_date > date '2027-01-15' then 'clos' else 'ouvert' end,
  'Candidature gratuite. Études : 16 000 dollars par an pour les citoyens de pays africains, hors vie sur place',
  array[
    'Relevés de notes, avec le barème qui explique les notes (un seul PDF)',
    'CV en PDF, deux pages au plus',
    'Score valide Duolingo, TOEFL ou IELTS',
    'Noms, titres et e-mails de trois personnes qui vous recommandent',
    'Carte d''identité nationale ou passeport',
    'Trois rédactions en anglais, de 300 mots au plus'
  ]::text[],
  array[
    'Passer tout de suite un test d''anglais : le Duolingo se passe en ligne, résultat certifié sous 48 heures',
    'Choisir un des trois masters',
    'Prévenir les trois personnes qui vous recommandent',
    'Créer son compte sur le portail et remplir le dossier',
    'Rédiger soi-même les trois textes',
    'Enregistrer la vidéo avec Chrome ou Firefox, dans un endroit calme et avec une bonne connexion',
    'Envoyer avant le 15 janvier avec le score d''anglais',
    'Passer le test technique reçu par e-mail, puis remplir la demande d''aide financière'
  ]::text[],
  array[
    'Sans score d''anglais valide, le dossier n''est plus étudié depuis le 15 décembre',
    'L''école ne paie plus le test Duolingo pour les dossiers envoyés après le 15 décembre',
    'La vidéo ne peut pas être refaite',
    'L''aide financière se demande à part, et l''admission ne la garantit pas',
    'Le plagiat élimine le dossier'
  ]::text[],
  'https://www.africa.engineering.cmu.edu/admissions/how-to-apply/index.html',
  'officiel', '2026-12-30', 'P0',
  'Aide à l''inscription seule (Franck, 30/12/2026) : aucun cours à produire. Après le 15/01/2027 : prochaine ouverture probable en octobre 2027.',
  true, 'equipe'
)
on conflict (slug) do update set
  famille = excluded.famille,
  zone = excluded.zone,
  offre = excluded.offre,
  intitule = excluded.intitule,
  organisme = excluded.organisme,
  resume = excluded.resume,
  nationalites = excluded.nationalites,
  conditions = excluded.conditions,
  epreuves = excluded.epreuves,
  inscription_mode = excluded.inscription_mode,
  date_ouverture = excluded.date_ouverture,
  date_limite = excluded.date_limite,
  date_epreuve = excluded.date_epreuve,
  dates_note = excluded.dates_note,
  statut = excluded.statut,
  frais = excluded.frais,
  pieces = excluded.pieces,
  etapes = excluded.etapes,
  pieges = excluded.pieges,
  url_officielle = excluded.url_officielle,
  fiabilite = excluded.fiabilite,
  date_verif = excluded.date_verif,
  priorite = excluded.priorite,
  notes_internes = excluded.notes_internes,
  publie = excluded.publie,
  updated_at = now();

commit;

-- Vérification : trois lignes attendues, publiées, en « inscription_seule ».
select slug, famille, offre, date_limite, publie from public.concours where offre = 'inscription_seule' order by date_limite;
