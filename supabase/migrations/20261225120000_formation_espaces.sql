-- ============================================================
-- Studia Academy — espaces de ressources des formations
--
-- Un espace par session rattachée à une entreprise (company_sessions) :
-- fiche, demandes à copier, exercices, documents. Les participants le
-- lisent par un lien de partage (jeton dont seule l'empreinte SHA-256 est
-- conservée) ou depuis leur tableau de bord.
-- RLS activée SANS politique : tout passe par la clé service.
-- Prérequis : 20261205120000_entreprises_admin.sql.
-- ============================================================

do $$ begin
  create type public.formation_ressource_groupe as enum ('fiche', 'demandes', 'exercices', 'documents');
exception when duplicate_object then null; end $$;

create table if not exists public.formation_espaces (
  id                 uuid primary key default gen_random_uuid(),
  company_session_id uuid not null unique references public.company_sessions (id) on delete cascade,
  titre              text not null,
  introduction       text,
  publie             boolean not null default false,
  partage_empreinte  text unique,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.formation_ressources (
  id             uuid primary key default gen_random_uuid(),
  espace_id      uuid not null references public.formation_espaces (id) on delete cascade,
  groupe         public.formation_ressource_groupe not null,
  titre          text not null,
  texte          text,
  demandes       jsonb not null default '[]'::jsonb,
  fichier_chemin text,
  fichier_nom    text,
  ordre          integer not null default 0,
  created_at     timestamptz not null default now()
);

create index if not exists formation_ressources_espace_idx
  on public.formation_ressources (espace_id, groupe, ordre);

alter table public.formation_espaces enable row level security;
alter table public.formation_ressources enable row level security;
revoke all on public.formation_espaces from anon, authenticated;
revoke all on public.formation_ressources from anon, authenticated;

drop trigger if exists formation_espaces_updated_at on public.formation_espaces;
create trigger formation_espaces_updated_at
  before update on public.formation_espaces
  for each row execute function public.update_updated_at_column();

-- Bucket privé : aucun accès direct, téléchargement par URL signée courte.
insert into storage.buckets (id, name, public, file_size_limit)
values ('formation-ressources', 'formation-ressources', false, 10485760)
on conflict (id) do nothing;
