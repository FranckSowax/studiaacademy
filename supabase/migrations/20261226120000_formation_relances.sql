-- ============================================================
-- Studia Academy — relances après formation
--
-- Une relance = un e-mail envoyé aux participants d'un espace de
-- ressources. Chaque destinataire a un jeton personnel (empreinte
-- SHA-256 seulement) qui ouvre ses ressources et enregistre sa réponse.
-- RLS activée SANS politique : tout passe par la clé service.
-- Prérequis : 20261225120000_formation_espaces.sql.
-- ============================================================

do $$ begin
  create type public.formation_relance_reponse as enum ('fait', 'pas_encore', 'aide');
exception when duplicate_object then null; end $$;

create table if not exists public.formation_relances (
  id         uuid primary key default gen_random_uuid(),
  espace_id  uuid not null references public.formation_espaces (id) on delete cascade,
  -- 1er ou 2e envoi : la contrainte unique empêche deux envois simultanés
  -- (deux onglets, deux admins) de passer tous les deux.
  rang       smallint not null check (rang in (1, 2)),
  objet      text not null,
  message    text not null,
  par        uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint formation_relances_espace_rang_key unique (espace_id, rang)
);

create index if not exists formation_relances_espace_idx
  on public.formation_relances (espace_id, created_at desc);
create index if not exists formation_relances_par_idx
  on public.formation_relances (par);

create table if not exists public.formation_relance_destinataires (
  id                uuid primary key default gen_random_uuid(),
  relance_id        uuid not null references public.formation_relances (id) on delete cascade,
  participant_cle   text not null,
  prenom            text,
  email             text not null,
  jeton_empreinte   text not null unique,
  envoye            boolean not null default false,
  reponse           public.formation_relance_reponse,
  repondu_le        timestamptz,
  tache             text,
  temps_avant_min   integer,
  temps_apres_min   integer,
  question_clinique text,
  -- Date de l'alerte « aide » envoyée au responsable : une seule par personne.
  aide_signalee_le  timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists formation_relance_destinataires_relance_idx
  on public.formation_relance_destinataires (relance_id);
create index if not exists formation_relance_destinataires_created_idx
  on public.formation_relance_destinataires (created_at);

-- Une adresse présente ici ne reçoit plus aucune relance.
create table if not exists public.formation_desinscriptions (
  email      text primary key,
  created_at timestamptz not null default now()
);

alter table public.formation_relances enable row level security;
alter table public.formation_relance_destinataires enable row level security;
alter table public.formation_desinscriptions enable row level security;
revoke all on public.formation_relances from anon, authenticated;
revoke all on public.formation_relance_destinataires from anon, authenticated;
revoke all on public.formation_desinscriptions from anon, authenticated;
