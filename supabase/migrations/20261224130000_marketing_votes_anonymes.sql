-- Agent marketing : vote d'un clic, sans saisie de numéro.
-- Le votant est un identifiant anonyme (cookie du navigateur), plus un numéro de téléphone.
ALTER TABLE public.marketing_votes DROP CONSTRAINT IF EXISTS marketing_votes_votant_check;
ALTER TABLE public.marketing_votes ADD CONSTRAINT marketing_votes_votant_check CHECK (char_length(votant) BETWEEN 8 AND 64);
COMMENT ON COLUMN public.marketing_votes.votant IS 'identifiant anonyme du navigateur (cookie mv_votant)';
