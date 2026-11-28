-- ============================================================
-- Studia Academy — décisions de la direction et sondage des équipes
--
-- Depuis le bilan qu'elle reçoit, la direction d'une entreprise peut,
-- pour chaque formation proposée : la retenir, l'écarter, ou sonder ses
-- équipes. Le sondage est une page de présentation de la formation
-- (sans prix) où chaque salarié répond « intéressé » ou « pas intéressé ».
--
-- 1. company_proposals : décision de la direction, distincte du statut
--    posé par l'admin.
-- 2. company_surveys : un sondage par formation proposée. Le jeton du
--    lien est conservé en clair, car il doit pouvoir être réaffiché à la
--    direction et à l'admin ; il ne donne accès qu'à une présentation
--    sans prix et à un vote.
-- 3. company_survey_votes : un vote par ligne, sans aucune identité.
--
-- RLS activée SANS politique sur les deux tables → tout passe par la clé
-- service. Les pages publiques lisent côté serveur, à partir du jeton
-- présenté. Additif et rejouable.
-- Prérequis : 20261209120000_company_analyses.sql.
-- ============================================================

alter table public.company_proposals
  add column if not exists decision_client    text,
  add column if not exists decision_client_le timestamptz;

alter table public.company_proposals
  drop constraint if exists company_proposals_decision_client_check;
alter table public.company_proposals
  add constraint company_proposals_decision_client_check
  check (decision_client is null or decision_client in ('retenue', 'ecartee'));

create table if not exists public.company_surveys (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.company_profiles (id) on delete cascade,
  proposition_id uuid not null unique references public.company_proposals (id) on delete cascade,
  jeton          text not null unique check (jeton ~ '^[A-Za-z0-9_-]{43}$'),
  -- Présentation figée : titre, couverture, ce que l'on apprend, format, durée. Aucun prix.
  contenu        jsonb not null,
  ouvert         boolean not null default true,
  created_at     timestamptz not null default now()
);

create index if not exists company_surveys_company_idx
  on public.company_surveys (company_id);

alter table public.company_surveys enable row level security;
revoke all on public.company_surveys from anon, authenticated;

create table if not exists public.company_survey_votes (
  id         uuid primary key default gen_random_uuid(),
  survey_id  uuid not null references public.company_surveys (id) on delete cascade,
  interesse  boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists company_survey_votes_survey_idx
  on public.company_survey_votes (survey_id);

alter table public.company_survey_votes enable row level security;
revoke all on public.company_survey_votes from anon, authenticated;
