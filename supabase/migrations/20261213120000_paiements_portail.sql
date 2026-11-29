-- ============================================================
-- Studia Academy — paiement Mobile Money via le portail
--
-- Le paiement ne passe plus par une demande envoyée sur le téléphone : le
-- client est envoyé sur la page de paiement, puis notre serveur vérifie le
-- statut et le montant payé auprès du portail.
--
-- Conséquences sur fia_paiements et paiements_mobile_money :
--   * la ligne « en attente » est écrite AVANT la création de la facture,
--     donc bill_id n'est plus connu à l'insertion ;
--   * l'opérateur et le numéro ne sont plus demandés (le client les saisit
--     sur la page de paiement) : methode est renseignée à la confirmation ;
--   * post_url : adresse de la page de paiement, pour rouvrir la même facture ;
--   * montant_paye, reponse_psp : ce que le portail a confirmé (litiges).
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261128120000_fia_paiements.sql,
--             20261212120000_paiements_mobile_money.sql.
-- ============================================================

alter table public.fia_paiements
  alter column bill_id drop not null,
  alter column methode drop not null,
  alter column payer_msisdn drop not null;

alter table public.fia_paiements
  add column if not exists post_url text,
  add column if not exists montant_paye integer,
  add column if not exists reponse_psp jsonb;

alter table public.paiements_mobile_money
  alter column bill_id drop not null,
  alter column methode drop not null,
  alter column payer_msisdn drop not null;

alter table public.paiements_mobile_money
  add column if not exists post_url text,
  add column if not exists montant_paye integer,
  add column if not exists reponse_psp jsonb;
