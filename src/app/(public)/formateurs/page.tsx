export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { ArrowRight, MapPin, MonitorPlay, Sparkles } from 'lucide-react'
import { DepotForm } from '@/components/formateur/DepotForm'
import { lireConditions } from '@/lib/formateur/depots'
import { ETAPES_FORMATEUR, LIBELLES_FORMULE, lireSrc, type ConditionsFormateur } from '@/lib/formateur/depots-regles'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Formateurs : vendez votre formation | Studia Academy',
  description:
    'Déposez votre formation sur Studia Academy. Nous la mettons en vente en ligne, et vous donnez vos cours avec Studia Live, à distance ou dans nos locaux à Libreville.',
  alternates: { canonical: '/formateurs' },
}

const APPORTS = [
  { icone: Sparkles, titre: 'Une formation interactive', texte: 'À partir de vos supports, nous pouvons préparer des leçons, des quiz et des exercices que vos participants font sur leur téléphone.' },
  { icone: MonitorPlay, titre: 'Studia Live pour animer', texte: 'Quiz en direct, sondages, ateliers IA : vous pilotez la séance depuis votre console, et vos participants répondent depuis leur téléphone.' },
  { icone: MapPin, titre: 'Des locaux à Libreville', texte: 'Vous pouvez donner vos cours en présentiel dans nos salles.' },
]

/** Conditions saisies par l'admin, seulement celles qui sont renseignées. */
function conditionsAffichees(c: ConditionsFormateur): { titre: string; texte: string }[] {
  if (!c.afficher_public) return []
  const lignes: { titre: string; texte: string }[] = []
  if (c.part_en_ligne_pct) lignes.push({ titre: 'Votre part en ligne', texte: `${c.part_en_ligne_pct} % du prix de chaque vente.` })
  if (c.part_presentiel_pct) lignes.push({ titre: 'Votre part en présentiel', texte: `${c.part_presentiel_pct} % du prix de chaque place.` })
  if (c.locaux_mode) {
    const base = c.locaux_mode === 'inclus' ? 'Compris dans le partage des ventes : vous ne payez rien en plus.' : c.locaux_tarif_fcfa ? `${formatFcfa(c.locaux_tarif_fcfa)}.` : 'Payants.'
    lignes.push({ titre: 'Nos locaux', texte: [base, c.locaux_precision].filter(Boolean).join(' ') })
  }
  if (c.versement) lignes.push({ titre: 'Versement', texte: c.versement })
  return lignes
}

/** /formateurs — le process expliqué aux formateurs, et le dépôt d'une formation sans compte. */
export default async function FormateursPage({ searchParams }: { searchParams: Promise<{ src?: string | string[] }> }) {
  const { src } = await searchParams
  // Une panne laisse les conditions vides : la page dit alors qu'elles viennent avec l'accord.
  const { conditions } = await lireConditions(createAdminClient())
  const lignes = conditionsAffichees(conditions)

  return (
    <>
      <section className="bg-gradient-to-b from-[#fff7ed] to-white pb-14 pt-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h1 className="font-heading text-4xl font-extrabold leading-tight text-gray-900 md:text-5xl">Vendez votre formation sur Studia Academy</h1>
            <p className="mt-4 text-lg text-gray-600">
              Vous avez l’expertise et le contenu. Nous mettons votre formation en vente en ligne, et vous donnez vos cours
              avec Studia Live, à distance ou dans nos locaux à Libreville.
            </p>
            <a href="#deposer" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#a84d16] px-6 py-3.5 font-semibold text-white hover:bg-[#8a3d12]">
              Déposer ma formation
              <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8" aria-labelledby="etapes">
        <h2 id="etapes" className="font-heading text-2xl font-extrabold text-gray-900 md:text-3xl">Du dépôt à votre premier cours</h2>
        <ol className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {ETAPES_FORMATEUR.map((e, i) => (
            <li key={e.titre} className="flex gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff7ed] font-heading font-bold text-[#a84d16]" aria-hidden>
                {i + 1}
              </span>
              <div>
                <h3 className="font-heading font-bold text-gray-900">{e.titre}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{e.texte}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-[#f0ebe3] bg-[#fbf8f3]" aria-labelledby="formules">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <h2 id="formules" className="font-heading text-2xl font-extrabold text-gray-900 md:text-3xl">Deux façons de la proposer</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {Object.entries(LIBELLES_FORMULE).map(([cle, f]) => (
              <div key={cle} className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
                <h3 className="font-heading text-lg font-bold text-gray-900">{f.titre}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{f.texte}</p>
              </div>
            ))}
          </div>

          <h2 className="mt-14 font-heading text-2xl font-extrabold text-gray-900 md:text-3xl">Ce que nous mettons à votre disposition</h2>
          <ul className="mt-6 grid gap-8 md:grid-cols-3">
            {APPORTS.map((a) => (
              <li key={a.titre}>
                <a.icone className="h-6 w-6 text-[#e97e42]" aria-hidden />
                <h3 className="mt-3 font-heading font-bold text-gray-900">{a.titre}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{a.texte}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8" aria-labelledby="conditions">
        <h2 id="conditions" className="font-heading text-2xl font-extrabold text-gray-900 md:text-3xl">Les conditions</h2>
        {lignes.length > 0 && (
          <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {lignes.map((l) => (
              <div key={l.titre}>
                <dt className="font-heading font-bold text-gray-900">{l.titre}</dt>
                <dd className="mt-1 text-sm text-gray-600">{l.texte}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-4 max-w-3xl text-gray-600">
          Le prix de vente, votre part et l’usage des locaux sont écrits dans un accord que nous vous envoyons après l’étude de
          votre dossier. Vous l’acceptez ou vous demandez un changement. Déposer votre formation ne vous engage à rien.
        </p>
      </section>

      <section id="deposer" className="scroll-mt-20 border-t border-[#f0ebe3] bg-[#fbf8f3]" aria-labelledby="titre-depot">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <h2 id="titre-depot" className="font-heading text-2xl font-extrabold text-gray-900 md:text-3xl">Déposer ma formation</h2>
          <p className="mt-2 text-gray-600">Vous recevez ensuite un lien pour suivre votre dossier et lire notre réponse.</p>
          <div className="mt-8">
            <DepotForm src={lireSrc(src)} />
          </div>
        </div>
      </section>
    </>
  )
}
