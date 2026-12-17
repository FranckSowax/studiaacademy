-- ============================================================
-- Le paiement d'une demande de préparation (fiche concours) ouvre l'accès à la
-- formation rattachée à la fiche, pour la formule choisie.
--
-- concours_inscriptions.user_id       : compte connecté au moment de la demande
--                                       (ou rattaché ensuite par son e-mail vérifié).
-- concours_inscriptions.formation_id  : formation de la formule choisie, fixée à la demande.
-- concours_inscriptions.enrollment_id : inscription à la formation ouverte par le paiement.
--
-- Un remboursement retire l'accès ouvert par ce paiement (déclencheur ci-dessous).
-- Idempotent.
-- ============================================================

alter table public.concours_inscriptions
  add column if not exists user_id uuid references auth.users (id) on delete set null,
  add column if not exists formation_id uuid references public.formations (id) on delete set null,
  add column if not exists enrollment_id uuid references public.formation_enrollments (id) on delete set null;

-- Demandes payées dont l'accès reste à ouvrir (rattachement à la connexion de l'élève).
create index if not exists concours_inscriptions_acces_a_ouvrir_idx
  on public.concours_inscriptions (concours_id, lower(email))
  where paiement_statut = 'paye' and enrollment_id is null and formation_id is not null;

create or replace function public.concours_inscription_retirer_acces()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.paiement_statut = 'rembourse' and old.paiement_statut is distinct from 'rembourse'
     and new.enrollment_id is not null then
    -- Deux mises à jour plutôt qu'un CASE : valable que status soit un texte ou un type énuméré.
    update public.formation_enrollments
    set status = 'revoked', admin_note = 'Paiement de la préparation concours remboursé'
    where id = new.enrollment_id and status in ('active', 'completed');
    update public.formation_enrollments
    set status = 'rejected', admin_note = 'Paiement de la préparation concours remboursé'
    where id = new.enrollment_id and status = 'pending';
  end if;
  return new;
end;
$$;

revoke all on function public.concours_inscription_retirer_acces() from public, anon, authenticated;

drop trigger if exists concours_inscriptions_retirer_acces on public.concours_inscriptions;
create trigger concours_inscriptions_retirer_acces
  after update of paiement_statut on public.concours_inscriptions
  for each row execute function public.concours_inscription_retirer_acces();
