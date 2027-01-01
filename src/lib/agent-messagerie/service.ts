// ============================================
// Agent messagerie du Terminal — lecture et réponse (serveur uniquement)
// ============================================
// Appelé par /api/agent/messagerie. Mêmes garde-fous que Jade : filtre des
// prix, dates, liens et promesses, envoi unique par message, journal sans texte.

import { z } from 'zod'
import { getAppConfig } from '@/lib/config/app-config'
import { lireConcoursPublies } from '@/lib/concours/service'
import type { Concours } from '@/lib/concours/regles'
import { REJECTION_REASONS } from '@/lib/copilot/reply-strategies'
import { logCopilotEvent } from '@/lib/copilot/service'
import { formatPhone, normalizeSearch } from '@/lib/inbox/list'
import { loadOffers, sendOffersFromInbox } from '@/lib/inbox/offers'
import type { Offer } from '@/lib/inbox/offers-rules'
import { envoyerAvecRepli, InboxSendError, recordSentMessage } from '@/lib/inbox/send'
import { isPoliteness } from '@/lib/inbox/politeness'
import { onceErrorStatus, runOnce } from '@/lib/inbox/send-requests'
import { ficheEnTexte, fichesCitees, pageConcours, problemeAvecFiches } from '@/lib/jade/concours'
import { jadeForcedOff, type ThreadLine } from '@/lib/jade/rules'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatNumber } from '@/lib/utils'
import { markChatSeen, sendTextToChat, WahaSendError } from '@/lib/whatsapp'
import { AGENT_TERMINAL } from './identite'
import { CLIENT_SILENCIEUX_MS, dernierDuClient, idEnvoi, noteAvec, raisonAttente, type RaisonAttente } from './regles'

type Db = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>
type Ligne = ThreadLine & { ref: string; type: string; media: string | null; auteur: string | null }

/** Conversations examinées, et rendues au plus, par relève. */
const LUES_MAX = 60
const A_TRAITER_MAX = 15
const FIL_MAX = 40
const OFFRES_MAX = 2

const s = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

async function lireFil(db: Db, id: string, limite = FIL_MAX): Promise<Ligne[]> {
  const { data, error } = await db
    .from('wa_messages')
    .select('id, public_ref, from_me, sent_by, sender_name, type, text, media_kind, sent_at')
    .eq('conversation_id', id)
    .order('sent_at', { ascending: false })
    .limit(limite)
  if (error) throw new Error('lecture du fil')
  return ((data ?? []) as Row[]).map((m) => ({
    id: String(m.id),
    ref: String(m.public_ref ?? m.id),
    fromMe: m.from_me === true,
    sentBy: s(m.sent_by),
    auteur: s(m.sender_name),
    type: String(m.type ?? 'text'),
    media: s(m.media_kind),
    text: s(m.text),
    sentAt: String(m.sent_at),
  }))
}

async function dernierJournal(db: Db, id: string, action: string): Promise<string | null> {
  const { data, error } = await db
    .from('wa_copilot_audit')
    .select('created_at')
    .eq('conversation_id', id)
    .eq('action', action)
    .order('created_at', { ascending: false })
    .limit(1)
  // WHY: sans journal, on ne sait pas si le client a dit STOP ; mieux vaut ne rien envoyer.
  if (error) throw new Error('lecture du journal')
  return s(((data ?? []) as Row[])[0]?.created_at)
}

async function examiner(db: Db, conv: Row, maintenant: Date, limite = FIL_MAX): Promise<{ lignes: Ligne[]; raison: RaisonAttente | null }> {
  const id = String(conv.id)
  const [lignes, transmisLe, stopLe] = await Promise.all([
    lireFil(db, id, limite),
    dernierJournal(db, id, 'agent.handover'),
    dernierJournal(db, id, 'jade.stop'),
  ])
  const raison = raisonAttente({
    statut: String(conv.status),
    attribueeA: s(conv.assigned_to),
    lignes,
    transmisLe,
    stop: stopLe !== null,
    maintenant,
  })
  return { lignes, raison }
}

const contenu = (l: Ligne) => l.text ?? `[${l.media ?? l.type} sans texte]`

