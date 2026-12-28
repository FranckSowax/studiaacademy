export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { PlayCircle } from 'lucide-react'
import { ListeRessources } from '@/components/entreprise/ListeRessources'
import { MonDiagnostic } from '@/components/entreprise/MonDiagnostic'
import { avecRetour } from '@/lib/auth/retour'
import { lireEspaceDuCompte } from '@/lib/entreprise/ressources-acces'
import { lireContexteSuivi, lireTaches } from '@/lib/entreprise/suivi-acces'
import { echeanceCourante, etatEcheances } from '@/lib/entreprise/suivi-regles'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Mon suivi — Studia Academy', robots: { index: false, follow: false } }
const maintenant = () => Date.now()

/** Suivi d'une formation par le participant connecté : sa formation, son diagnostic, ses ressources et ses conseils. */
export default async function MonSuiviPage({ params }: { params: Promise<{ espaceId: string }> }) {
  const { espaceId } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(avecRetour('/login', `/dashboard/suivi/${espaceId}`))
  const admin = createAdminClient()
  const espace = await lireEspaceDuCompte(admin, espaceId, data.user.id)
  if (!espace) notFound()
  const [contexte, lecture] = await Promise.all([
    lireContexteSuivi(admin, espaceId, { id: data.user.id, email: data.user.email ?? null }),
    lireTaches(admin, espaceId, data.user.id),
  ])
  if (!contexte) notFound()
  // Sans la table du suivi, la formation et les ressources restent lisibles.
  if (!lecture.ok) console.error(`[suivi] lecture impossible (${lecture.code})`)
  const { formation } = contexte
  const echeances = etatEcheances(formation.date, maintenant())
  const reperes = [
    formation.date && new Date(`${formation.date.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }),
    formation.score > 0 && `${formation.score.toLocaleString('fr-FR')} points`,
    formation.rang && formation.nb_participants && `${formation.rang === 1 ? '1er' : `${formation.rang}e`} sur ${formation.nb_participants}`,
  ].filter(Boolean)

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="rounded-3xl border border-[#f0ebe3] bg-[#fbf8f3] p-5 sm:p-7">
        <p className="text-sm font-semibold text-[#a84d16]">Ma formation</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{espace.titre}</h1>
        {reperes.length > 0 && <p className="mt-2 text-sm text-gray-600">{reperes.join(' · ')}</p>}
        {espace.introduction && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-gray-700">{espace.introduction}</p>}
        {formation.lien_finale && (
          <a href={formation.lien_finale} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#a84d16] underline">
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            Revoir ma finale
          </a>
        )}
      </header>

      {lecture.ok ? (
        <MonDiagnostic
          espaceId={espaceId}
          taches={lecture.taches}
          echeances={echeances}
          courante={echeanceCourante(echeances)}
          suggestions={contexte.suggestions}
          rappel={contexte.rappel}
        />
      ) : (
        <p className="rounded-2xl border bg-white p-4 text-sm text-gray-700">Le diagnostic de vos tâches n’est pas disponible pour le moment. Vos ressources restent accessibles ci-dessous.</p>
      )}

      <div className="space-y-7 rounded-3xl border bg-white px-5 py-6 sm:px-7">
        <ListeRessources ressources={espace.ressources} baseFichier={`/dashboard/ressources/${espaceId}/fichier`} />
      </div>

      <p className="text-xs text-gray-500">
        Vos réponses sont lues par l’équipe Studia Academy, qui peut vous aider en cas de blocage. Votre entreprise ne reçoit que des chiffres d’ensemble, jamais votre nom.
      </p>
    </div>
  )
}
