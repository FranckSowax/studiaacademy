-- ============================================================
-- Studia Academy — dépôt de formations par les formateurs
--
-- 1. formateur_conditions : conditions par défaut (part du formateur, locaux).
--    Une seule ligne, modifiable dans /admin/formateurs/conditions ; un champ
--    vide veut dire « pas encore fixé » et n'est jamais annoncé.
-- 2. formateur_depots : une ligne par formation proposée sur /formateurs.
-- 3. formateur_depot_documents : supports envoyés (bucket privé formateur-depots).
-- 4. formateur_depot_evenements : historique du dossier.
-- 5. formateur_remunerations : lien facultatif vers un dépôt, pour verser la
--    part des ventes sans la compter deux fois.
--
-- RLS activée SANS politique, droits retirés à anon et authenticated : tout
-- passe par la clé service, derrière requireAdmin(), lireAccesFormateur(), le
-- jeton de suivi du dossier ou la clé des agents.
-- Additif et rejouable. Prérequis : 20261219120000_formateur_remuneration_messages.sql,
-- 20261221120000_formations_type.sql.
-- ============================================================

-- ---------- 1. Conditions par défaut ----------

create table if not exists public.formateur_conditions (
  id                    boolean primary key default true check (id),
  -- Part du prix versée au formateur, en %, selon le lieu de la vente ; null = pas encore fixée.
  part_en_ligne_pct     smallint check (part_en_ligne_pct between 1 and 100),
  part_presentiel_pct   smallint check (part_presentiel_pct between 1 and 100),
  locaux_mode           text check (locaux_mode in ('inclus', 'payant')),
  locaux_tarif_fcfa     integer check (locaux_tarif_fcfa between 1 and 10000000),
  -- Ce que couvre le tarif ou la mise à disposition (« par demi-journée »…).
  locaux_precision      text check (char_length(locaux_precision) <= 300),
  versement             text check (char_length(versement) <= 300),
  -- Les conditions saisies sont-elles affichées sur /formateurs ?
  afficher_public       boolean not null default false,
  updated_at            timestamptz not null default now()
);

-- Décidé le 23/12/2026 : partage à parts égales en ligne, locaux compris dans le partage.
insert into public.formateur_conditions (id, part_en_ligne_pct, locaux_mode)
values (true, 50, 'inclus')
on conflict (id) do nothing;

alter table public.formateur_conditions enable row level security;
revoke all on public.formateur_conditions from anon, authenticated;

-- ---------- 2. Dépôts ----------

create table if not exists public.formateur_depots (
  id                    uuid primary key default gen_random_uuid(),
  -- Secret du lien de suivi /formateurs/suivi/<jeton>.
  jeton                 text not null unique check (jeton ~ '^[A-Za-z0-9_-]{32,64}$'),
  statut                text not null default 'recu' check (statut in (
                          'recu', 'etude', 'accord_propose', 'accord_accepte',
                          'preparation', 'en_ligne', 'refuse', 'retire')),
  -- Canal de la campagne de recrutement (?src=…).
  src                   text check (src ~ '^[a-z0-9-]{1,40}$'),

  nom                   text not null check (char_length(btrim(nom)) between 1 and 120),
  telephone             text not null check (telephone ~ '^[1-9][0-9]{7,14}$'),
  email                 text check (email = lower(email)),
  ville                 text check (char_length(ville) <= 120),
  presentation          text check (char_length(presentation) <= 1500),

  titre                 text not null check (char_length(btrim(titre)) between 1 and 160),
  domaine               text check (char_length(domaine) <= 80),
  description           text not null check (char_length(description) between 1 and 4000),
  public_vise           text check (char_length(public_vise) <= 300),
  duree                 text check (char_length(duree) <= 80),
  prix_souhaite_fcfa    integer check (prix_souhaite_fcfa between 1 and 10000000),
  formule               text not null check (formule in ('telle_quelle', 'interactive')),
  modalites             text[] not null check (
                          cardinality(modalites) between 1 and 2
                          and modalites <@ array['en_ligne', 'presentiel']::text[]),
  lien_support          text check (char_length(lien_support) <= 500 and lien_support ~ '^https?://'),
  -- Le formateur déclare détenir les droits sur la formation.
  droits_confirmes_le   timestamptz not null default now(),

  -- Accord proposé par l'admin, accepté par le formateur.
  prix_vente_fcfa       integer check (prix_vente_fcfa between 1 and 10000000),
  part_en_ligne_pct     smallint check (part_en_ligne_pct between 1 and 100),
  part_presentiel_pct   smallint check (part_presentiel_pct between 1 and 100),
  locaux_mode           text check (locaux_mode in ('inclus', 'payant', 'sans_objet')),
  locaux_tarif_fcfa     integer check (locaux_tarif_fcfa between 1 and 10000000),
  accord_precisions     text check (char_length(accord_precisions) <= 1500),
  accord_propose_le     timestamptz,
  accord_accepte_le     timestamptz,
  -- Changement demandé par le formateur sur la dernière proposition.
  retour_formateur      text check (char_length(retour_formateur) <= 1000),
  motif_refus           text check (char_length(motif_refus) <= 1000),

  -- Fiche d'étude préparée par l'agent formateurs (avis, points à compléter, réponse proposée).
  etude                 jsonb,

  collaborator_id       uuid references public.collaborators (id) on delete set null,
  generation_id         uuid references public.formation_generations (id) on delete set null,
  formation_id          uuid references public.formations (id) on delete set null,
  en_ligne_le           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  -- Rien n'avance au-delà de la proposition sans accord complet et accepté.
  constraint formateur_depots_accord_complet check (
    statut not in ('accord_propose', 'accord_accepte', 'preparation', 'en_ligne')
    or (prix_vente_fcfa is not null
        and (part_en_ligne_pct is not null or not modalites @> array['en_ligne']::text[])
        and (part_presentiel_pct is not null or not modalites @> array['presentiel']::text[])
        and locaux_mode is not null and accord_propose_le is not null)),
  constraint formateur_depots_accord_accepte check (
    statut not in ('accord_accepte', 'preparation', 'en_ligne') or accord_accepte_le is not null)
);

