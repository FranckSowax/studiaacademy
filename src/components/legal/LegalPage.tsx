import Link from 'next/link'
import type { ReactNode } from 'react'

export interface LegalSection {
  id: string
  titre: string
  contenu: ReactNode
}

/**
 * Mise en page commune des pages légales (confidentialité, conditions) :
 * titre, date de mise à jour, sommaire cliquable et sections numérotées.
 *
 * @example
 * <LegalPage titre="Conditions d'utilisation" miseAJour="12 décembre 2026" intro={…} sections={[…]} />
 */
export function LegalPage({
  titre,
  miseAJour,
  intro,
  sections,
}: {
  titre: string
  miseAJour: string
  intro: ReactNode
  sections: LegalSection[]
}) {
  return (
    <div className="bg-[#fbf8f3]">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-20">
        <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#a84d16]">Studia Academy</p>
        <h1 className="font-heading text-3xl font-extrabold leading-tight text-gray-900 md:text-4xl">{titre}</h1>
        <p className="mt-3 text-sm text-gray-500">Dernière mise à jour : {miseAJour}</p>
        <div className="mt-8 space-y-4 text-base leading-relaxed text-gray-700">{intro}</div>

        <nav aria-label="Sommaire" className="mt-10 rounded-2xl border border-[#f0ebe3] bg-white p-5">
          <p className="mb-3 text-sm font-semibold text-gray-900">Sommaire</p>
          <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-gray-600 hover:text-[#a84d16]">
                  {i + 1}. {s.titre}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-12 space-y-12">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="font-heading text-xl font-bold text-gray-900 md:text-2xl">
                {i + 1}. {s.titre}
              </h2>
              <div className="mt-4 space-y-3 text-base leading-relaxed text-gray-700 [&_a]:font-medium [&_a]:text-[#a84d16] [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-gray-900">
                {s.contenu}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-16 border-t border-[#f0ebe3] pt-6 text-sm text-gray-500">
          Voir aussi :{' '}
          <Link href="/privacy" className="text-[#a84d16] underline">
            Politique de confidentialité
          </Link>{' '}
          ·{' '}
          <Link href="/terms" className="text-[#a84d16] underline">
            Conditions d&apos;utilisation
          </Link>
        </p>
      </div>
    </div>
  )
}
