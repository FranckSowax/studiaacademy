-- ============================================================
-- Messagerie — envois idempotents (copilote, phase 5)
-- ============================================================
-- Chaque envoi déclenché depuis l'écran porte un identifiant de demande.
-- La clé primaire garantit en base qu'une même demande (double-clic,
-- nouvel essai, requête rejouée) ne part qu'une fois.
-- Aucun corps de message n'est stocké : `result` ne garde que des
-- références (ex. identifiant de panier).
-- Additive et idempotente. Retour arrière : docs/copilote/phase-5.md.
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.

CREATE TABLE IF NOT EXISTS public.wa_send_requests (
  request_id UUID PRIMARY KEY,
  conversation_id UUID REFERENCES public.wa_conversations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'library', 'selection', 'cover', 'cart')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  result JSONB,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS wa_send_requests_conversation_idx
  ON public.wa_send_requests (conversation_id, created_at DESC);

DROP TRIGGER IF EXISTS wa_send_requests_touch ON public.wa_send_requests;
CREATE TRIGGER wa_send_requests_touch
  BEFORE UPDATE ON public.wa_send_requests
  FOR EACH ROW EXECUTE FUNCTION public.wa_touch_updated_at();

ALTER TABLE public.wa_send_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_send_requests FROM anon, authenticated;
