-- ============================================================
-- Messagerie — dossier du copilote : tâches, relances, lien entreprise (phase 6)
-- ============================================================
-- Guide : docs/copilote/phase-6.md. Additive et rejouable : une colonne
-- facultative et une nouvelle table, rien n'est modifié ni supprimé.
-- Écrit et lu uniquement par le serveur (clé de service) : RLS active, aucune policy.
--
-- Une relance n'est JAMAIS envoyée par le serveur : c'est une tâche datée
-- qui porte un brouillon ; un humain le relit et clique « Envoyer ».

-- ------------------------------------------------------------
-- wa_conversations : dossier entreprise relié (lien simple, sans synchronisation)
-- ------------------------------------------------------------
ALTER TABLE public.wa_conversations
  ADD COLUMN IF NOT EXISTS copilot_company_id UUID;

-- WHY: la clé étrangère n'est posée que si la table des dossiers existe
-- (une base de développement partielle peut ne pas l'avoir).
DO $$
BEGIN
  IF to_regclass('public.company_profiles') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wa_conversations_copilot_company_fk') THEN
    ALTER TABLE public.wa_conversations
      ADD CONSTRAINT wa_conversations_copilot_company_fk
      FOREIGN KEY (copilot_company_id) REFERENCES public.company_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS wa_conversations_copilot_company_idx
  ON public.wa_conversations (copilot_company_id)
  WHERE copilot_company_id IS NOT NULL;

-- ------------------------------------------------------------
-- wa_copilot_tasks : tâches datées liées à une conversation
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wa_copilot_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.wa_conversations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('follow_up', 'appointment', 'verification', 'transfer')),
  due_at TIMESTAMPTZ NOT NULL,
  label TEXT CHECK (label IS NULL OR char_length(label) <= 140),
  -- Brouillon porté par une relance (src/lib/copilot/task-rules.ts) ; jamais envoyé par le serveur
  draft TEXT CHECK (draft IS NULL OR char_length(draft) <= 2000),
  CHECK (kind <> 'follow_up' OR draft IS NOT NULL),
  -- Destinataire : identifiant de compte (texte, comme wa_conversations.assigned_to)
  assignee_id TEXT,
  assignee_name TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  close_reason TEXT CHECK (close_reason IS NULL OR close_reason IN ('done', 'cancelled', 'client_replied')),
  closed_at TIMESTAMPTZ,
  closed_by TEXT,
  created_by TEXT NOT NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS wa_copilot_tasks_conversation_idx
  ON public.wa_copilot_tasks (conversation_id, status);
-- « Mes actions du jour » : tâches ouvertes par échéance, puis par destinataire
CREATE INDEX IF NOT EXISTS wa_copilot_tasks_open_due_idx
  ON public.wa_copilot_tasks (due_at) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS wa_copilot_tasks_assignee_idx
  ON public.wa_copilot_tasks (assignee_id, due_at) WHERE status = 'open';

DROP TRIGGER IF EXISTS wa_copilot_tasks_touch ON public.wa_copilot_tasks;
CREATE TRIGGER wa_copilot_tasks_touch
  BEFORE UPDATE ON public.wa_copilot_tasks
  FOR EACH ROW EXECUTE FUNCTION public.wa_touch_updated_at();

-- ------------------------------------------------------------
-- RLS : activée, aucune policy → service_role uniquement
-- ------------------------------------------------------------
ALTER TABLE public.wa_copilot_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_copilot_tasks FROM anon, authenticated;
