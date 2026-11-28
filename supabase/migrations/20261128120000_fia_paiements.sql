-- ============================================================
-- Formations IA — paiements Mobile Money via eBilling
-- ============================================================
-- Une ligne par facture eBilling (bill_id). Écrite et lue uniquement par le
-- serveur (service_role) : aucune policy client. La confirmation passe par
-- fia_confirmer_paiement, qui met à jour paiement et dossier dans la même
-- transaction et ne fait rien si le paiement est déjà confirmé.

CREATE TABLE IF NOT EXISTS public.fia_paiements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inscription_id UUID NOT NULL REFERENCES public.fia_inscriptions(id),
  bill_id TEXT NOT NULL UNIQUE,
  reference TEXT NOT NULL UNIQUE,
  -- Montant brut facturé, en FCFA entiers (avant commission eBilling).
  montant INTEGER NOT NULL CHECK (montant > 0),
  statut TEXT NOT NULL DEFAULT 'en_attente'
    CHECK (statut IN ('en_attente', 'paye', 'echec', 'rembourse')),
  methode TEXT NOT NULL CHECK (methode IN ('airtel_money', 'moov_money')),
  payer_msisdn TEXT NOT NULL,
  reference_psp TEXT,
  a_regulariser BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  date_confirmation TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Une seule facture en attente par dossier : un second clic relance le push
-- sur la même facture au lieu d'en créer une autre (risque de double paiement).
CREATE UNIQUE INDEX IF NOT EXISTS fia_paiements_un_en_attente
  ON public.fia_paiements (inscription_id) WHERE statut = 'en_attente';
CREATE INDEX IF NOT EXISTS fia_paiements_statut_idx ON public.fia_paiements (statut, created_at);
CREATE INDEX IF NOT EXISTS fia_paiements_inscription_idx ON public.fia_paiements (inscription_id);

ALTER TABLE public.fia_paiements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fia_paiements FROM anon, authenticated;

-- Confirmation atomique. Retour :
--   'confirme'      paiement confirmé et dossier passé à « payee »
--   'a_regulariser' argent reçu mais dossier non passé à « payee » (à traiter par l'équipe)
--   'deja'          paiement déjà confirmé : aucun effet
CREATE OR REPLACE FUNCTION public.fia_confirmer_paiement(
  p_paiement_id UUID,
  p_reference_psp TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inscription UUID;
  v_statut TEXT;
BEGIN
  -- Un échec reste confirmable : le client peut valider le push très tard.
  UPDATE public.fia_paiements
  SET statut = 'paye',
      reference_psp = COALESCE(p_reference_psp, reference_psp),
      date_confirmation = NOW(),
      updated_at = NOW()
  WHERE id = p_paiement_id AND statut IN ('en_attente', 'echec')
  RETURNING inscription_id INTO v_inscription;

  IF v_inscription IS NULL THEN
    RETURN 'deja';
  END IF;

  IF p_note IS NOT NULL THEN
    UPDATE public.fia_paiements
    SET a_regulariser = TRUE, notes = p_note
    WHERE id = p_paiement_id;
    RETURN 'a_regulariser';
  END IF;

  UPDATE public.fia_inscriptions
  SET statut = 'payee'
  WHERE id = v_inscription AND statut = 'en_attente_paiement'
  RETURNING statut INTO v_statut;

  IF v_statut IS NULL THEN
    SELECT statut INTO v_statut FROM public.fia_inscriptions WHERE id = v_inscription;
    UPDATE public.fia_paiements
    SET a_regulariser = TRUE,
        notes = 'Paiement reçu alors que le dossier était « ' || COALESCE(v_statut, 'introuvable') || ' »'
    WHERE id = p_paiement_id;
    RETURN 'a_regulariser';
  END IF;

  RETURN 'confirme';
END;
$$;

REVOKE ALL ON FUNCTION public.fia_confirmer_paiement(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fia_confirmer_paiement(UUID, TEXT, TEXT) TO service_role;