create index if not exists formateur_depots_statut_idx on public.formateur_depots (statut, created_at desc);
create index if not exists formateur_depots_collaborateur_idx on public.formateur_depots (collaborator_id) where collaborator_id is not null;
create unique index if not exists formateur_depots_formation_idx on public.formateur_depots (formation_id) where formation_id is not null;
create unique index if not exists formateur_depots_generation_idx on public.formateur_depots (generation_id) where generation_id is not null;

drop trigger if exists formateur_depots_updated_at on public.formateur_depots;
create trigger formateur_depots_updated_at
  before update on public.formateur_depots
  for each row execute function public.update_updated_at_column();

alter table public.formateur_depots enable row level security;
revoke all on public.formateur_depots from anon, authenticated;

-- ---------- 3. Documents ----------

create table if not exists public.formateur_depot_documents (
  id          uuid primary key default gen_random_uuid(),
  depot_id    uuid not null references public.formateur_depots (id) on delete cascade,
  chemin      text not null unique,
  nom         text not null check (char_length(nom) between 1 and 200),
  taille      bigint,
  -- Faux tant que le fichier n'a pas été vu dans le bucket.
  recu        boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists formateur_depot_documents_depot_idx on public.formateur_depot_documents (depot_id, created_at);

alter table public.formateur_depot_documents enable row level security;
revoke all on public.formateur_depot_documents from anon, authenticated;

-- Bucket privé : envoi par URL signée à usage unique, lecture par URL signée courte.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('formateur-depots', 'formateur-depots', false, 52428800, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png'
])
on conflict (id) do nothing;

-- ---------- 4. Historique ----------

create table if not exists public.formateur_depot_evenements (
  id          uuid primary key default gen_random_uuid(),
  depot_id    uuid not null references public.formateur_depots (id) on delete cascade,
  auteur      text not null check (auteur in ('formateur', 'admin', 'agent')),
  -- statut : changement d'étape ; note : note interne, jamais montrée au formateur.
  type        text not null check (type in ('statut', 'note')),
  texte       text not null check (char_length(texte) between 1 and 2000),
  created_at  timestamptz not null default now()
);

create index if not exists formateur_depot_evenements_depot_idx on public.formateur_depot_evenements (depot_id, created_at desc);

alter table public.formateur_depot_evenements enable row level security;
revoke all on public.formateur_depot_evenements from anon, authenticated;

-- ---------- 5. Part des ventes versée ----------

alter table public.formateur_remunerations
  add column if not exists depot_id uuid references public.formateur_depots (id) on delete restrict,
  -- Part totale due au formateur au moment de l'enregistrement.
  add column if not exists depot_cumul integer;

-- WHY: deux clics (ou deux admins) sur « Enregistrer la part due » ne créent
-- pas deux lignes pour le même cumul de ventes.
create unique index if not exists formateur_remunerations_depot_cumul_idx
  on public.formateur_remunerations (depot_id, depot_cumul)
  where depot_id is not null and statut <> 'annule';
