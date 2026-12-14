// ============================================
// Agent marketing : stockage et envoi WhatsApp (serveur uniquement)
// ============================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { getAppConfig } from '@/lib/config/app-config'
import { mediaKindForMime, readLibraryFile } from '@/lib/inbox/library'
import { cleAgent } from '@/lib/prospection/regles'
import { sendMediaToChat, sendTextToChat } from '@/lib/whatsapp'
import { lienValidation, messageValidation, validationChatId, type PostEntree, type Statut } from './agent'

type Client = SupabaseClient

export interface EnvoiResultat {
  numero: number
  id?: string
  ok: boolean
  error?: string
}

/**
 * Enregistre les publications d'un lot puis envoie chacune, seule, au numéro de validation :
 * les médias d'abord, puis le texte avec le lien signé. Une publication déjà enregistrée
 * (même lot, même numéro) et encore en attente est remplacée ; décidée, elle est refusée.
 */
export async function soumettreLot(client: Client, lot: string, posts: PostEntree[]): Promise<EnvoiResultat[]> {
  const chatId = validationChatId()
  const secret = cleAgent()
  if (!chatId || !secret) return posts.map((p) => ({ numero: p.numero, ok: false, error: 'Validation WhatsApp non configurée.' }))
  const base = getAppConfig().brand.siteUrl
  const out: EnvoiResultat[] = []
  for (const p of posts) {
    const { data: existant } = await client.from('marketing_posts').select('id, statut').eq('lot', lot).eq('numero', p.numero).maybeSingle()
    if (existant && existant.statut !== 'en_attente') {
      out.push({ numero: p.numero, id: String(existant.id), ok: false, error: `Déjà ${existant.statut} : changer de numéro.` })
      continue
    }
    const ligne = { lot, numero: p.numero, canaux: p.canaux, texte: p.texte, sondage: p.sondage, media_ids: p.media_ids, publier_le: p.publier_le, statut: 'en_attente' }
    const { data, error } = existant
      ? await client.from('marketing_posts').update(ligne).eq('id', existant.id).select('id').single()
      : await client.from('marketing_posts').insert(ligne).select('id').single()
    if (error || !data) {
      out.push({ numero: p.numero, ok: false, error: `Enregistrement impossible (${error?.code ?? ''}).` })
      continue
    }
    const id = String(data.id)
    try {
      for (const mid of p.media_ids) {
        const f = await readLibraryFile(mid)
        if (f) await sendMediaToChat(chatId, mediaKindForMime(f.mime), { mimetype: f.mime, filename: f.filename, base64: Buffer.from(f.bytes).toString('base64') })
      }
      await sendTextToChat(chatId, messageValidation(p, lot, lienValidation(base, secret, id)))
      await client.from('marketing_posts').update({ envoye_validation_le: new Date().toISOString() }).eq('id', id)
      out.push({ numero: p.numero, id, ok: true })
    } catch (e) {
      out.push({ numero: p.numero, id, ok: false, error: `WhatsApp : ${String((e as Error).message).slice(0, 200)}` })
    }
  }
  return out
}

export async function lirePosts(client: Client, filtre: { statut?: Statut; lot?: string }) {
  let q = client.from('marketing_posts').select('*').order('lot', { ascending: false }).order('numero').limit(200)
  if (filtre.statut) q = q.eq('statut', filtre.statut)
  if (filtre.lot) q = q.eq('lot', filtre.lot)
  const { data, error } = await q
  return error ? null : data
}

export async function lirePost(client: Client, id: string) {
  const { data } = await client.from('marketing_posts').select('*').eq('id', id).maybeSingle()
  return data
}

/** Décision de Franck (page /valider-post). Seule une publication en attente peut être décidée. */
export async function deciderPost(client: Client, id: string, decision: 'valide' | 'refuse', commentaire: string | null): Promise<boolean> {
  const { data, error } = await client
    .from('marketing_posts')
    .update({ statut: decision, decide_le: new Date().toISOString(), commentaire: commentaire?.trim().slice(0, 1000) || null })
    .eq('id', id)
    .eq('statut', 'en_attente')
    .select('id')
  return !error && (data?.length ?? 0) === 1
}

/** Compte rendu de publication par l'agent : seule une publication validée peut passer « publie » ou « echec ». */
export async function marquerPublication(client: Client, id: string, statut: 'publie' | 'echec', publication: Record<string, unknown>): Promise<'ok' | 'non_valide' | 'erreur'> {
  const post = await lirePost(client, id)
  if (!post) return 'erreur'
  if (!['valide', 'echec', 'publie'].includes(String(post.statut))) return 'non_valide'
  const { error } = await client
    .from('marketing_posts')
    .update({ statut, publication: { ...(post.publication as object), ...publication } })
    .eq('id', id)
  return error ? 'erreur' : 'ok'
}
