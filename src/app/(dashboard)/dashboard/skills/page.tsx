export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BarChart3, BookOpen, CheckCircle, CircleDashed, GraduationCap, Target } from 'lucide-react'
import { lireParcours } from '@/lib/dashboard/parcours'
import { parDomaine, type FormationSuivie } from '@/lib/dashboard/parcours-regles'

const jour = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null

const objectifs = (f: FormationSuivie) => f.objectifs.map((o) => o.trim()).filter(Boolean)

function Barre({ valeur }: { valeur: number }) {
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200" role="img" aria-label={`${valeur} %`}>
      <div className="h-full rounded-full bg-gradient-to-r from-[#e97e42] to-[#d56a2e]" style={{ width: `${valeur}%` }} />
    </div>
  )
}

/**
 * « Mes compétences » : ce que l'élève sait faire, d'après ses formations.
 * Une compétence est un objectif de formation ; elle est acquise quand la
 * formation est terminée, en cours d'acquisition tant qu'elle ne l'est pas.
 */
export default async function SkillsPage() {
  const parcours = await lireParcours()
  if (!parcours) redirect('/login')

  const { formations, resume, sessions } = parcours
  const terminees = formations.filter((f) => f.etat === 'terminee')
  const enCours = formations.filter((f) => f.etat === 'en_cours')
  const aDemarrer = formations.filter((f) => f.etat === 'a_demarrer')
  const domaines = parDomaine(formations)
  const quiz = formations.filter((f) => f.meilleurQuiz !== null)

  const cartes = [
    { libelle: 'Compétences acquises', valeur: resume.competencesAcquises, icone: CheckCircle, couleur: '#10B981' },
    { libelle: 'En cours d’acquisition', valeur: resume.competencesEnCours, icone: CircleDashed, couleur: '#e97e42' },
    { libelle: 'Formations terminées', valeur: `${resume.terminees}/${resume.total}`, icone: GraduationCap, couleur: '#8B5CF6' },
  ]

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Mes compétences</h1>
        <p className="text-gray-500">Ce que vous savez faire, d’après les formations que vous avez suivies.</p>
      </div>

      {formations.length === 0 ? (
        <div className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-10 text-center">
          <BarChart3 className="mx-auto mb-4 h-14 w-14 text-gray-300" />
          <h2 className="text-lg font-semibold text-gray-700">Aucune compétence pour l’instant</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
            Vos compétences s’affichent ici dès que vous suivez une formation. Chaque formation terminée valide les siennes.
          </p>
          <Link
            href="/formations/en-ligne"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e]"
          >
            <BookOpen className="h-4 w-4" />
            Voir les formations
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {cartes.map((c) => (
              <div key={c.libelle} className="flex items-center gap-3 rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ backgroundColor: `${c.couleur}15` }}>
                  <c.icone className="h-6 w-6" style={{ color: c.couleur }} />
                </div>
                <div>
                  <p className="text-2xl font-bold tabular-nums text-gray-800">{c.valeur}</p>
                  <p className="text-sm text-gray-500">{c.libelle}</p>
                </div>
              </div>
            ))}
          </div>

          {domaines.length > 0 && (
            <section aria-labelledby="competences-domaines">
              <h2 id="competences-domaines" className="mb-4 text-lg font-bold text-gray-800">Par domaine</h2>
              <div className="space-y-3 rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5">
                {domaines.map((d) => (
                  <div key={d.domaine} className="flex items-center gap-3">
                    <span className="w-36 truncate text-sm font-medium text-gray-700 sm:w-48">{d.domaine}</span>
                    <Barre valeur={d.taux} />
                    <span className="w-24 text-right text-xs tabular-nums text-gray-500">
                      {d.acquises}/{d.total} acquise{d.acquises > 1 ? 's' : ''}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="competences-acquises">
            <h2 id="competences-acquises" className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800">
              <CheckCircle className="h-5 w-5 text-green-600" />
              Compétences acquises
            </h2>
            {terminees.length === 0 ? (
              <p className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5 text-sm text-gray-600">
                Terminez une formation pour valider ses compétences. Elles apparaîtront ici.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {terminees.map((f) => (
                  <article key={f.formation_id} className="rounded-2xl border border-green-200 bg-green-50/40 p-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-green-700">
                      {f.categorie ?? 'Formation'} · terminée{jour(f.termineeLe) ? ` le ${jour(f.termineeLe)}` : ''}
                    </p>
                    <h3 className="mt-1 font-semibold text-gray-900">{f.titre}</h3>
                    {objectifs(f).length > 0 ? (
                      <ul className="mt-3 space-y-1.5">
                        {objectifs(f).map((o) => (
                          <li key={o} className="flex items-start gap-2 text-sm text-gray-700">
                            <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />
                            {o}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-gray-500">Les objectifs de cette formation ne sont pas encore détaillés.</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {enCours.length > 0 && (
            <section aria-labelledby="competences-en-cours">
              <h2 id="competences-en-cours" className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800">
                <CircleDashed className="h-5 w-5 text-[#e97e42]" />
                En cours d’acquisition
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {enCours.map((f) => (
                  <article key={f.formation_id} className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5">
                    <h3 className="font-semibold text-gray-900">{f.titre}</h3>
                    <div className="mt-2 flex items-center gap-3">
                      <Barre valeur={f.avancement} />
                      <span className="text-sm font-semibold tabular-nums text-[#a84d16]">{f.avancement} %</span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {f.surLive && f.live
                        ? `${f.live.reussis} exercices réussis sur ${f.live.total}`
                        : `${f.leconsFaites} leçons terminées sur ${f.leconsTotal}`}
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {objectifs(f).map((o) => (
                        <li key={o} className="flex items-start gap-2 text-sm text-gray-600">
                          <CircleDashed className="mt-0.5 h-4 w-4 flex-shrink-0 text-gray-400" />
                          {o}
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={`/formations/${f.slug}/suivre`}
                      className="mt-4 inline-block text-sm font-semibold text-[#a84d16] underline underline-offset-2"
                    >
                      Continuer la formation
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          )}

          {aDemarrer.length > 0 && (
            <section aria-labelledby="competences-a-venir">
              <h2 id="competences-a-venir" className="mb-4 text-lg font-bold text-gray-800">À démarrer</h2>
              <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
                {aDemarrer.map((f) => (
                  <li key={f.formation_id} className="flex items-center gap-3 p-4">
                    <Target className="h-5 w-5 flex-shrink-0 text-gray-400" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{f.titre}</span>
                    <span className="text-xs text-gray-500">{objectifs(f).length} compétences à acquérir</span>
                    <Link href={`/formations/${f.slug}/suivre`} className="text-sm font-semibold text-[#a84d16]">
                      Commencer
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(quiz.length > 0 || sessions.length > 0) && (
            <section aria-labelledby="competences-evaluations">
              <h2 id="competences-evaluations" className="mb-4 text-lg font-bold text-gray-800">Mes évaluations</h2>
              <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
                {quiz.map((f) => (
                  <li key={`quiz-${f.formation_id}`} className="flex items-center gap-4 p-4">
                    <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-white text-sm font-bold tabular-nums text-[#a84d16]">
                      {f.meilleurQuiz} %
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-gray-800">{f.titre}</p>
                      <p className="text-sm text-gray-500">Quiz final, meilleur résultat</p>
                    </div>
                  </li>
                ))}
                {sessions.map((s) => (
                  <li key={`session-${s.id}`} className="flex items-center gap-4 p-4">
                    <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-white text-sm font-bold tabular-nums text-[#a84d16]">
                      {s.score}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-gray-800">{s.titre}</p>
                      <p className="text-sm text-gray-500">
                        Session Studia Live{jour(s.date) ? ` du ${jour(s.date)}` : ''}
                        {s.rang && s.participants ? ` · ${s.rang}${s.rang === 1 ? 'er' : 'e'} sur ${s.participants}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
