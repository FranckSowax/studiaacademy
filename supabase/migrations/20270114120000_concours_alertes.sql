-- ============================================================
-- Studia Academy — alertes « prévenez-moi quand la date est publiée »
--
-- Une ligne par personne inscrite sur le site et par concours sans date.
-- Le message WhatsApp part une seule fois, au passage horaire de la diffusion,
-- quand la fiche reçoit une date officielle.
--
-- RLS activée SANS politique, droits retirés à anon et authenticated : tout
-- passe par la clé service, après lecture de la session du visiteur.
-- Additif et rejouable. Avant son application, le site garde l'ancien lien WhatsApp.
-- ============================================================

create table if not exists public.concours_alertes (
  id           uuid primary key default gen_random_uuid(),
  concours_id  uuid not null references public.concours (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  telephone    text not null check (telephone ~ '^[1-9][0-9]{7,14}$'),
  -- « envoi » : message en cours ; évite un double envoi entre deux passages.
  statut       text not null default 'en_attente' check (statut in ('en_attente', 'envoi', 'envoyee', 'echec')),
  envoyee_le   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (concours_id, user_id)
);

create index if not exists concours_alertes_statut_idx on public.concours_alertes (statut, created_at);

alter table public.concours_alertes enable row level security;
revoke all on public.concours_alertes from anon, authenticated;
grant all on public.concours_alertes to service_role;

-- PostgREST voit la nouvelle table tout de suite.
notify pgrst, 'reload schema';
