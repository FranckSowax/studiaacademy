-- ============================================================
-- Messagerie — journal de la diffusion multicanal
-- ============================================================
-- Spécification : docs/prompts/diffusion-studia-academy.md.
-- Les campagnes vivent dans wa_settings (clés « diffusion:1 » … « diffusion:12 »,
-- médiathèque « diffusion_media ») : table existante, aucune modification.
-- Ce journal garde chaque publication, même après suppression d'une campagne.
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.

CREATE TABLE IF NOT EXISTS public.playbook_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- « diffusion:N »
  ritual TEXT NOT NULL CHECK (char_length(ritual) BETWEEN 1 AND 60),
  -- « 🎓 Bureautique (2/5) · groupe 4 · statut 3 »
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  -- « cron » ou le nom de la personne qui a publié
  done_by TEXT CHECK (done_by IS NULL OR char_length(done_by) <= 120),
  done_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS playbook_log_ritual_done_at_idx ON public.playbook_log (ritual, done_at DESC);

ALTER TABLE public.playbook_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.playbook_log FROM anon, authenticated;
