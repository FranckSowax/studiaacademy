export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { estJeton } from '@/lib/formateur/depots-regles'
import { lireEssai } from '@/lib/formateur/essais'
import { etatEssai, FORMATION_ESSAI } from '@/lib/formateur/essais-regles'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Votre essai de 24 h — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const LECTURES_PAR_IP: RateLimitRule = { limit: 300, windowSeconds: 3600 }
const BOUTON = 'inline-flex rounded-xl bg-[#a84d16] px-6 py-3.5 font-semibold text-white hover:bg-[#8a3d12]'

/** /formateurs/essai/<jeton> — démarrer, reprendre ou conclure l'essai d'une formation interactive. */
export default async function EssaiPage({ params, searchParams }: { params: Promise<{ jeton: string }>; searchParams: Promise<{ erreur?: string }> }) {
  const [{ jeton }, { erreur: refus }] = await Promise.all([params, searchParams])
  if (!estJeton(jeton)) notFound()
  const permis = await consumeRateLimit(`essai-lecture:ip:${await currentClientIp()}`, LECTURES_PAR_IP)
  const { essai, erreur } = permis ? await lireEssai(createAdminClient(), jeton) : { essai: null, erreur: true }
  if (erreur) {
    return (
      <div className="mx-auto max-w-xl px-6 pb-24 pt-36">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Essai momentanément indisponible</h1>
        <p className="mt-2 text-gray-600">Réessayez dans quelques minutes.</p>
      </div>
    )
  }
  if (!essai) notFound()
  const etat = etatEssai(essai, new Date())

  return (
    <div className="mx-auto max-w-xl px-6 pb-24 pt-36">
      <h1 className="font-heading text-3xl font-extrabold text-gray-900">
        {etat === 'termine' ? 'Votre essai est terminé' : `Votre essai de ${FORMATION_ESSAI.titre}`}
      </h1>
      {etat === 'termine' ? (
        <>
          <p className="mt-4 text-lg text-gray-700">Imaginez vos participants dans votre propre formation, avec la même interactivité.</p>
          <Link href="/formateurs#deposer" className={`mt-7 ${BOUTON}`}>Décrire ma formation</Link>
        </>
      ) : (
        <>
          <p className="mt-4 text-lg text-gray-700">
            {etat === 'pret' ? (
              'Vous avez 24 h pour suivre la formation comme vos participants la vivraient. Le temps part quand vous l’ouvrez.'
            ) : (
              <>
                Votre accès est ouvert jusqu’au{' '}
                <strong>{new Date(essai.fin_le ?? '').toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })}</strong>.
              </>
            )}
          </p>
          <p className="mt-3 text-gray-600">Prenez un ordinateur avec un clavier : la formation apprend à taper et à utiliser les raccourcis.</p>
          {refus && <p role="alert" className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Studia Live ne répond pas pour le moment. Vos 24 h ne sont pas entamées par cet échec. Réessayez dans un instant.</p>}
          <form method="post" action={`/formateurs/essai/${jeton}/ouvrir`} className="mt-7">
            <button type="submit" className={BOUTON}>{etat === 'pret' ? 'Commencer mes 24 h' : 'Reprendre la formation'}</button>
          </form>
          <p className="mt-6 text-sm text-gray-500">Gardez cette page : elle vous permet de revenir sur un autre appareil.</p>
        </>
      )}
    </div>
  )
}
