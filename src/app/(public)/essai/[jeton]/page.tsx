export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FORMATION_ESSAI } from '@/lib/essais/regles'
import { estJeton } from '@/lib/formateur/depots-regles'
import { WHATSAPP_NUMBER } from '@/lib/formations-ia'
import { etatEssaiProspect, lireEssaiProspect } from '@/lib/prospection/essais'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Votre essai de 48 h — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const LECTURES_PAR_IP: RateLimitRule = { limit: 300, windowSeconds: 3600 }
const BOUTON = 'inline-flex rounded-xl bg-[#a84d16] px-6 py-3.5 font-semibold text-white hover:bg-[#8a3d12]'
const BOUTON_SECOND = 'inline-flex rounded-xl border-2 border-[#a84d16] px-6 py-3 font-semibold text-[#a84d16] hover:bg-[#fff1e7]'

/** Page de vente de la formation essayée ; la liste des formations si elle n'est pas en ligne. */
async function lienFormation(admin: ReturnType<typeof createAdminClient>, code: string): Promise<string> {
  const { data } = await admin.from('formations').select('slug').eq('live_code', code).eq('is_published', true).limit(1).maybeSingle()
  return data?.slug ? `/formations/en-ligne/${encodeURIComponent(data.slug as string)}` : '/formations/en-ligne'
}

/**
 * /essai/<jeton> — commencer, reprendre ou conclure l'essai de 48 h d'un prospect.
 * Afficher la page ne démarre rien : seul le bouton (POST) lance les 48 h.
 */
export default async function EssaiProspectPage({ params, searchParams }: { params: Promise<{ jeton: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const [{ jeton }, { erreur: refus }] = await Promise.all([params, searchParams])
  if (!estJeton(jeton)) notFound()
  const permis = await consumeRateLimit(`essai-lecture:ip:${await currentClientIp()}`, LECTURES_PAR_IP)
  const admin = createAdminClient()
  const { essai, erreur } = permis ? await lireEssaiProspect(admin, jeton) : { essai: null, erreur: true }
  if (erreur) {
    return (
      <div className="mx-auto max-w-xl px-6 pb-24 pt-36">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Essai momentanément indisponible</h1>
        <p className="mt-2 text-gray-600">Réessayez dans quelques minutes.</p>
      </div>
    )
  }
  if (!essai) notFound()
  const etat = etatEssaiProspect(essai, new Date())

  if (etat === 'termine' || etat === 'expire') {
    const texte = encodeURIComponent(`Bonjour, j’ai reçu un essai de ${FORMATION_ESSAI.titre} et je souhaite en parler.`)
    return (
      <div className="mx-auto max-w-xl px-6 pb-24 pt-36">
        <h1 className="font-heading text-3xl font-extrabold text-gray-900">{etat === 'termine' ? 'Votre essai est terminé' : 'Votre essai a expiré'}</h1>
        <p className="mt-4 text-lg text-gray-700">
          {etat === 'termine'
            ? `Vous pouvez continuer avec la formation ${FORMATION_ESSAI.titre} complète, ou nous en parler pour vos équipes.`
            : 'Il n’a pas été commencé dans les 30 jours. Écrivez-nous si vous souhaitez encore essayer la formation.'}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href={await lienFormation(admin, essai.live_code)} className={BOUTON}>Voir la formation complète</Link>
          <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${texte}`} target="_blank" rel="noreferrer" className={BOUTON_SECOND}>Nous écrire sur WhatsApp</a>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-6 pb-24 pt-36">
      <h1 className="font-heading text-3xl font-extrabold text-gray-900">Votre essai de {FORMATION_ESSAI.titre}</h1>
      <p className="mt-4 text-lg text-gray-700">
        {etat === 'pret' ? (
          'Vous avez 48 h pour découvrir la formation aux raccourcis clavier. Le temps part quand vous la commencez, pas avant.'
        ) : (
          <>
            Votre accès est ouvert jusqu’au{' '}
            <strong>{new Date(essai.fin_le ?? '').toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })}</strong> (heure de Libreville).
          </>
        )}
      </p>
      <p className="mt-3 text-gray-600">Un ordinateur avec un clavier est nécessaire : la formation ne se suit pas sur un téléphone.</p>
      {refus && <p role="alert" className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">La formation ne s’ouvre pas pour le moment. Cet échec n’entame pas vos 48 h. Réessayez dans un instant.</p>}
      <form method="post" action={`/essai/${jeton}/ouvrir`} className="mt-7">
        <button type="submit" className={BOUTON}>{etat === 'pret' ? 'Commencer mon essai' : 'Reprendre la formation'}</button>
      </form>
      <p className="mt-6 text-sm text-gray-500">Gardez cette page : elle vous permet de revenir pendant l’essai.</p>
    </div>
  )
}
