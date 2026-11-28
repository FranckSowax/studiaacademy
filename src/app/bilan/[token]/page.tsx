export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { BilanFormationActions } from '@/components/entreprise/BilanFormationActions'
import { lireEtatFormations } from '@/lib/entreprise/sondage-acces'
import { BilanView } from '@/components/entreprise/BilanView'
import { lireBilanPublic } from '@/lib/entreprise/bilan-acces'
import { CONTACT_STUDIA } from '@/lib/entreprise/bilan'
import { createAdminClient } from '@/lib/supabase/admin'

// Page privée par lien secret : jamais indexée, et le lien ne part pas
// dans l'en-tête Referer si le lecteur clique vers un autre site.
export const metadata: Metadata = {
  title: 'Bilan de formation — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

/**
 * Bilan de formation remis à la direction d'une entreprise, lisible sans
 * compte grâce au jeton du lien. Seul le bilan correspondant à ce jeton
 * est lu (côté serveur) ; il ne contient que des données agrégées.
 */
export default async function BilanPublicPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ f?: string; a?: string }>
}) {
  const { token } = await params
  const admin = createAdminClient()
  const resultat = await lireBilanPublic(admin, token)

  if (!resultat) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
          <h1 className="mt-3 text-xl font-bold text-gray-900">Ce lien n’est plus valable</h1>
          <p className="mt-2 text-sm text-gray-600">
            Le bilan a peut-être expiré ou été remplacé par une version plus récente. Écrivez-nous pour en recevoir un nouveau :{' '}
            <a href={`mailto:${CONTACT_STUDIA}`} className="font-medium text-[#a84d16] underline underline-offset-2">{CONTACT_STUDIA}</a>.
          </p>
        </div>
      </main>
    )
  }

  // État vivant des formations : décisions de la direction et sondages ouverts.
  const etats = await lireEtatFormations(
    admin,
    resultat.bilan.formations.map((f) => f.proposition_id).filter((v): v is string => !!v),
  )
  // Bouton cliqué dans l'e-mail : proposé à la confirmation, jamais appliqué à la lecture.
  const { f, a } = await searchParams
  const visee = f !== undefined && /^\d{1,2}$/.test(f) ? Number(f) : -1
  const demande = a === 'retenir' || a === 'ecarter' || a === 'sonder' ? a : null
  const h = await headers()
  const hote = h.get('x-forwarded-host') ?? h.get('host') ?? 'www.studia.academy'
  const origine = `${hote.startsWith('localhost') || hote.startsWith('127.0.0.1') ? 'http' : 'https'}://${hote}`

  return (
    <main className="min-h-screen bg-slate-50 py-0 sm:py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-4xl overflow-hidden bg-white sm:rounded-2xl sm:border print:rounded-none print:border-0">
        <BilanView
          bilan={resultat.bilan}
          expireLe={resultat.expire_le}
          actions={(index, formation) =>
            formation.proposition_id ? (
              <BilanFormationActions
                origine={origine}
                jeton={token}
                index={index}
                titre={formation.titre}
                decisionInitiale={etats[formation.proposition_id]?.decision ?? null}
                sondageInitial={etats[formation.proposition_id]?.sondage ?? null}
                resultats={etats[formation.proposition_id]?.resultats ?? { interesses: 0, pas_interesses: 0 }}
                demande={index === visee ? demande : null}
              />
            ) : null
          }
        />
      </div>
    </main>
  )
}