function resume(conv: Row, lignes: readonly Ligne[], raison: RaisonAttente | null, maintenant: Date) {
  const client = dernierDuClient(lignes)
  return {
    id: String(conv.id),
    nom: s(conv.name),
    telephone: formatPhone(s(conv.phone)),
    statut: String(conv.status),
    dernier_message: client?.ref ?? null,
    extrait: client ? contenu(client).replace(/\s+/g, ' ').slice(0, 140) : null,
    attente_minutes: client ? Math.round((maintenant.getTime() - new Date(client.sentAt).getTime()) / 60_000) : null,
    a_traiter: raison === null,
    raison,
  }
}

/** Conversations qui attendent une réponse : à traiter par l'agent, ou laissées (avec la raison). */
export async function relever(db: Db = createAdminClient(), maintenant = new Date()) {
  const { data, error } = await db.from('wa_conversations').select('*').eq('status', 'open').order('last_message_at', { ascending: false }).limit(LUES_MAX)
  if (error) throw new Error('lecture des conversations')
  const vues = await Promise.all(
    ((data ?? []) as Row[]).map(async (c) => {
      const { lignes, raison } = await examiner(db, c, maintenant, 12)
      return resume(c, lignes, raison, maintenant)
    }),
  )
  const parAttente = [...vues].sort((a, b) => (b.attente_minutes ?? 0) - (a.attente_minutes ?? 0))
  return {
    heure: maintenant.toISOString(),
    jade_coupee: jadeForcedOff(),
    a_traiter: parAttente.filter((v) => v.a_traiter).slice(0, A_TRAITER_MAX),
    en_attente: parAttente.filter((v) => !v.a_traiter && v.raison !== 'trop_ancien'),
  }
}

/** Conversations rejouées au plus par un essai. */
const REJEU_MAX = 8

/**
 * Derniers échanges, même déjà répondus, pour un essai sans envoi : le dernier
 * vrai message de chaque client (ni « merci », ni vocal), à lire avec `jusqua`.
 */
export async function rejouer(db: Db = createAdminClient(), maintenant = new Date()) {
  const { data, error } = await db.from('wa_conversations').select('*').order('last_message_at', { ascending: false }).limit(LUES_MAX)
  if (error) throw new Error('lecture des conversations')
  const vues = await Promise.all(
    ((data ?? []) as Row[]).map(async (c) => {
      const lignes = await lireFil(db, String(c.id), 20)
      const client = dernierDuClient(lignes.filter((l) => l.text && !isPoliteness(l.text)))
      return client && maintenant.getTime() - new Date(client.sentAt).getTime() < CLIENT_SILENCIEUX_MS ? resume(c, [client], null, maintenant) : null
    }),
  )
  return { a_traiter: vues.filter((v) => v !== null).slice(0, REJEU_MAX) }
}

/** Recherche par numéro ou par nom. */
export async function chercher(recherche: string, db: Db = createAdminClient(), maintenant = new Date()) {
  const r = normalizeSearch(recherche)
  if (!r) return []
  // Le numéro est enregistré sans le 0 national : « 077 67 01 58 » se cherche par « 77670158 ».
  const chiffres = r.digits.replace(/^(?:00)?241/, '').replace(/^0+/, '')
  let q = db.from('wa_conversations').select('*')
  q = chiffres.length >= 3 ? q.ilike('phone', `%${chiffres}%`) : q.ilike('name', `%${r.text}%`)
  const { data, error } = await q.order('last_message_at', { ascending: false }).limit(10)
  if (error) throw new Error('recherche')
  return Promise.all(
    ((data ?? []) as Row[]).map(async (c) => {
      const { lignes, raison } = await examiner(db, c, maintenant, 12)
      return resume(c, lignes, raison, maintenant)
    }),
  )
}

/** Une offre en une ligne : les seuls prix, dates et liens que l'agent peut écrire. */
function offreEnTexte(o: Offer): string {
  return [
    o.title,
    o.subtitle,
    `prix : ${o.price > 0 ? `${formatNumber(o.price)} FCFA` : 'gratuit'}`,
    o.duration && `durée : ${o.duration}`,
    o.date && `date : ${new Date(o.date).toLocaleDateString('fr-FR', { timeZone: 'Africa/Libreville', day: 'numeric', month: 'long', year: 'numeric' })}`,
    o.place && `lieu : ${o.place}`,
    `page : ${o.url}`,
  ]
    .filter(Boolean)
    .join(' ; ')
}

