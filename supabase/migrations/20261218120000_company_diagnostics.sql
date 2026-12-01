-- ============================================================
-- Studia Academy — diagnostic IA entreprise
--
-- Une demande de diagnostic par entreprise : la fiche saisie par le
-- gérant, le catalogue de tâches généré puis relu par un admin, et les
-- réponses des employés (anonymes : ni nom ni e-mail).
--
-- RLS activée SANS politique → tout passe par la clé service, derrière
-- requireAdmin() ou une vérification du compte côté serveur.
-- Additif et rejouable. Prérequis : 20261206120000_company_proposals.sql.
-- ============================================================

create table if not exists public.company_diagnostics (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.company_profiles (id) on delete cascade,
  demandeur_id  uuid references auth.users (id) on delete set null,
  statut        text not null default 'demande'
                check (statut in ('demande', 'generation', 'a_valider', 'publie', 'clos', 'refuse')),
  -- Code public court du questionnaire, posé à la publication.
  code          text unique check (code is null or code ~ '^[a-z0-9]{6,12}$'),
  -- Fiche entreprise telle que saisie (voir src/lib/diagnostic-ia/fiche.ts).
  fiche         jsonb not null,
  -- Catalogue de tâches et habillage (voir src/lib/diagnostic-ia/catalogue.ts).
  config        jsonb,
  -- Défauts relevés par les contrôles automatiques : tableau de textes.
  defauts       jsonb not null default '[]'::jsonb,
  -- 'modele' ou 'pack' : d'où vient le catalogue.
  origine_config text check (origine_config is null or origine_config in ('modele', 'pack')),
  referentiels_version integer not null default 1,
  modele        text,
  jetons_entree integer,
  jetons_sortie integer,
  cout          numeric(12, 6),
  erreur        text,
  motif_refus   text,
  genere_le     timestamptz,
  publie_le     timestamptz,
  clos_le       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists company_diagnostics_company_idx
  on public.company_diagnostics (company_id, created_at desc);
create index if not exists company_diagnostics_demandeur_idx
  on public.company_diagnostics (demandeur_id);
create index if not exists company_diagnostics_statut_idx
  on public.company_diagnostics (statut, created_at desc);

-- Une seule demande en cours par compte, même si deux envois arrivent en même temps.
-- Les états listés sont ceux de STATUTS_EN_COURS (src/lib/diagnostic-ia/lecture.ts).
create unique index if not exists company_diagnostics_une_en_cours_idx
  on public.company_diagnostics (demandeur_id)
  where statut in ('demande', 'generation', 'a_valider', 'publie');

drop trigger if exists company_diagnostics_updated_at on public.company_diagnostics;
create trigger company_diagnostics_updated_at
  before update on public.company_diagnostics
  for each row execute function public.update_updated_at_column();

alter table public.company_diagnostics enable row level security;
revoke all on public.company_diagnostics from anon, authenticated;

create table if not exists public.company_diagnostic_responses (
  id             uuid primary key default gen_random_uuid(),
  diagnostic_id  uuid not null references public.company_diagnostics (id) on delete cascade,
  -- Identifiant stable du navigateur : un renvoi remplace la réponse précédente.
  cid            text not null check (char_length(cid) between 8 and 64),
  -- Fonction normalisée : distingue deux personnes sur un ordinateur partagé.
  fonction_norm  text not null default '',
  departement_id text not null,
  departement_libre text,
  contenu        jsonb not null,
  total_heures   integer not null default 0,
  incoherente    boolean not null default false,
  envois         integer not null default 1,
  premiere_reception timestamptz not null default now(),
  recue_le       timestamptz not null default now(),
  unique (diagnostic_id, cid, fonction_norm)
);

create index if not exists company_diagnostic_responses_diag_idx
  on public.company_diagnostic_responses (diagnostic_id, recue_le desc);

alter table public.company_diagnostic_responses enable row level security;
revoke all on public.company_diagnostic_responses from anon, authenticated;

-- Les propositions de formation peuvent désormais venir d'un diagnostic.
alter table public.company_proposals drop constraint if exists company_proposals_origine_check;
alter table public.company_proposals
  add constraint company_proposals_origine_check
  check (origine in ('analyse', 'manuelle', 'diagnostic'));
