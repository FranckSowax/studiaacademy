-- ============================================================
-- Studia Academy — gestion admin des paiements et des accès
--
-- 1. formation_enrollments.status accepte « revoked » (accès retiré par un
--    admin, distinct de « rejected » : demande refusée avant tout accès).
-- 2. Registres de paiement : auteur et date de la dernière action admin.
-- 3. admin_regulariser_paiement / admin_rembourser_paiement : le paiement et
--    le dossier qu'il règle changent dans la même transaction.
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261213120000_paiements_portail.sql.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Statut « revoked »
-- ------------------------------------------------------------
do $$
declare
  v_type text;
  v_udt text;
  v_con record;
begin
  select data_type, udt_name into v_type, v_udt
  from information_schema.columns
  where table_schema = 'public' and table_name = 'formation_enrollments' and column_name = 'status';

  if v_type = 'USER-DEFINED' then
    execute format('alter type public.%I add value if not exists %L', v_udt, 'revoked');
  else
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.formation_enrollments'::regclass
        and contype = 'c'
        -- Seulement une contrainte qui porte sur la colonne status et elle seule.
        and conkey = array[(
          select attnum from pg_attribute
          where attrelid = 'public.formation_enrollments'::regclass and attname = 'status'
        )]
    loop
      execute format('alter table public.formation_enrollments drop constraint %I', v_con.conname);
    end loop;
    alter table public.formation_enrollments
      add constraint formation_enrollments_status_check
      check (status in ('pending', 'active', 'rejected', 'completed', 'revoked'));
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. Trace des actions admin sur un paiement
-- ------------------------------------------------------------
alter table public.paiements_mobile_money
  add column if not exists traite_par uuid,
  add column if not exists traite_le timestamptz;

alter table public.fia_paiements
  add column if not exists traite_par uuid,
  add column if not exists traite_le timestamptz;

-- ------------------------------------------------------------
-- 3. Régulariser un paiement « à régulariser »
-- ------------------------------------------------------------
-- p_origine : 'inscription' (paiements_mobile_money) ou 'fia' (fia_paiements)
-- p_ouvrir  : true = ouvrir l'accès du dossier ; false = classer sans suite
-- Retour : 'ok' ou 'deja' (ligne déjà traitée : aucun effet).
-- Lève une exception (tout est annulé) si le dossier est introuvable ou si la
-- réservation a été annulée entre-temps (sa place a été libérée).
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
  if not p_ouvrir then return 'ok'; end if;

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

-- ------------------------------------------------------------
-- 4. Marquer un paiement remboursé et retirer l'accès lié
-- ------------------------------------------------------------
-- Le remboursement lui-même se fait hors de Studia. Retour :
--   'ok'              paiement marqué remboursé, accès / réservation / dossier retiré
--   'ok_sans_retrait' paiement marqué remboursé, dossier laissé tel quel : ce
--                     paiement n'avait pas ouvert l'accès (« à régulariser »),
--                     ou un autre paiement valide couvre le même dossier
--                     (double paiement)
--   'deja'            ligne déjà traitée : aucun effet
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
  if v_sans_acces or v_autre then return 'ok_sans_retrait'; end if;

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
