-- ============================================================
-- Studia Academy — offrir une formation
--
-- 1. cadeaux, cadeaux_beneficiaires : un achat et ses bénéficiaires.
--    Écrites et lues par le serveur seul (service_role).
-- 2. paiements_mobile_money accepte la cible « cadeau ».
-- 3. retenir_places_cadeau / annuler_cadeau : places d'un événement retenues
--    à la commande, libérées si le paiement n'aboutit pas.
-- 4. Les trois fonctions de paiement existantes apprennent la cible « cadeau ».
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261214120000_admin_paiements_acces.sql.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------
create table if not exists public.cadeaux (
  id                uuid primary key default gen_random_uuid(),
  cible_type        text not null check (cible_type in ('formation', 'evenement')),
  formation_id      uuid,
  session_id        uuid,
  acheteur_nom      text not null check (char_length(btrim(acheteur_nom)) between 1 and 120),
  acheteur_phone    text not null,
  acheteur_email    text,
  message           text check (message is null or char_length(message) <= 500),
  -- Figés à la commande, en FCFA entiers.
  prix_unitaire     integer not null check (prix_unitaire > 0),
  nb_beneficiaires  integer not null check (nb_beneficiaires between 1 and 10),
  montant           integer not null check (montant > 0),
  statut            text not null default 'en_attente_paiement'
    check (statut in ('en_attente_paiement', 'paye', 'annule')),
  -- Bilan hebdomadaire envoyé à l'acheteur (tâche 8 bis).
  paye_le           timestamptz,
  dernier_bilan_le  timestamptz,
  bilans_clos       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((cible_type = 'formation' and formation_id is not null and session_id is null)
      or (cible_type = 'evenement' and session_id is not null and formation_id is null))
);

create index if not exists cadeaux_statut_idx on public.cadeaux (statut, created_at desc);

