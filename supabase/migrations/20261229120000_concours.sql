-- ============================================================
-- Studia Academy — calendrier des concours et certifications
--
-- concours               : un concours, une certification ou un programme
--                          (une ligne par session), alimenté par Cléo, l'agent
--                          de veille (API /api/agent/concours), ou par l'équipe.
--                          Une fiche n'apparaît sur le site que si `publie`.
-- concours_inscriptions  : demandes du site (préparation en ligne et/ou
--                          accompagnement à l'inscription au concours).
--
-- RLS activée SANS politique : tout passe par la clé service côté serveur.
-- ============================================================

create table if not exists public.concours (
  id                 uuid primary key default gen_random_uuid(),
  -- Identifiant de Cléo (ex. « CC-009 ») : clé de mise à jour de l'agent.
  ref_agent          text unique,
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  famille            text not null check (famille in (
                       'certification', 'test_langue', 'concours_emploi', 'concours_ecole',
                       'programme_jeunes_pro', 'volontariat', 'competition')),
  zone               text not null check (zone in (
                       'afrique_centrale', 'afrique_ouest', 'europe', 'etats_unis', 'monde')),
  intitule           text not null,
  organisme          text not null,
  resume             text,
  nationalites       text,
  conditions         text,
  epreuves           text,
  inscription_mode   text,
  date_ouverture     date,
  date_limite        date,
  date_epreuve       date,
  -- Ce qui remplace une date absente : « en continu », « attendu en 2027 », etc.
  dates_note         text,
  statut             text not null default 'a_confirmer'
                       check (statut in ('ouvert', 'prevu', 'a_confirmer', 'clos', 'permanent')),
  frais              text,
  pieces             text[] not null default '{}',
  etapes             text[] not null default '{}',
  pieges             text[] not null default '{}',
  url_officielle     text,
  source_secondaire  text,
  fiabilite          text not null default 'officiel' check (fiabilite in ('officiel', 'secondaire')),
  date_verif         date,
  prepa_titre        text,
  prepa_description  text,
  -- Prix TTC de la préparation, fixé par l'équipe (jamais par l'agent).
  prepa_prix_fcfa    integer check (prepa_prix_fcfa is null or prepa_prix_fcfa >= 0),
  priorite           text not null default 'P2' check (priorite in ('P0', 'P1', 'P2', 'P3')),
  notes_internes     text,
  publie             boolean not null default false,
  mis_en_avant       boolean not null default false,
  source             text not null default 'equipe' check (source in ('agent', 'equipe')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists concours_publie_idx on public.concours (publie, date_limite);
create index if not exists concours_zone_idx on public.concours (zone);

create table if not exists public.concours_inscriptions (
  id           uuid primary key default gen_random_uuid(),
  concours_id  uuid not null references public.concours (id) on delete cascade,
  nom          text not null,
  telephone    text not null,
  email        text,
  pays         text,
  niveau       text,
  besoin       text not null check (besoin in ('preparation', 'inscription', 'les_deux')),
  -- Parcours conseillé au moment de la demande (standard, intensif, commando…).
  parcours     text,
  message      text,
  statut       text not null default 'nouvelle' check (statut in (
                 'nouvelle', 'contactee', 'inscrite_prepa', 'dossier_en_cours', 'inscrite_concours', 'abandon')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists concours_inscriptions_concours_idx
  on public.concours_inscriptions (concours_id, created_at desc);
create index if not exists concours_inscriptions_statut_idx
  on public.concours_inscriptions (statut, created_at desc);

alter table public.concours enable row level security;
alter table public.concours_inscriptions enable row level security;
revoke all on public.concours from anon, authenticated;
revoke all on public.concours_inscriptions from anon, authenticated;
