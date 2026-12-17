-- ============================================================
-- Messagerie — copilote, phase 2 : coût de chaque analyse
-- ============================================================
-- Additive et idempotente. Le coût n'est jamais inventé : NULL quand le
-- fournisseur ne le donne pas et que les tarifs ne sont pas configurés.
-- Retour arrière : docs/copilote/phase-2.md.

ALTER TABLE public.wa_copilot_analyses
  ADD COLUMN IF NOT EXISTS input_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS output_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS cost_amount NUMERIC(12, 6),
  ADD COLUMN IF NOT EXISTS cost_currency TEXT;