async function lireConv(db: Db, id: string): Promise<Row | null> {
  const { data, error } = await db.from('wa_conversations').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error('lecture de la conversation')
  return data as Row | null
}

const siteUrl = () => getAppConfig().brand.siteUrl

/**
 * Tout ce qu'il faut pour répondre : le fil, les pages concours citées (ou demandées) et le catalogue.
 * `jusqua` (essai) : le fil s'arrête à ce message du client, sans la réponse donnée depuis.
 */
export async function dossier(id: string, slugs: readonly string[] = [], db: Db = createAdminClient(), maintenant = new Date(), jusqua: string | null = null) {
  const conv = await lireConv(db, id)
  if (!conv) return null
  const [examen, concours, offres] = await Promise.all([
    examiner(db, conv, maintenant),
    lireConcoursPublies(db).then((c) => c ?? []),
    loadOffers().catch((): Offer[] => []),
  ])
  // Du plus récent au plus ancien : on retire ce qui suit le message rejoué.
  const debut = jusqua ? examen.lignes.findIndex((l) => l.ref === jusqua) : 0
  if (debut < 0) return null
  const lignes = examen.lignes.slice(debut)
  const raison = jusqua ? null : examen.raison
  const dits = lignes.filter((l) => !l.fromMe && l.text).slice(0, 6).map((l) => l.text ?? '')
  const citees: Concours[] = slugs.length ? concours.filter((c) => slugs.includes(c.slug)) : fichesCitees(dits, concours)
  return {
    conversation: { ...resume(conv, lignes, raison, maintenant), note_interne: jusqua ? null : s(conv.note), attribuee_a: s(conv.assigned_name) },
    fil: [...lignes].reverse().map((l) => ({
      ref: l.ref,
      de: l.fromMe ? (l.auteur ?? 'Équipe (téléphone)') : 'Client',
      le: l.sentAt,
      texte: contenu(l),
    })),
    pages_concours: citees.map((c) => ({ slug: c.slug, texte: ficheEnTexte(c, siteUrl(), maintenant) })),
    autres_concours: concours.filter((c) => !citees.includes(c)).map((c) => ({ slug: c.slug, intitule: c.intitule })),
    offres: offres.map((o) => ({ cle: o.key, texte: offreEnTexte(o) })),
  }
}

const Ref = z.string().min(1).max(200)
const Slugs = z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(6).default([])
const Cles = z.array(z.string().max(80))

export const ActionAgentSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('repondre'),
    dernier_message: Ref,
    texte: z.string().trim().min(1).max(600),
    /** Pages concours et offres d'où viennent les chiffres et liens du texte. */
    concours: Slugs,
    offres: Cles.max(4).default([]),
    /** Offres dont la fiche complète (image, prix, lien) part après le texte. */
    fiches: Cles.max(OFFRES_MAX).default([]),
  }),
  z.object({ action: z.literal('transmettre'), dernier_message: Ref, motif: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal('classer'), dernier_message: Ref }),
  z.object({ action: z.literal('stop'), dernier_message: Ref }),
])
export type ActionAgent = z.infer<typeof ActionAgentSchema>

export type Resultat = { ok: true; [k: string]: unknown } | { ok: false; status: number; error: string }

const STOP_TEXTE = 'C’est noté, vous ne recevrez plus de message de notre part.'
const refus = (status: number, error: string): Resultat => ({ ok: false, status, error })

/**
 * Exécute une action de l'agent, après avoir revérifié que la conversation l'attend toujours.
 * `essai` : passe le texte au filtre, sans rien envoyer ni modifier.
 */
