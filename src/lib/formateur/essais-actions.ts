'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { consumeRateLimit, currentClientIp, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { essaiDisponible, lienEssai } from './essais'
import { EssaiSchema, FORMATION_ESSAI, type SaisieEssai } from './essais-regles'

type Resultat = { ok: true; jeton: string | null } | { ok: false; error: string }
const PANNE: Resultat = { ok: false, error: 'Essai momentanément indisponible. Réessayez dans un instant.' }

async function envoyerLien(telephone: string, nom: string, jeton: string): Promise<boolean> {
  if (!(await consumeRateLimit(`wa:to:${telephone}`, RATE_LIMITS.whatsappPerRecipient))) return false
  const texte = `Bonjour ${nom.split(/\s+/)[0]},\nVoici votre essai de 24 h de la formation ${FORMATION_ESSAI.titre} sur Studia Live. Les 24 h partent de votre première ouverture :\n${lienEssai(jeton)}`
  return sendWhatsApp(telephone, texte).catch(() => false)
}

/**
 * Demande d'essai : un seul par numéro. Un nouveau numéro reçoit son jeton à
 * l'écran ; un numéro déjà connu ne reçoit son lien que sur WhatsApp.
 * WHY: rendre à l'écran le jeton d'un numéro connu donnerait l'essai d'une
 * autre personne à qui saisit son numéro.
 *
 * @example
 * const r = await demanderEssai({ nom: 'Awa', telephone: '077 00 00 00', src: null })
 */
export async function demanderEssai(saisie: SaisieEssai): Promise<Resultat> {
  const lu = EssaiSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, error: lu.error.issues[0]?.message ?? 'Formulaire invalide.' }
  if (!essaiDisponible()) return PANNE
  if (!(await consumeRateLimit(`essai-formateur:ip:${await currentClientIp()}`, RATE_LIMITS.essaiFormateurPerIp))) {
    return { ok: false, error: 'Trop de demandes. Réessayez plus tard.' }
  }
  const { nom, telephone, src } = lu.data
  const admin = createAdminClient()
  const jeton = randomBytes(24).toString('base64url')
  const { error } = await admin.from('formateur_essais').insert({ jeton, nom, telephone, src, live_code: FORMATION_ESSAI.code })
  if (!error) {
    await envoyerLien(telephone, nom, jeton)
    revalidatePath('/admin/formateurs/essais')
    return { ok: true, jeton }
  }
  if (error.code !== '23505') return PANNE

  const { data } = await admin.from('formateur_essais').select('jeton, nom').eq('telephone', telephone).maybeSingle()
  if (!data) return PANNE
  return (await envoyerLien(telephone, data.nom as string, data.jeton as string))
    ? { ok: true, jeton: null }
    : { ok: false, error: 'Ce numéro a déjà un essai, et nous n’avons pas pu renvoyer le lien. Cherchez-le dans vos messages WhatsApp de Studia Academy.' }
}
