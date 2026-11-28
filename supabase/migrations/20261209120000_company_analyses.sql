-- ============================================================
-- Studia Academy — analyses des sessions d'une entreprise
--
-- L'analyse des sessions passées est faite par un modèle de langage
-- (OpenRouter), avec un repli par règles. Chaque analyse est conservée :
-- synthèse pour la direction, points forts, axes de progrès. Les
-- formations proposées vont dans company_proposals, enrichies d'un
-- détail (objectifs, format, public visé).
--
-- `contenu` et `details` ne portent que du texte rédigé pour la
-- direction : aucun participant, aucune réponse.
--
-- RLS activée SANS politique → tout passe par la clé service, derrière
-- requireAdmin(). Additif et rejouable.
-- Prérequis : 20261206120000_company_proposals.sql.
-- ============================================================

create table if not exists public.company_analyses (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.company_profiles (id) on delete cascade,
  -- { synthese, points_forts[], axes_de_progres[] }
  contenu    jsonb not null,
  origine    text not null check (origine in ('ia', 'regles')),
  -- Identifiant du modèle OpenRouter ; null pour une analyse par règles.
  modele     text,
  sessions   integer not null default 0,
  cree_par   uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists company_analyses_company_idx
  on public.company_analyses (company_id, created_at desc);
create index if not exists company_analyses_cree_par_idx
  on public.company_analyses (cree_par);

alter table public.company_analyses enable row level security;
revoke all on public.company_analyses from anon, authenticated;

-- Détail d'une proposition : { objectifs[], format, public }.
alter table public.company_proposals
  add column if not exists details jsonb;
