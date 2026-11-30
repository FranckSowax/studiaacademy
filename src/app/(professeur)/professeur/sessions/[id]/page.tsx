export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireResultatsSession } from '@/lib/formateur/sessions'
import { RECOMMANDATION_LABELS, entier, jourLong, noteSur, pct } from '@/lib/studia-live/suivi-regles'

export const metadata: Metadata = { title: 'Résultats de la session | Studia Academy' }

const CARTE = 'rounded-2xl border border-[#f0ebe3] bg-white p-5'
const TH = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-500'
const TD = 'px-3 py-2 text-sm text-gray-700'

/**
 * Résultats d'une session clôturée. 404 si le formateur ne l'a pas animée,
 * même si l'identifiant existe.
 */
export default async function ResultatsSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { id } = await params
  const resultats = await lireResultatsSession(acces.fiche, id)
  if (!resultats) notFound()
  const { session, indicateurs, activites, participants } = resultats

  const chiffres = [
    { libelle: 'Participants', valeur: entier(session.participants) },
    { libelle: 'Réussite', valeur: pct(session.reussite) },
    { libelle: 'Participation', valeur: pct(session.participation) },
    { libelle: 'Satisfaction', valeur: noteSur(session.satisfaction, 5) },
  ]
  const effectifs = indicateurs?.effectifs
  const recommandations = indicateurs?.recommandations ?? []

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/professeur/sessions" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
          Mes sessions
        </Link>
        <h1 className="mt-2 font-heading text-2xl font-bold text-gray-900">{session.titre}</h1>
        <p className="text-sm text-gray-500">
          {session.date ? jourLong(session.date) : 'Date inconnue'}
          {session.formation ? ` · ${session.formation}` : ''} · code {session.code}
        </p>
      </div>

      <section aria-label="Résultats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {chiffres.map((c) => (
          <div key={c.libelle} className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-4">
            <p className="text-xl font-bold tabular-nums text-gray-900">{c.valeur}</p>
            <p className="text-xs text-gray-600">{c.libelle}</p>
          </div>
        ))}
      </section>

      {effectifs && (
        <p className="text-sm text-gray-600">
          {entier(effectifs.inscrits)} inscrits · {entier(effectifs.actifs)} actifs · {entier(effectifs.evalues)} évalués
        </p>
      )}

      {indicateurs?.synthese && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Synthèse</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{indicateurs.synthese}</p>
        </section>
      )}

      {recommandations.length > 0 && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Recommandations</h2>
          {(['priorite', 'conseil', 'atout'] as const).map((type) => {
            const lignes = recommandations.filter((r) => r.type === type)
            if (lignes.length === 0) return null
            return (
              <div key={type} className="mt-3">
                <h3 className="text-sm font-semibold text-gray-700">{RECOMMANDATION_LABELS[type]}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">
                  {lignes.map((r, i) => (
                    <li key={i}>
                      {r.axe ? <strong>{r.axe} : </strong> : null}
                      {r.texte}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </section>
      )}

      {activites.length > 0 && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Activités jouées</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Activité</th>
                  <th className={TH}>Réponses</th>
                  <th className={TH}>Bonnes réponses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe3]">
                {activites.map((a) => (
                  <tr key={a.id}>
                    <td className={TD}>{a.titre}</td>
                    <td className={TD}>{entier(a.nb_reponses)}</td>
                    <td className={TD}>{pct(a.taux_bonne_reponse)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={CARTE}>
        <h2 className="font-heading text-lg font-bold text-gray-900">Participants ({participants.length})</h2>
        {participants.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Aucun participant enregistré.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Rang</th>
                  <th className={TH}>Prénom</th>
                  <th className={TH}>Réussite</th>
                  <th className={TH}>Participation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe3]">
                {participants.map((p, i) => (
                  <tr key={i}>
                    <td className={TD}>{entier(p.rang)}</td>
                    <td className={`${TD} font-medium text-gray-900`}>{p.prenom}</td>
                    <td className={TD}>{pct(p.reussite)}</td>
                    <td className={TD}>{pct(p.participation)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
