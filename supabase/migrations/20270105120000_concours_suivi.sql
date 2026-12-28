-- ============================================================
-- Studia Academy — suivi des candidats inscrits à un concours
--
-- 1. concours.date_resultats    : date de publication des résultats (fiche).
-- 2. concours_dossiers          : un dossier par demande suivie (payée, ou ouverte
--                                 par l'équipe). L'étape se déduit des colonnes.
-- 3. concours_dossier_pieces    : pièces demandées, une ligne par pièce.
-- 4. concours_dossier_messages  : messages WhatsApp du suivi. La clé unique
--                                 (dossier, cle) garantit qu'un rappel ne part qu'une fois.
-- 5. Bucket privé concours-dossiers (pièces d'identité, diplômes…).
--
-- RLS activée SANS politique, droits retirés à anon et authenticated : tout passe
-- par la clé service, derrière requireAdmin(), le jeton du dossier ou la clé des agents.
-- Additif et rejouable. Prérequis : 20261231140000_concours_paiement.sql.
-- ============================================================

alter table public.concours add column if not exists date_resultats date;

create table if not exists public.concours_dossiers (
  id                    uuid primary key default gen_random_uuid(),
  inscription_id        uuid not null unique references public.concours_inscriptions (id) on delete cascade,
  -- Secret du lien /concours/suivi/<jeton>.
  jeton                 text not null unique check (jeton ~ '^[A-Za-z0-9_-]{32,64}$'),

  -- Profil déclaré par le candidat, comparé aux conditions du concours par l'équipe.
  date_naissance        date,
  nationalite           text check (char_length(nationalite) <= 80),
  diplome               text check (char_length(diplome) <= 200),
  conditions_lues_le    timestamptz,
  conditions_avis       text not null default 'a_verifier' check (conditions_avis in ('a_verifier', 'ok', 'non_remplies')),
  conditions_note       text check (char_length(conditions_note) <= 500),
  conditions_revue_le   timestamptz,

  -- Accord du candidat pour la conservation de ses pièces.
  consentement_le       timestamptz,

  -- Qui fait l'inscription : le candidat avec le guide, au rendez-vous, ou l'équipe.
  mode_inscription      text check (mode_inscription in ('seul', 'rdv', 'studia')),
  rdv_souhait           text check (char_length(rdv_souhait) <= 200),
  rdv_le                timestamptz,

  inscrit_le            timestamptz,
  numero_dossier        text check (char_length(numero_dossier) <= 80),
  -- Date propre au candidat (tests et certifications sans date commune).
  date_epreuve_perso    date,
  resultat              text check (resultat in ('admis', 'non_admis')),
  clos_le               timestamptz,

  -- Dernières dates annoncées au candidat : {limite, epreuve, resultats}.
  dates_annoncees       jsonb,
  messages_stop         boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

drop trigger if exists concours_dossiers_updated_at on public.concours_dossiers;
create trigger concours_dossiers_updated_at
  before update on public.concours_dossiers
  for each row execute function public.update_updated_at_column();

create table if not exists public.concours_dossier_pieces (
  id              uuid primary key default gen_random_uuid(),
  dossier_id      uuid not null references public.concours_dossiers (id) on delete cascade,
  rang            smallint not null check (rang between 1 and 60),
  intitule        text not null check (char_length(intitule) between 1 and 300),
  statut          text not null default 'a_fournir' check (statut in (
                    'a_fournir', 'recue', 'validee', 'a_refaire', 'sans_objet')),
  chemin          text,
  nom_fichier     text check (char_length(nom_fichier) <= 200),
  -- Envoi autorisé mais pas encore vu dans le bucket.
  chemin_attente  text,
  nom_attente     text check (char_length(nom_attente) <= 200),
  commentaire     text check (char_length(commentaire) <= 300),
  recue_le        timestamptz,
  revue_le        timestamptz,
  constraint concours_dossier_pieces_rang_key unique (dossier_id, rang)
);

create table if not exists public.concours_dossier_messages (
  id           uuid primary key default gen_random_uuid(),
  dossier_id   uuid not null references public.concours_dossiers (id) on delete cascade,
  cle          text not null check (char_length(cle) <= 120),
  texte        text not null check (char_length(texte) between 1 and 4000),
  -- ignore : écarté par l'équipe, ne sera pas reproposé.
  statut       text not null default 'a_valider' check (statut in ('a_valider', 'envoi', 'envoye', 'echec', 'ignore')),
  envoye_le    timestamptz,
  created_at   timestamptz not null default now(),
  constraint concours_dossier_messages_cle_key unique (dossier_id, cle)
);

create index if not exists concours_dossier_messages_attente_idx
  on public.concours_dossier_messages (created_at) where statut in ('a_valider', 'echec');

alter table public.concours_dossiers enable row level security;
alter table public.concours_dossier_pieces enable row level security;
alter table public.concours_dossier_messages enable row level security;
revoke all on public.concours_dossiers from anon, authenticated;
revoke all on public.concours_dossier_pieces from anon, authenticated;
revoke all on public.concours_dossier_messages from anon, authenticated;

-- Envoi par URL signée à usage unique, lecture par URL signée d'une minute.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('concours-dossiers', 'concours-dossiers', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
