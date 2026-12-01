-- ============================================================
-- Studia Academy — espace formateur, lot 2 : rémunération et messagerie
--
-- formateur_remunerations : ce que Studia doit ou a payé à un formateur.
--   Une ligne par session Studia Live animée (forfait saisi par l'admin) ou
--   une ligne libre (présentiel, préparation, prime). Montants en FCFA entiers.
-- formateur_messages : un seul fil par formateur avec l'administration.
--
-- RLS activée SANS politique, droits retirés à anon et authenticated : tout
-- passe par la clé service, derrière requireAdmin() ou lireAccesFormateur().
-- Une fiche qui a des lignes ou des messages ne peut pas être supprimée
-- (restrict) : l'historique reste.
-- Additif et rejouable. Prérequis : 20261104120000_collaborators.sql.
-- ============================================================

-- ---------- Rémunérations ----------

create table if not exists public.formateur_remunerations (
  id                  uuid primary key default gen_random_uuid(),
  collaborator_id     uuid not null references public.collaborators (id) on delete restrict,
  -- Session Studia Live rémunérée ; null pour une ligne libre.
  live_session_id     uuid,
  -- Copie du titre de la session, ou texte libre : la session peut changer ensuite.
  libelle             text not null check (char_length(btrim(libelle)) between 1 and 200),
  -- Copie de la date de la session (peut être inconnue), ou date saisie.
  date_prestation     date,
  montant             integer not null check (montant between 1 and 10000000),
  statut              text not null default 'a_payer'
                      check (statut in ('a_payer', 'paye', 'annule')),
  paye_le             date,
  reference_paiement  text check (reference_paiement is null or char_length(reference_paiement) <= 100),
  cree_par            uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  -- Une ligne payée porte toujours sa date de paiement.
  constraint formateur_remunerations_paye_date check (statut <> 'paye' or paye_le is not null)
);

create index if not exists formateur_remunerations_collaborateur_idx
  on public.formateur_remunerations (collaborator_id, date_prestation desc nulls last);

-- Une seule ligne active (non annulée) par session : deux clics ou deux admins
-- ne paient pas deux fois la même session.
create unique index if not exists formateur_remunerations_session_active_idx
  on public.formateur_remunerations (live_session_id)
  where live_session_id is not null and statut <> 'annule';

drop trigger if exists formateur_remunerations_updated_at on public.formateur_remunerations;
create trigger formateur_remunerations_updated_at
  before update on public.formateur_remunerations
  for each row execute function public.update_updated_at_column();

alter table public.formateur_remunerations enable row level security;
revoke all on public.formateur_remunerations from anon, authenticated;

-- ---------- Messages ----------

create table if not exists public.formateur_messages (
  id               uuid primary key default gen_random_uuid(),
  -- Le fil : un par fiche formateur.
  collaborator_id  uuid not null references public.collaborators (id) on delete restrict,
  auteur           text not null check (auteur in ('formateur', 'admin')),
  auteur_user_id   uuid references auth.users (id) on delete set null,
  corps            text not null check (char_length(corps) between 1 and 2000),
  -- Lu par l'autre partie (l'admin pour un message du formateur, et inversement).
  lu_le            timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists formateur_messages_fil_idx
  on public.formateur_messages (collaborator_id, created_at);

-- Compteurs de non-lus (menu admin, menu formateur).
create index if not exists formateur_messages_non_lus_idx
  on public.formateur_messages (collaborator_id, auteur)
  where lu_le is null;

alter table public.formateur_messages enable row level security;
revoke all on public.formateur_messages from anon, authenticated;
