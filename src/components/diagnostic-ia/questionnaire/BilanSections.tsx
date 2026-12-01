import type { ReactNode } from 'react'
import type { BilanDetaille } from '@/lib/diagnostic-ia/bilan-detaille'
import { TITRES } from '@/lib/diagnostic-ia/bilan-messages'
import { BarresDifficultes } from './BilanBarres'
import { CARTE, PASTILLE, SURTITRE } from './BilanTache'

export const TITRE_SECTION = 'font-heading text-lg font-extrabold text-[#141828]'
const SOUS_TITRE = 'text-sm font-bold text-gray-900'

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section>
      <h2 className={TITRE_SECTION}>{titre}</h2>
      {children}
    </section>
  )
}

function Pastilles({ titre, libelles }: { titre: string; libelles: string[] }) {
  if (libelles.length === 0) return null
  return (
    <div>
      <h3 className={SOUS_TITRE}>{titre}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {libelles.map((l) => (
          <li key={l} className="rounded-2xl border border-[#ece4d8] bg-[#fbf8f3] px-3 py-1.5 text-sm font-medium text-gray-900 print:bg-white">{l}</li>
        ))}
      </ul>
    </div>
  )
}

/** « Ce que cela représente » : par semaine, en part d'année, et le temps le plus accessible. */
export function BilanReperes({ reperes }: { reperes: BilanDetaille['represente']['reperes'] }) {
  return (
    <Section titre={TITRES.represente}>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {reperes.map((r, i) => (
          <div key={r.libelle} className={`${CARTE} p-4 ${i === reperes.length - 1 ? 'sm:col-span-2' : ''}`}>
            <dt className={SURTITRE}>{r.libelle}</dt>
            <dd className="mt-1 font-heading text-xl font-extrabold leading-tight sm:text-2xl text-[#141828]">{r.valeur}</dd>
            <dd className="mt-1 text-sm text-gray-700">{r.detail}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/** « Ce qui revient dans vos tâches » : difficultés en barres, puis souhaits les plus fréquents. */
export function BilanRecurrences({ recurrences }: { recurrences: NonNullable<BilanDetaille['recurrences']> }) {
  return (
    <Section titre={TITRES.recurrences}>
      <div className={`mt-3 space-y-5 ${CARTE}`}>
        {recurrences.difficultes.length > 0 && (
          <div>
            <h3 className={SOUS_TITRE}>{TITRES.difficultes}</h3>
            <BarresDifficultes difficultes={recurrences.difficultes} />
          </div>
        )}
        {recurrences.souhaits.length > 0 && (
          <div>
            <h3 className={SOUS_TITRE}>{TITRES.souhaits}</h3>
            <ul className="mt-2 space-y-2">
              {recurrences.souhaits.map((s) => (
                <li key={s.label} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 text-gray-900">{s.label}</span>
                  <span className="flex-shrink-0 text-gray-700">{s.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  )
}

/** « Votre point de départ », puis « Ce qui compte pour vous » et « Ce qui pourrait vous freiner » s'ils sont renseignés. */
export function BilanProfil({ depart, compte, freins }: Pick<BilanDetaille, 'depart' | 'compte' | 'freins'>) {
  return (
    <>
      <Section titre={TITRES.depart}>
        <div className={`mt-3 ${CARTE}`}>
          <p className={SURTITRE}>{depart.niveau}</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-900">{depart.message}</p>
        </div>
      </Section>

      {compte && (
        <Section titre={TITRES.compte}>
          <div className={`mt-3 space-y-4 ${CARTE}`}>
            <Pastilles titre={TITRES.interets} libelles={compte.interets} />
            <Pastilles titre={TITRES.formats} libelles={compte.formats} />
          </div>
        </Section>
      )}

      {freins.length > 0 && (
        <Section titre={TITRES.freins}>
          <dl className="mt-3 space-y-2">
            {freins.map((f) => (
              <div key={f.frein} className={`${CARTE} p-4`}>
                <dt className="text-sm font-bold text-gray-900">{f.frein}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-gray-800">{f.reponse}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}
    </>
  )
}

/** « Et maintenant ? » : trois étapes numérotées, et le sort de la question libre. */
export function BilanSuite({ suite }: { suite: BilanDetaille['suite'] }) {
  return (
    <Section titre={TITRES.suite}>
      <ol className={`mt-3 space-y-4 ${CARTE}`}>
        {suite.etapes.map((etape, i) => (
          <li key={etape} className="flex gap-3">
            <span className={PASTILLE} aria-hidden="true">{i + 1}</span>
            <p className="min-w-0 break-words pt-0.5 text-sm leading-relaxed text-gray-900">{etape}</p>
          </li>
        ))}
      </ol>
      {suite.question && <p className="mt-3 text-sm font-semibold text-gray-900">{suite.question}</p>}
    </Section>
  )
}
