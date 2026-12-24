-- ============================================================
-- Studia Academy — formateurs : entretien, protocole signé, relecture, essai
--
-- À exécuter APRÈS 20270101120000_formateur_depots.sql, qu'elle complète.
--
-- 1. formateur_depots : le formateur décrit seulement sa formation. Viennent
--    ensuite l'entretien sur place, le protocole d'accord signé, les supports,
--    la relecture par le formateur, puis sa validation avant toute mise en vente.
-- 2. formateur_essais : essai de 24 h d'une formation interactive, un par numéro.
--
-- RLS activée SANS politique : tout passe par la clé service.
-- Additif et rejouable ; aucun dossier existant n'est modifié.
-- ============================================================

-- ---------- 1. Parcours ----------

alter table public.formateur_depots
  -- Quand le formateur est disponible pour l'entretien, dans ses mots.
  add column if not exists disponibilites  text check (char_length(disponibilites) <= 300),
  add column if not exists entretien_le    timestamptz,
  -- Version à relire, quand elle n'est pas dans les leçons du site.
  add column if not exists relecture_lien  text check (char_length(relecture_lien) <= 500 and relecture_lien ~ '^https?://'),
  -- Le formateur a validé la mise en ligne.
  add column if not exists validation_le   timestamptz;

alter table public.formateur_depots drop constraint if exists formateur_depots_statut_check;
alter table public.formateur_depots add constraint formateur_depots_statut_check check (statut in (
  'recu', 'etude', 'entretien', 'accord_propose', 'accord_accepte',
  'preparation', 'relecture', 'valide', 'en_ligne', 'refuse', 'retire'));

alter table public.formateur_depots drop constraint if exists formateur_depots_accord_complet;
alter table public.formateur_depots add constraint formateur_depots_accord_complet check (
  statut not in ('accord_propose', 'accord_accepte', 'preparation', 'relecture', 'valide', 'en_ligne')
  or (prix_vente_fcfa is not null
      and (part_en_ligne_pct is not null or not modalites @> array['en_ligne']::text[])
      and (part_presentiel_pct is not null or not modalites @> array['presentiel']::text[])
      and locaux_mode is not null and accord_propose_le is not null));

-- accord_accepte_le : date de signature du protocole.
alter table public.formateur_depots drop constraint if exists formateur_depots_accord_accepte;
alter table public.formateur_depots add constraint formateur_depots_accord_accepte check (
  statut not in ('accord_accepte', 'preparation', 'relecture', 'valide', 'en_ligne') or accord_accepte_le is not null);

-- Rien n'est mis en vente sans la validation du formateur.
-- WHY: « not valid » laisse en place une formation déjà en vente avant cette règle.
alter table public.formateur_depots drop constraint if exists formateur_depots_validation;
alter table public.formateur_depots add constraint formateur_depots_validation check (
  statut not in ('valide', 'en_ligne') or validation_le is not null) not valid;

-- ---------- 2. Essais de 24 h ----------

create table if not exists public.formateur_essais (
  id          uuid primary key default gen_random_uuid(),
  -- Secret du lien /formateurs/essai/<jeton>.
  jeton       text not null unique check (jeton ~ '^[A-Za-z0-9_-]{32,64}$'),
  nom         text not null check (char_length(btrim(nom)) between 1 and 120),
  telephone   text not null unique check (telephone ~ '^[1-9][0-9]{7,14}$'),
  src         text check (src ~ '^[a-z0-9-]{1,40}$'),
  -- Code Studia Live de la formation essayée.
  live_code   text not null check (live_code ~ '^[a-z0-9-]{2,60}$'),
  -- Les 24 h partent de la première ouverture, pas de la demande.
  debut_le    timestamptz,
  fin_le      timestamptz,
  created_at  timestamptz not null default now(),
  constraint formateur_essais_duree check (
    (debut_le is null and fin_le is null) or (debut_le is not null and fin_le > debut_le))
);

create index if not exists formateur_essais_date_idx on public.formateur_essais (created_at desc);

alter table public.formateur_essais enable row level security;
revoke all on public.formateur_essais from anon, authenticated;
