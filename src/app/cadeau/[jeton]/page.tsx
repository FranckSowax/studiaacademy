import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Gift } from 'lucide-react'
import { ActiverCadeau } from '@/components/cadeaux/ActiverCadeau'
import { lireCadeauParJeton } from '@/lib/cadeaux/activation'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

// WHY: le titre est neutre et la page n'est pas indexée : le lien est personnel.
export const metadata: Metadata = {
  title: 'Votre cadeau | Studia Academy',
  robots: { index: false },
}

const LIEN =
  'mt-5 inline-flex w-full items-center justify-center rounded-xl bg-[#e97e42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d56f37]'

/**
 * Page d'un bénéficiaire : ce qu'on lui offre, de la part de qui, et le bouton
 * pour activer son cadeau. Un lien inconnu ou désactivé répond « introuvable ».
 * Le jeton ne sort jamais de cette adresse : il n'est ni journalisé ni recopié.
 */
export default async function CadeauPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const cadeau = await lireCadeauParJeton(jeton)
  if (!cadeau) notFound()

  // Pour savoir seulement s'il y a un compte connecté : rien d'autre n'est lu.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#f0ebe3] bg-white p-6 text-center shadow-sm">
        <Gift className="mx-auto mb-3 h-8 w-8 text-[#e97e42]" aria-hidden="true" />
        <p className="text-sm text-gray-600">
          {cadeau.prenom}, {cadeau.acheteur} vous offre
        </p>
        <h1 className="mt-1 font-heading text-xl font-bold text-gray-900">{cadeau.titre}</h1>
        {cadeau.rappel && <p className="mt-2 text-sm text-gray-600">{cadeau.rappel}</p>}

        {cadeau.message && (
          <blockquote className="mt-5 whitespace-pre-line rounded-xl border-l-4 border-[#e97e42] bg-[#fbf8f3] p-4 text-left text-sm text-gray-700">
            {cadeau.message}
          </blockquote>
        )}

        <div className="mt-6">
          {cadeau.etat === 'deja_active' && (
            <div role="status">
              <p className="text-sm font-semibold text-gray-900">Ce cadeau a déjà été activé.</p>
              <Link href={cadeau.suite} className={LIEN}>
                {cadeau.type === 'formation' ? 'Aller à la formation' : 'Voir les événements'}
              </Link>
            </div>
          )}

          {cadeau.etat === 'expire' && (
            <p role="status" className="text-sm text-gray-700">
              Cet événement est passé : ce cadeau ne peut plus être activé. Écrivez-nous sur WhatsApp.
            </p>
          )}

          {cadeau.etat === 'activable' && (
            <>
              <ActiverCadeau
                jeton={jeton}
                type={cadeau.type}
                connecte={Boolean(user)}
                prenom={cadeau.prenom}
                nom={cadeau.nom}
                phone={cadeau.phone}
                suite={cadeau.suite}
                rappel={cadeau.rappel}
              />
              {cadeau.type === 'formation' && cadeau.bilanPrevu && (
                <p className="mt-4 text-xs text-gray-500">
                  {cadeau.acheteur} recevra chaque semaine un bilan de votre progression dans cette formation.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