create table if not exists public.cadeaux_beneficiaires (
  id                uuid primary key default gen_random_uuid(),
  cadeau_id         uuid not null references public.cadeaux (id) on delete cascade,
  prenom            text not null check (char_length(btrim(prenom)) between 1 and 60),
  nom               text not null check (char_length(btrim(nom)) between 1 and 60),
  email             text,
  phone             text,
  -- Empreinte SHA-256 du jeton du lien ; le jeton lui-même n'est jamais stocké.
  jeton_hash        text unique check (jeton_hash is null or jeton_hash ~ '^[a-f0-9]{64}$'),
  statut            text not null default 'en_attente'
    check (statut in ('en_attente', 'envoye', 'active', 'annule')),
  email_envoye      boolean,
  whatsapp_envoye   boolean,
  envoye_le         timestamptz,
  active_le         timestamptz,
  active_par        uuid references auth.users (id) on delete set null,
  enrollment_id     uuid,
  reservation_id    uuid,
  created_at        timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create index if not exists cadeaux_beneficiaires_cadeau_idx on public.cadeaux_beneficiaires (cadeau_id);

alter table public.cadeaux enable row level security;
alter table public.cadeaux_beneficiaires enable row level security;
revoke all on public.cadeaux from anon, authenticated;
revoke all on public.cadeaux_beneficiaires from anon, authenticated;

drop trigger if exists cadeaux_updated_at on public.cadeaux;
create trigger cadeaux_updated_at
  before update on public.cadeaux
  for each row execute function public.update_updated_at_column();

-- ------------------------------------------------------------
-- 2. Le registre des paiements accepte la cible « cadeau »
-- ------------------------------------------------------------
alter table public.paiements_mobile_money
  drop constraint if exists paiements_mobile_money_cible_type_check;
alter table public.paiements_mobile_money
  add constraint paiements_mobile_money_cible_type_check
  check (cible_type in ('formation_enrollment', 'presentiel_reservation', 'cadeau'));

-- ------------------------------------------------------------
-- 3. Places d'un événement offert
-- ------------------------------------------------------------
-- Retient p_nb places, ou aucune : si une seule manque, celles déjà prises
-- sont rendues et la fonction répond false.
create or replace function public.retenir_places_cadeau(p_session_id uuid, p_nb integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prises integer := 0;
begin
  if p_nb is null or p_nb < 1 or p_nb > 10 then return false; end if;
  for i in 1..p_nb loop
    if public.reserve_presentiel_seat(p_session_id) is not true then
      for j in 1..v_prises loop
        perform public.release_presentiel_seat(p_session_id);
      end loop;
      return false;
    end if;
    v_prises := v_prises + 1;
  end loop;
  return true;
end;
$$;

revoke all on function public.retenir_places_cadeau(uuid, integer) from public, anon, authenticated;
grant execute on function public.retenir_places_cadeau(uuid, integer) to service_role;

-- Annule un cadeau encore impayé : ses bénéficiaires sont annulés et, pour un
-- événement, ses places sont rendues. Sans effet s'il est déjà payé ou annulé.
-- Retour : true si le cadeau vient d'être annulé.
create or replace function public.annuler_cadeau(p_cadeau_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_session uuid;
  v_nb integer;
begin
  update public.cadeaux
  set statut = 'annule'
  where id = p_cadeau_id and statut = 'en_attente_paiement'
  returning cible_type, session_id, nb_beneficiaires into v_type, v_session, v_nb;
  if v_type is null then return false; end if;

  update public.cadeaux_beneficiaires set statut = 'annule'
  where cadeau_id = p_cadeau_id and statut in ('en_attente', 'envoye');

  if v_type = 'evenement' then
    for i in 1..v_nb loop
      perform public.release_presentiel_seat(v_session);
    end loop;
  end if;
  return true;
end;
$$;

revoke all on function public.annuler_cadeau(uuid) from public, anon, authenticated;
grant execute on function public.annuler_cadeau(uuid) to service_role;

-- ------------------------------------------------------------
-- 4. Les fonctions de paiement apprennent la cible « cadeau »
-- ------------------------------------------------------------
-- Redéfinitions de 20261212120000_paiements_mobile_money.sql et de
-- 20261214120000_admin_paiements_acces.sql : corps identiques aux originaux,
-- hors de la branche « cadeau » ajoutée dans chacune.

-- a) Confirmation atomique (branche ajoutée : elsif v_type = 'cadeau').
-- Retour :
--   'confirme'      paiement confirmé, accès ouvert (inscription « active »,
--                   réservation « confirmed » ou cadeau « paye »)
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

-- b) Régulariser un paiement « à régulariser »
-- p_origine : 'inscription' (paiements_mobile_money) ou 'fia' (fia_paiements)
-- p_ouvrir  : true = ouvrir l'accès du dossier ; false = classer sans suite
-- Retour : 'ok' ou 'deja' (ligne déjà traitée : aucun effet).
-- Lève une exception (tout est annulé) si le dossier est introuvable ou si la
-- réservation a été annulée entre-temps (sa place a été libérée).
-- Branche ajoutée : if v_type = 'cadeau' (CADEAU_ANNULE si le cadeau est annulé).
-- Classer sans suite (p_ouvrir = false) un paiement de cadeau encore impayé
-- annule le cadeau et rend ses places.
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

-- c) Marquer un paiement remboursé et retirer l'accès lié
-- Le remboursement lui-même se fait hors de Studia. Retour :
--   'ok'              paiement marqué remboursé, accès / réservation / dossier retiré
--   'ok_sans_retrait' paiement marqué remboursé, dossier laissé tel quel : ce
--                     paiement n'avait pas ouvert l'accès (« à régulariser »),
--                     ou un autre paiement valide couvre le même dossier
--                     (double paiement)
--   'deja'            ligne déjà traitée : aucun effet
-- Branche ajoutée : if v_type = 'cadeau' (liens non activés désactivés).
-- Un paiement « à régulariser » remboursé sur un cadeau encore impayé annule le
-- cadeau (places rendues) avant de répondre 'ok_sans_retrait'.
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
