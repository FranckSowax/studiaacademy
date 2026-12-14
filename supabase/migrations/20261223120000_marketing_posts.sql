-- ============================================================
-- Agent marketing (« Maya ») : publications à valider
-- ============================================================
-- Chaque publication préparée par l'agent est envoyée une à une sur WhatsApp au numéro de
-- validation, avec un lien signé « Valider / Refuser ». Rien n'est publié sans statut « valide ».
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.

CREATE TABLE IF NOT EXISTS public.marketing_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- « 2026-12-21 » : le lot du jour
  lot DATE NOT NULL,
  numero SMALLINT NOT NULL CHECK (numero BETWEEN 1 AND 200),
  -- linkedin, facebook, instagram, tiktok, diffusion, whatsapp…
  canaux TEXT[] NOT NULL DEFAULT '{}',
  texte TEXT NOT NULL CHECK (char_length(texte) BETWEEN 1 AND 5000),
  -- sondage éventuel : { "question": "...", "options": ["...", "..."] }
  sondage JSONB,
  -- fichiers de wa_media_library
  media_ids UUID[] NOT NULL DEFAULT '{}',
  publier_le TIMESTAMPTZ,
  statut TEXT NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'valide', 'refuse', 'publie', 'echec')),
  commentaire TEXT CHECK (commentaire IS NULL OR char_length(commentaire) <= 1000),
  decide_le TIMESTAMPTZ,
  envoye_validation_le TIMESTAMPTZ,
  -- identifiants de publication par canal : { "buffer": "...", "diffusion": 3 }
  publication JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lot, numero)
);

CREATE INDEX IF NOT EXISTS marketing_posts_statut_idx ON public.marketing_posts (statut, lot DESC);

ALTER TABLE public.marketing_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_posts FROM anon, authenticated;
