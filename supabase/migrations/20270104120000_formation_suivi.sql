-- ============================================================
-- Studia Academy — suivi des progrès après une formation entreprise
--
-- Dans son compte, le participant choisit jusqu'à 3 tâches de son travail
-- et indique le temps qu'elles lui prenaient AVANT la formation. À 1 mois
-- puis à 3 mois, il refait le point sur les MÊMES tâches.
--
-- Ajoute aussi la rubrique « conseils » aux espaces de ressources.
-- RLS activée SANS politique : tout passe par la clé service.
-- Additif et rejouable. Prérequis : 20261225120000_formation_espaces.sql.
-- ============================================================

alter type public.formation_ressource_groupe add value if not exists 'conseils';

create table if not exists public.formation_suivi_taches (
  id            uuid primary key default gen_random_uuid(),
  espace_id     uuid not null references public.formation_espaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  -- 1 à 3 : la contrainte unique borne le nombre de tâches, même avec deux onglets.
  rang          smallint not null check (rang between 1 and 3),
  intitule      text not null check (char_length(intitule) between 3 and 160),
  -- Identifiants de FREQUENCES (src/lib/diagnostic-ia/referentiels.ts).
  frequence     text not null check (frequence in ('plusieurs', 'jour', 'semaine', 'mois')),
  minutes_avant integer not null check (minutes_avant between 1 and 6000),
  created_at    timestamptz not null default now(),
  constraint formation_suivi_taches_rang_key unique (espace_id, user_id, rang)
);

create index if not exists formation_suivi_taches_user_idx
  on public.formation_suivi_taches (user_id);
create index if not exists formation_suivi_taches_created_idx
  on public.formation_suivi_taches (created_at);

create table if not exists public.formation_suivi_points (
  id             uuid primary key default gen_random_uuid(),
  tache_id       uuid not null references public.formation_suivi_taches (id) on delete cascade,
  -- Échéance en jours après la formation (ECHEANCES, src/lib/entreprise/suivi-regles.ts).
  echeance_jours smallint not null check (echeance_jours in (30, 90)),
  minutes        integer not null check (minutes between 1 and 6000),
  usage_ia       text not null check (usage_ia in ('jamais', 'parfois', 'souvent')),
  blocage        text check (char_length(blocage) <= 500),
  updated_at     timestamptz not null default now(),
  constraint formation_suivi_points_echeance_key unique (tache_id, echeance_jours)
);

alter table public.formation_suivi_taches enable row level security;
alter table public.formation_suivi_points enable row level security;
revoke all on public.formation_suivi_taches from anon, authenticated;
revoke all on public.formation_suivi_points from anon, authenticated;
