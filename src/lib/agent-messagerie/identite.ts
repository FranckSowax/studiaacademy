import type { InboxIdentity } from '@/lib/inbox/identity'

/** Auteur des réponses de l'agent du Terminal dans wa_messages.sent_by et le journal. */
export const AGENT_TERMINAL: InboxIdentity = { id: 'agent-terminal', name: 'Agent IA', role: 'collab' }
