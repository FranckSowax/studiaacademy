-- ============================================================
-- Studia Academy — prospection des entreprises (agent + admin)
--
-- 1. company_profiles : origine « prospection », étape commerciale,
--    score de potentiel, brief (résumé, besoins, déclencheurs, sources),
--    site web et page LinkedIn de l'entreprise.
-- 2. prospect_contacts : décideurs d'une entreprise prospectée
--    (DG, DRH, responsable formation…). Coordonnées professionnelles
--    publiées uniquement, avec leur source. `desinscrit` bloque tout envoi.
-- 3. prospection_actions : le suivi — messages (email, WhatsApp,
--    LinkedIn), notes et changements d'étape, préparés par l'agent ou
--    par l'équipe, avec leur statut d'envoi.
--
-- Additif et rejouable. RLS activée SANS politique sur les deux
-- nouvelles tables → tout passe par la clé service, derrière
-- requireAdmin() ou la clé de l'agent (AGENT_PROSPECTION_KEY).
-- Prérequis : 20261218120000_company_diagnostics.sql.
-- ============================================================

-- ---------- 1. Entreprise prospectée ----------

alter table public.company_profiles
  add column if not exists origine              text,
  add column if not exists prospection_etape    text,
  add column if not exists prospection_score    integer,
  add column if not exists prospection_brief    jsonb,
  add column if not exists site_web             text,
  add column if not exists linkedin_url         text,
  add column if not exists prospection_maj_le   timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'company_profiles_prospection_etape_check') then
    alter table public.company_profiles
      add constraint company_profiles_prospection_etape_check
      check (prospection_etape is null or prospection_etape in
        ('identifie', 'contacte', 'repondu', 'rdv', 'diagnostic', 'proposition', 'gagne', 'perdu'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'company_profiles_prospection_score_check') then
    alter table public.company_profiles
      add constraint company_profiles_prospection_score_check
      check (prospection_score is null or prospection_score between 0 and 100);
  end if;
end $$;

create index if not exists company_profiles_prospection_idx
  on public.company_profiles (prospection_etape)
  where origine = 'prospection';

-- ---------- 2. Contacts prospects ----------

create table if not exists public.prospect_contacts (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.company_profiles (id) on delete cascade,
  nom           text not null,
  fonction      text,
  email         text,
  whatsapp      text,
  linkedin_url  text,
  source_url    text not null,
  source_date   date,
  principal     boolean not null default false,
  desinscrit    boolean not null default false,
  desinscrit_le timestamptz,
  created_at    timestamptz not null default now(),
  constraint prospect_contacts_un_canal
    check (email is not null or whatsapp is not null or linkedin_url is not null)
);

create index if not exists prospect_contacts_company_idx
  on public.prospect_contacts (company_id);
create index if not exists prospect_contacts_email_idx
  on public.prospect_contacts (lower(email));

alter table public.prospect_contacts enable row level security;
revoke all on public.prospect_contacts from anon, authenticated;

-- ---------- 3. Suivi de prospection ----------

create table if not exists public.prospection_actions (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.company_profiles (id) on delete cascade,
  contact_id  uuid references public.prospect_contacts (id) on delete set null,
  canal       text not null check (canal in ('email', 'whatsapp', 'linkedin', 'note', 'etape')),
  statut      text not null check (statut in ('a_valider', 'en_cours', 'envoye', 'echec', 'annule', 'fait')),
  objet       text,
  contenu     text not null,
  auteur      text not null check (auteur in ('agent', 'equipe')),
  auteur_id   uuid references public.profiles (id) on delete set null,
  envoye_le   timestamptz,
  erreur      text,
  created_at  timestamptz not null default now()
);

create index if not exists prospection_actions_company_idx
  on public.prospection_actions (company_id, created_at desc);
create index if not exists prospection_actions_a_valider_idx
  on public.prospection_actions (created_at)
  where statut = 'a_valider';
create index if not exists prospection_actions_contact_idx
  on public.prospection_actions (contact_id);
create index if not exists prospection_actions_auteur_idx
  on public.prospection_actions (auteur_id);

alter table public.prospection_actions enable row level security;
revoke all on public.prospection_actions from anon, authenticated;