export async function agir(id: string, a: ActionAgent, db: Db = createAdminClient(), maintenant = new Date(), essai = false): Promise<Resultat> {
  const conv = await lireConv(db, id)
  if (!conv) return refus(404, 'Conversation introuvable.')
  const { lignes, raison } = await examiner(db, conv, maintenant)
  if (essai && a.action !== 'repondre') return { ok: true, essai: true }
  if (raison && !essai) return refus(409, `Conversation laissée : ${raison}.`)
  if (!essai && dernierDuClient(lignes)?.ref !== a.dernier_message) return refus(409, 'Le client a écrit depuis : relire la conversation.')

  const envoyer = async (texte: string) => {
    const chat = { id, chat_id: String(conv.chat_id) }
    await markChatSeen(chat.chat_id).catch(() => undefined)
    const { raw } = await envoyerAvecRepli(chat, (chatId) => sendTextToChat(chatId, texte))
    await recordSentMessage(raw, AGENT_TERMINAL)
  }
  const unique = (envoi: () => Promise<Row>) =>
    runOnce({ requestId: idEnvoi(id, a.dernier_message), conversationId: id, kind: 'text', actorId: AGENT_TERMINAL.id }, envoi, { ref: (v) => v, db })

  try {
    switch (a.action) {
      case 'classer': {
        const { error } = await db
          .from('wa_conversations')
          .update({ status: 'replied', unread_count: 0 })
          .eq('id', id)
          .eq('last_inbound_at', conv.last_inbound_at)
        if (error) throw new Error('classement')
        await logCopilotEvent({ actor: AGENT_TERMINAL, action: 'agent.close', conversationId: id }, db)
        return { ok: true }
      }
      case 'transmettre': {
        const quand = maintenant.toLocaleString('fr-FR', { timeZone: 'Africa/Libreville', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        const { error } = await db.from('wa_conversations').update({ note: noteAvec(s(conv.note), `[Agent IA, ${quand}] ${a.motif}`) }).eq('id', id)
        if (error) throw new Error('note')
        await logCopilotEvent({ actor: AGENT_TERMINAL, action: 'agent.handover', conversationId: id }, db)
        return { ok: true }
      }
      case 'stop': {
        const fait = await unique(async () => {
          // Le refus est inscrit avant l'envoi : il vaut même si la confirmation ne part pas.
          await logCopilotEvent({ actor: AGENT_TERMINAL, action: 'jade.stop', conversationId: id }, db)
          await envoyer(STOP_TEXTE)
          return {}
        })
        return { ok: true, deja_envoye: fait.replayed }
      }
      case 'repondre': {
        const offres = await loadOffers().catch((): Offer[] => [])
        const parCle = new Map(offres.map((o) => [o.key, o]))
        const cles = [...new Set([...a.offres, ...a.fiches])]
        if (cles.some((k) => !parCle.has(k))) return refus(422, 'Une offre citée n’existe pas au catalogue.')
        const publies = a.concours.length ? ((await lireConcoursPublies(db)) ?? []) : []
        const pages = publies.filter((c) => a.concours.includes(c.slug))
        if (pages.length !== new Set(a.concours).size) return refus(422, 'Une page concours citée n’est pas publiée.')
        const citees = cles.map((k) => parCle.get(k) as Offer)
        const probleme = problemeAvecFiches(
          a.texte,
          [...pages.map((c) => ficheEnTexte(c, siteUrl(), maintenant)), ...citees.map(offreEnTexte)],
          [...pages.map((c) => pageConcours(c, siteUrl())), ...citees.map((o) => o.url)],
        )
        if (probleme) return refus(422, `Texte refusé par le filtre : ${REJECTION_REASONS[probleme]}.`)
        if (essai) return { ok: true, essai: true }

        const fait = await unique(async () => {
          await envoyer(a.texte)
          if (a.fiches.length === 0) return { fiches: 0 }
          // WHY: le texte est parti ; un échec des fiches ne doit pas le faire renvoyer.
          try {
            await sendOffersFromInbox(AGENT_TERMINAL, id, { keys: [...new Set(a.fiches)], covers: true, assign: false })
            return { fiches: a.fiches.length }
          } catch {
            return { fiches: 0, fiches_en_echec: true }
          }
        })
        if (fait.replayed) return { ok: true, deja_envoye: true }
        await logCopilotEvent({ actor: AGENT_TERMINAL, action: 'agent.reply', conversationId: id, details: { offers: fait.value.fiches } }, db)
        return { ok: true, ...fait.value }
      }
    }
  } catch (error) {
    const status = onceErrorStatus(error)
    if (status) return refus(status, (error as Error).message)
    if (error instanceof InboxSendError || error instanceof WahaSendError) return refus(502, error.message)
    throw error
  }
}
