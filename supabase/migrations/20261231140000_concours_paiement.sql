-- ============================================================
-- Paiement Mobile Money des demandes de préparation concours.
-- La fiche concours se remplit en 3 étapes (formule, informations, paiement) ;
-- la demande enregistrée reçoit un lien de paiement du portail. Le montant est
-- recalculé côté serveur à partir de la fiche et de la formule choisie.
-- Les trois fonctions de paiement reprennent leur version du 17/12 (cadeaux)
-- avec une branche « concours_inscription » en plus.
-- ============================================================

alter table public.concours_inscriptions
  add column if not exists payment_amount_fcfa integer check (payment_amount_fcfa is null or payment_amount_fcfa >= 0),
  add column if not exists paiement_statut text not null default 'non_demande'
    check (paiement_statut in ('non_demande', 'en_attente', 'paye', 'rembourse')),
  add column if not exists payment_reference text,
  add column if not exists paye_le timestamptz;

alter table public.paiements_mobile_money
  drop constraint if exists paiements_mobile_money_cible_type_check;
alter table public.paiements_mobile_money
  add constraint paiements_mobile_money_cible_type_check
  check (cible_type in ('formation_enrollment', 'presentiel_reservation', 'cadeau', 'concours_inscription'));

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
  elsif v_type = 'concours_inscription' then
    update public.concours_inscriptions
    set paiement_statut = 'paye', paye_le = now(),
        payment_reference = coalesce(p_reference_psp, payment_reference),
        statut = case when statut = 'nouvelle' then 'inscrite_prepa' else statut end,
        updated_at = now()
    where id = v_cible and paiement_statut = 'en_attente'
    returning id into v_ouvert;
    if v_ouvert is null then
      select paiement_statut into v_statut from public.concours_inscriptions where id = v_cible;
    end if;
  elsif v_type = 'cadeau' then
    update public.cadeaux
    set statut = 'paye', paye_le = now()
    where id = v_cible and statut = 'en_attente_paiement'
    returning id into v_ouvert;
    if v_ouvert is null then
      select statut into v_statut from public.cadeaux where id = v_cible;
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

