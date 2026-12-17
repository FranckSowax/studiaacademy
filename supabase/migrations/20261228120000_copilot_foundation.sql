-- ============================================================
-- Messagerie — socle du copilote (phase 1)
-- ============================================================
-- Spécification : docs/copilote/profil-activite.md, guide docs/copilote/phase-1.md.
-- Additive : colonnes facultatives et nouvelles tables, rien n'est modifié ni
-- supprimé. Retour arrière : voir docs/copilote/phase-1.md §Retour arrière.
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.
-- Idempotente.

-- ------------------------------------------------------------
-- wa_conversations : état du copilote (copié pour filtrer sans jointure)
-- ------------------------------------------------------------
ALTER TABLE public.wa_conversations
  ADD COLUMN IF NOT EXISTS copilot_intent TEXT,
  ADD COLUMN IF NOT EXISTS copilot_pipeline TEXT
    CHECK (copilot_pipeline IS NULL OR copilot_pipeline IN ('individual', 'company')),
  ADD COLUMN IF NOT EXISTS copilot_stage TEXT,
  ADD COLUMN IF NOT EXISTS copilot_stage_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS copilot_lost_reason TEXT,
  -- Verrou d'analyse : horodatage de prise, repris une fois périmé (réglage lockSeconds)
  ADD COLUMN IF NOT EXISTS copilot_lock_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS wa_conversations_copilot_stage_idx
  ON public.wa_conversations (copilot_pipeline, copilot_stage);

-- ------------------------------------------------------------
-- wa_copilot_analyses : dernière analyse du copilote, une ligne par conversation
-- (remplacée à chaque analyse ; l'historique des coûts reste dans wa_conversation_analyses)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wa_copilot_analyses (
  conversation_id UUID PRIMARY KEY REFERENCES public.wa_conversations(id) ON DELETE CASCADE,
  -- COPILOT_SCHEMA_VERSION (src/lib/copilot/taxonomy.ts) au moment de l'analyse
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  -- Résultat APRÈS relecture stricte par le code
  result JSONB NOT NULL,
  model TEXT NOT NULL,
  analyzed_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS wa_copilot_analyses_touch ON public.wa_copilot_analyses;
CREATE TRIGGER wa_copilot_analyses_touch
  BEFORE UPDATE ON public.wa_copilot_analyses
  FOR EACH ROW EXECUTE FUNCTION public.wa_touch_updated_at();

-- ------------------------------------------------------------
-- wa_copilot_fields : corrections humaines, à part des résultats du modèle
-- (une ré-analyse ne les touche jamais)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wa_copilot_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.wa_conversations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('criterion', 'fact', 'intent')),
  key TEXT NOT NULL CHECK (char_length(key) BETWEEN 1 AND 40),
  state TEXT NOT NULL CHECK (state IN ('corrected', 'confirmed', 'cleared')),
  -- Valeur validée par src/lib/copilot/fields.ts (texte court ou nombre) ; NULL si effacée
  value JSONB,
  -- Auteur : identifiant du compte et nom affiché au moment de la correction
  author_id TEXT NOT NULL,
  author_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, kind, key)
);

DROP TRIGGER IF EXISTS wa_copilot_fields_touch ON public.wa_copilot_fields;
CREATE TRIGGER wa_copilot_fields_touch
  BEFORE UPDATE ON public.wa_copilot_fields
  FOR EACH ROW EXECUTE FUNCTION public.wa_touch_updated_at();

-- ------------------------------------------------------------
-- wa_copilot_audit : qui a fait quoi, sur quelle conversation
-- Jamais de corps de message ni de donnée personnelle (src/lib/copilot/audit-rules.ts).
-- Pas de clé étrangère : le journal survit à la suppression d'une conversation.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wa_copilot_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_name TEXT CHECK (actor_name IS NULL OR char_length(actor_name) <= 120),
  action TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 40),
  conversation_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS wa_copilot_audit_conversation_idx
  ON public.wa_copilot_audit (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wa_copilot_audit_created_idx
  ON public.wa_copilot_audit (created_at DESC);

-- Journal en ajout seul : une entrée ne se modifie pas.
CREATE OR REPLACE FUNCTION public.wa_copilot_audit_no_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'wa_copilot_audit est en ajout seul';
END;
$$;

DROP TRIGGER IF EXISTS wa_copilot_audit_no_update ON public.wa_copilot_audit;
CREATE TRIGGER wa_copilot_audit_no_update
  BEFORE UPDATE ON public.wa_copilot_audit
  FOR EACH ROW EXECUTE FUNCTION public.wa_copilot_audit_no_update();

-- ------------------------------------------------------------
-- Réglages : clé « copilot_settings » dans wa_settings (table existante),
-- relue et bornée par src/lib/copilot/settings-rules.ts. Rien à créer.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- RLS : activée, aucune policy → service_role uniquement
-- ------------------------------------------------------------
ALTER TABLE public.wa_copilot_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_copilot_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_copilot_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.wa_copilot_analyses FROM anon, authenticated;
REVOKE ALL ON public.wa_copilot_fields FROM anon, authenticated;
REVOKE ALL ON public.wa_copilot_audit FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.wa_copilot_audit_no_update() FROM anon, authenticated;
