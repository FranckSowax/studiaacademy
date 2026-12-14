-- ============================================================
-- Agent marketing : vote du groupe WhatsApp sur chaque publication
-- ============================================================
-- Un vote par membre et par publication (modifiable tant que la publication est en attente).
-- La publication passe « valide » à 3 validations, « refuse » quand 3 validations deviennent impossibles.
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.

CREATE TABLE IF NOT EXISTS public.marketing_votes (
  post_id UUID NOT NULL REFERENCES public.marketing_posts(id) ON DELETE CASCADE,
  -- numéro WhatsApp du votant, format international sans « + »
  votant TEXT NOT NULL CHECK (votant ~ '^[1-9][0-9]{7,14}$'),
  vote TEXT NOT NULL CHECK (vote IN ('valide', 'refuse')),
  commentaire TEXT CHECK (commentaire IS NULL OR char_length(commentaire) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, votant)
);

ALTER TABLE public.marketing_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_votes FROM anon, authenticated;
