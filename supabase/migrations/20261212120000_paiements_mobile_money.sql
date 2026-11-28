-- ============================================================
-- Studia Academy — paiement Mobile Money intégré
-- (formations en ligne, présentiel, événements)
--
-- 1. Les deux tables d'inscription acceptent le mode `mobile_money` :
--    demande envoyée sur le téléphone du payeur, confirmée automatiquement.
--    `airtel_money` (transfert manuel + capture d'écran) reste accepté pour
--    l'historique.
-- 2. paiements_mobile_money : une ligne par facture du prestataire, rattachée
--    à une inscription en ligne ou à une réservation. Écrite et lue uniquement
--    par le serveur (service_role).
-- 3. confirmer_paiement_mobile_money : confirme le paiement ET ouvre l'accès
--    dans la même transaction ; sans effet si le paiement est déjà confirmé.
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261201120000_enrollment_payments.sql,
--             20261202120000_events_types_payments.sql.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Nouveau mode de paiement
-- ------------------------------------------------------------
alter table public.formation_enrollments
  drop constraint if exists formation_enrollments_payment_method_check;
alter table public.formation_enrollments
  add constraint formation_enrollments_payment_method_check
  check (payment_method is null or payment_method in ('cash', 'airtel_money', 'mobile_money'));

alter table public.presentiel_reservations
  drop constraint if exists presentiel_reservations_payment_method_check;
alter table public.presentiel_reservations
  add constraint presentiel_reservations_payment_method_check
  check (payment_method is null or payment_method in ('cash', 'airtel_money', 'mobile_money'));

-- ------------------------------------------------------------
-- 2. Paiements
-- ------------------------------------------------------------
create table if not exists public.paiements_mobile_money (
  id uuid primary key default gen_random_uuid(),
  -- Ce que le paiement règle. Pas de clé étrangère : deux tables possibles.
  cible_type text not null check (cible_type in ('formation_enrollment', 'presentiel_reservation')),
  cible_id uuid not null,
  bill_id text not null unique,
  reference text not null unique,
  -- Montant brut facturé, en FCFA entiers (avant commission du prestataire).
  montant integer not null check (montant > 0),
  statut text not null default 'en_attente'
    check (statut in ('en_attente', 'paye', 'echec', 'rembourse')),
  methode text not null check (methode in ('airtel_money', 'moov_money')),
  payer_msisdn text not null,
  reference_psp text,
  a_regulariser boolean not null default false,
  notes text,
  date_confirmation timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Une seule facture en attente par inscription : un second essai relance la
-- demande sur la même facture au lieu d'en créer une autre (double paiement).
create unique index if not exists paiements_mobile_money_un_en_attente
  on public.paiements_mobile_money (cible_type, cible_id) where statut = 'en_attente';
create index if not exists paiements_mobile_money_statut_idx
  on public.paiements_mobile_money (statut, created_at);
create index if not exists paiements_mobile_money_cible_idx
  on public.paiements_mobile_money (cible_type, cible_id);

alter table public.paiements_mobile_money enable row level security;
revoke all on public.paiements_mobile_money from anon, authenticated;

-- ------------------------------------------------------------
-- 3. Confirmation atomique
-- ------------------------------------------------------------
-- Retour :
--   'confirme'      paiement confirmé, accès ouvert (inscription « active »
--                   ou réservation « confirmed »)
--   'a_regulariser' argent reçu mais accès non ouvert (à traiter par l'équipe)
--   'deja'          paiement déjà confirmé : aucun effet
create or replace function public.confirmer_paiement_mobile_money(
  p_paiement_id uuid,
  p_reference_psp text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_cible uuid;
  v_ouvert uuid;
  v_statut text;
begin
  -- Un échec reste confirmable : le payeur peut valider la demande très tard.
  update public.paiements_mobile_money
  set statut = 'paye',
      reference_psp = coalesce(p_reference_psp, reference_psp),
      date_confirmation = now(),
      updated_at = now()
  where id = p_paiement_id and statut in ('en_attente', 'echec')
  returning cible_type, cible_id into v_type, v_cible;

  if v_cible is null then
    return 'deja';
  end if;

  if p_note is not null then
    update public.paiements_mobile_money
    set a_regulariser = true, notes = p_note
    where id = p_paiement_id;
    return 'a_regulariser';
  end if;

  if v_type = 'formation_enrollment' then
    update public.formation_enrollments
    set status = 'active',
        granted_at = now(),
        payment_reference = coalesce(p_reference_psp, payment_reference)
    where id = v_cible and status = 'pending' and payment_method = 'mobile_money'
    returning id into v_ouvert;
    if v_ouvert is null then
      select status into v_statut from public.formation_enrollments where id = v_cible;
    end if;
  else
    update public.presentiel_reservations
    set status = 'confirmed',
        decided_at = now(),
        payment_reference = coalesce(p_reference_psp, payment_reference)
    where id = v_cible and status = 'reserved' and payment_method = 'mobile_money'
    returning id into v_ouvert;
    if v_ouvert is null then
      select status into v_statut from public.presentiel_reservations where id = v_cible;
    end if;
  end if;

  if v_ouvert is null then
    update public.paiements_mobile_money
    set a_regulariser = true,
        notes = 'Paiement reçu alors que le dossier était « ' || coalesce(v_statut, 'introuvable') || ' »'
    where id = p_paiement_id;
    return 'a_regulariser';
  end if;

  return 'confirme';
end;
$$;

revoke all on function public.confirmer_paiement_mobile_money(uuid, text, text) from public, anon, authenticated;
grant execute on function public.confirmer_paiement_mobile_money(uuid, text, text) to service_role;
