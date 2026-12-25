-- ============================================================
-- Studia Academy — prospection des RH (Jade) et verrou de validation
--
-- À exécuter AVANT de mettre en ligne le code qui l'accompagne : la
-- prospection existante lit ces colonnes dès son premier passage.
--
-- 1. company_profiles : canal d'origine du prospect (Jade, ou RH trouvés
--    sur LinkedIn). Vide pour les entreprises déjà en base.
-- 2. prospect_contacts : ce que l'on sait du poste et de l'adresse, et ce
--    qu'il reste à vérifier.
-- 3. prospection_actions : modèle d'e-mail et variables, et verrou : un
--    message « validation_requise » ne part pas sans « valide_le ».
-- 4. prospect_essais : essai de 48 h de Clavier Express, un par contact.
--
-- Additif et rejouable ; aucune ligne existante n'est modifiée. RLS activée
-- SANS politique : tout passe par la clé service.
-- Prérequis : 20261222120000_prospection.sql.
-- ============================================================

-- ---------- 1. Canal d'origine ----------

alter table public.company_profiles
  add column if not exists prospection_canal text;

alter table public.company_profiles drop constraint if exists company_profiles_prospection_canal_check;
alter table public.company_profiles add constraint company_profiles_prospection_canal_check
  check (prospection_canal is null or prospection_canal in ('jade', 'rh_linkedin'));

-- ---------- 2. Contacts RH ----------

alter table public.prospect_contacts
  add column if not exists priorite         text,
  add column if not exists email_statut     text,
  -- D'où vient l'adresse : publiée par l'entreprise, ou trouvée par un service de recherche.
  add column if not exists email_origine    text,
  -- Page qui publie l'adresse, quand elle est publiée : l'e-mail la cite au destinataire.
  add column if not exists email_source_url text,
  add column if not exists poste_statut     text,
  -- Tel que le profil l'affiche (« mars 2024 », « 2021 ») : jamais converti en date.
  add column if not exists en_poste_depuis  text,
  add column if not exists email_cherche_le timestamptz;

alter table public.prospect_contacts drop constraint if exists prospect_contacts_priorite_check;
alter table public.prospect_contacts add constraint prospect_contacts_priorite_check
  check (priorite is null or priorite in ('A', 'B', 'C'));

alter table public.prospect_contacts drop constraint if exists prospect_contacts_email_statut_check;
alter table public.prospect_contacts add constraint prospect_contacts_email_statut_check
  check (email_statut is null or email_statut in ('verifie', 'non_verifie', 'introuvable', 'a_chercher'));

alter table public.prospect_contacts drop constraint if exists prospect_contacts_email_origine_check;
alter table public.prospect_contacts add constraint prospect_contacts_email_origine_check
  check (email_origine is null or email_origine in ('publie', 'service'));

-- « parti » : la personne a changé de poste. Elle reste en base pour ne pas être importée à nouveau.
alter table public.prospect_contacts drop constraint if exists prospect_contacts_poste_statut_check;
alter table public.prospect_contacts add constraint prospect_contacts_poste_statut_check
  check (poste_statut is null or poste_statut in ('affiche_actuel', 'a_confirmer', 'confirme', 'parti'));

-- ---------- 3. Modèle d'e-mail et verrou de validation ----------

alter table public.prospection_actions
  -- Vide : texte simple. « rh_bases_ia » : e-mail HTML composé à l'envoi à partir de `variables`.
  add column if not exists modele             text,
  add column if not exists variables          jsonb,
  add column if not exists validation_requise boolean not null default false,
  add column if not exists valide_le          timestamptz,
  add column if not exists valide_par         uuid references public.profiles (id) on delete set null;

alter table public.prospection_actions drop constraint if exists prospection_actions_modele_check;
alter table public.prospection_actions add constraint prospection_actions_modele_check
  check (modele is null or (modele = 'rh_bases_ia' and canal = 'email' and variables is not null));

-- Le verrou, aussi en base : un e-mail ou un WhatsApp à valider ne peut être ni pris
-- pour envoi ni marqué envoyé tant que personne ne l'a validé.
alter table public.prospection_actions drop constraint if exists prospection_actions_validation_check;
alter table public.prospection_actions add constraint prospection_actions_validation_check
  check (
    not validation_requise
    or valide_le is not null
    or canal not in ('email', 'whatsapp')
    or statut not in ('en_cours', 'envoye')
  );

create index if not exists prospection_actions_valide_par_idx
  on public.prospection_actions (valide_par);

-- ---------- 4. Essais de 48 h ----------

create table if not exists public.prospect_essais (
  id          uuid primary key default gen_random_uuid(),
  -- Secret du lien /essai/<jeton>.
  jeton       text not null unique check (jeton ~ '^[A-Za-z0-9_-]{32,64}$'),
  contact_id  uuid not null unique references public.prospect_contacts (id) on delete cascade,
  -- Code Studia Live de la formation essayée.
  live_code   text not null default 'pc-express' check (live_code ~ '^[a-z0-9-]{2,60}$'),
  -- Les 48 h partent de la première ouverture, pas de l'envoi.
  debut_le    timestamptz,
  fin_le      timestamptz,
  -- Date du dernier e-mail qui porte le lien : un essai jamais commencé expire 30 jours après.
  created_at  timestamptz not null default now(),
  constraint prospect_essais_duree check (
    (debut_le is null and fin_le is null) or (debut_le is not null and fin_le > debut_le))
);

alter table public.prospect_essais enable row level security;
revoke all on public.prospect_essais from anon, authenticated;
