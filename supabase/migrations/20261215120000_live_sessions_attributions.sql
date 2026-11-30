-- ============================================================
-- Studia Academy — attribution des sessions Studia Live aux formateurs
--
-- Une ligne par session attribuée depuis l'admin d'Academy. L'animateur réel
-- d'une session reste celui que connaît Studia Live ; cette table garde ce
-- qu'il ne sait pas (qui a attribué, quand) et permet d'afficher les sessions
-- d'un formateur sans interroger Studia Live à chaque visite.
--
-- Écrite et lue par le serveur seul (service_role) : aucune policy client.
-- Un collaborateur attribué ne peut pas être supprimé (restrict) : l'historique reste.
-- Idempotent. Prérequis : 20261123120000_collaborators_formateur.sql.
-- ============================================================

create table if not exists public.live_sessions_attributions (
  id               uuid primary key default gen_random_uuid(),
  -- Identifiant de la session dans Studia Live.
  live_session_id  uuid not null unique,
  -- Copie d'affichage, rafraîchie à chaque lecture de la liste dans l'admin.
  code             text not null,
  titre            text not null,
  formation_label  text,
  date_formation   date,
  statut_live      text not null default 'preparation'
    check (statut_live in ('preparation', 'en_cours', 'cloturee')),
  collaborator_id  uuid not null references public.collaborators (id) on delete restrict,
  attribue_par     uuid references auth.users (id) on delete set null,
  attribue_le      timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists live_sessions_attributions_collaborateur_idx
  on public.live_sessions_attributions (collaborator_id, date_formation desc nulls last);

alter table public.live_sessions_attributions enable row level security;
revoke all on public.live_sessions_attributions from anon, authenticated;

drop trigger if exists live_sessions_attributions_updated_at on public.live_sessions_attributions;
create trigger live_sessions_attributions_updated_at
  before update on public.live_sessions_attributions
  for each row execute function public.update_updated_at_column();
