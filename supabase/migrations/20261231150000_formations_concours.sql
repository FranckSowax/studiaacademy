-- ============================================================
-- Une préparation concours n'a qu'une page publique : la fiche /concours/<slug>.
-- La formation (catégorie « Préparations concours & recrutements ») est rattachée
-- à sa fiche concours et à une formule (standard, intensif, commando). La fiche
-- concours affiche alors le contenu de la préparation (vidéo, présentation,
-- objectifs, programme) et l'adresse /formations/en-ligne/<slug> y renvoie.
-- Idempotent.
-- ============================================================

alter table public.formations
  add column if not exists concours_id uuid references public.concours (id) on delete set null,
  add column if not exists formule_concours text;

alter table public.formations drop constraint if exists formations_formule_concours_check;
alter table public.formations
  add constraint formations_formule_concours_check
  check (formule_concours is null or formule_concours in ('standard', 'intensif', 'commando'));

-- Une formation par formule et par fiche concours.
create unique index if not exists formations_concours_formule_uidx
  on public.formations (concours_id, formule_concours)
  where concours_id is not null;