create or replace function public.admin_regulariser_paiement(
  p_origine text,
  p_paiement_id uuid,
  p_admin uuid,
  p_motif text,
  p_ouvrir boolean
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_cible uuid;
  v_statut text;
begin
  if p_origine = 'fia' then
    update public.fia_paiements
    set a_regulariser = false,
        notes = concat_ws(E'\n', notes, p_motif),
        traite_par = p_admin, traite_le = now(), updated_at = now()
    where id = p_paiement_id and statut = 'paye' and a_regulariser
    returning inscription_id into v_cible;
    if v_cible is null then return 'deja'; end if;
    if p_ouvrir then
      select statut into v_statut from public.fia_inscriptions where id = v_cible;
      if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
      update public.fia_inscriptions set statut = 'payee' where id = v_cible;
    end if;
    return 'ok';
  end if;

  update public.paiements_mobile_money
  set a_regulariser = false,
      notes = concat_ws(E'\n', notes, p_motif),
      traite_par = p_admin, traite_le = now(), updated_at = now()
  where id = p_paiement_id and statut = 'paye' and a_regulariser
  returning cible_type, cible_id into v_type, v_cible;
  if v_cible is null then return 'deja'; end if;
  if not p_ouvrir then
    -- WHY: classer sans suite un paiement de cadeau encore impayé ne doit pas
    -- laisser ses places retenues : on annule le cadeau. annuler_cadeau ne fait
    -- rien s'il est déjà payé ou annulé.
    if v_type = 'cadeau' then perform public.annuler_cadeau(v_cible); end if;
    return 'ok';
  end if;

  if v_type = 'cadeau' then
    select statut into v_statut from public.cadeaux where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    -- Un cadeau annulé a rendu ses places : il ne se rouvre pas d'ici.
    if v_statut = 'annule' then raise exception 'CADEAU_ANNULE'; end if;
    update public.cadeaux set statut = 'paye', paye_le = now() where id = v_cible and statut = 'en_attente_paiement';
    return 'ok';
  end if;

  if v_type = 'concours_inscription' then
    select paiement_statut into v_statut from public.concours_inscriptions where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    update public.concours_inscriptions
    set paiement_statut = 'paye', paye_le = now(), updated_at = now()
    where id = v_cible and paiement_statut in ('non_demande', 'en_attente');
    return 'ok';
  end if;

  if v_type = 'formation_enrollment' then
    select status into v_statut from public.formation_enrollments where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    update public.formation_enrollments
    set status = 'active', granted_at = now(), granted_by = p_admin, admin_note = null
    where id = v_cible and status in ('pending', 'rejected', 'revoked');
  else
    select status into v_statut from public.presentiel_reservations where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    if v_statut = 'cancelled' then raise exception 'RESERVATION_ANNULEE'; end if;
    update public.presentiel_reservations
    set status = 'confirmed', decided_at = now(), decided_by = p_admin
    where id = v_cible and status = 'reserved';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.admin_regulariser_paiement(text, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_regulariser_paiement(text, uuid, uuid, text, boolean) to service_role;

create or replace function public.admin_rembourser_paiement(
  p_origine text,
  p_paiement_id uuid,
  p_admin uuid,
  p_motif text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_cible uuid;
  v_session uuid;
  v_sans_acces boolean;
  v_autre boolean;
begin
  if p_origine = 'fia' then
    select inscription_id, a_regulariser into v_cible, v_sans_acces
    from public.fia_paiements
    where id = p_paiement_id and statut = 'paye'
    for update;
    if v_cible is null then return 'deja'; end if;

    update public.fia_paiements
    set statut = 'rembourse', a_regulariser = false,
        notes = concat_ws(E'\n', notes, 'Remboursé : ' || p_motif),
        traite_par = p_admin, traite_le = now(), updated_at = now()
    where id = p_paiement_id;

    select exists (
      select 1 from public.fia_paiements
      where inscription_id = v_cible and id <> p_paiement_id
        and statut = 'paye' and not a_regulariser
    ) into v_autre;
    if v_sans_acces or v_autre then return 'ok_sans_retrait'; end if;

    update public.fia_inscriptions set statut = 'annulee' where id = v_cible;
    return 'ok';
  end if;

  select cible_type, cible_id, a_regulariser into v_type, v_cible, v_sans_acces
  from public.paiements_mobile_money
  where id = p_paiement_id and statut = 'paye'
  for update;
  if v_cible is null then return 'deja'; end if;

  update public.paiements_mobile_money
  set statut = 'rembourse', a_regulariser = false,
      notes = concat_ws(E'\n', notes, 'Remboursé : ' || p_motif),
      traite_par = p_admin, traite_le = now(), updated_at = now()
  where id = p_paiement_id;

  select exists (
    select 1 from public.paiements_mobile_money
    where cible_type = v_type and cible_id = v_cible and id <> p_paiement_id
      and statut = 'paye' and not a_regulariser
  ) into v_autre;
  -- WHY: un paiement « à régulariser » sur un cadeau encore impayé n'a rien
  -- ouvert, mais le cadeau retient des places : on l'annule. Sans effet si le
  -- cadeau est déjà payé ou annulé (annuler_cadeau), ou si un autre paiement
  -- valide le couvre.
  if v_type = 'cadeau' and v_sans_acces and not v_autre then
    perform public.annuler_cadeau(v_cible);
  end if;
  if v_sans_acces or v_autre then return 'ok_sans_retrait'; end if;

  if v_type = 'cadeau' then
    -- Les liens non activés sont désactivés ; les cadeaux déjà activés ne sont
    -- pas retirés d'office : leur nombre est noté pour que l'équipe décide.
    declare
      v_annules integer;
      v_actives integer;
      v_evenement uuid;
    begin
      with maj as (
        update public.cadeaux_beneficiaires set statut = 'annule'
        where cadeau_id = v_cible and statut in ('en_attente', 'envoye')
        returning 1
      )
      select count(*) into v_annules from maj;
      select count(*) into v_actives from public.cadeaux_beneficiaires
      where cadeau_id = v_cible and statut = 'active';
      select session_id into v_evenement from public.cadeaux
      where id = v_cible and cible_type = 'evenement';
      if v_evenement is not null then
        for i in 1..v_annules loop
          perform public.release_presentiel_seat(v_evenement);
        end loop;
      end if;
      update public.paiements_mobile_money
      set notes = concat_ws(E'\n', notes,
        v_annules || ' lien(s) désactivé(s), ' || v_actives || ' cadeau(x) déjà activé(s) à traiter')
      where id = p_paiement_id;
    end;
    return 'ok';
  end if;

  if v_type = 'concours_inscription' then
    update public.concours_inscriptions
    set paiement_statut = 'rembourse', updated_at = now(),
        notes = concat_ws(E'\n', notes, 'Paiement remboursé : ' || p_motif)
    where id = v_cible;
    return 'ok';
  end if;

  if v_type = 'formation_enrollment' then
    -- Deux mises à jour plutôt qu'un CASE : valable que status soit un texte
    -- ou un type énuméré.
    update public.formation_enrollments
    set status = 'rejected', admin_note = 'Paiement remboursé : ' || p_motif
    where id = v_cible and status = 'pending';
    update public.formation_enrollments
    set status = 'revoked', admin_note = 'Paiement remboursé : ' || p_motif
    where id = v_cible and status in ('active', 'completed');
  else
    update public.presentiel_reservations
    set status = 'cancelled', admin_note = 'Paiement remboursé : ' || p_motif,
        decided_at = now(), decided_by = p_admin
    where id = v_cible and status in ('reserved', 'confirmed')
    returning session_id into v_session;
    if v_session is not null then
      perform public.release_presentiel_seat(v_session);
    end if;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.admin_rembourser_paiement(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_rembourser_paiement(text, uuid, uuid, text) to service_role;
