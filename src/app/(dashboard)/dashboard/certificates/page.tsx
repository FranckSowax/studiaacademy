export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Award, Calendar, CheckCircle } from 'lucide-react'
import { lireParcours } from '@/lib/dashboard/parcours'

const jour = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null

/**
 * « Mes certificats » : les formations réellement terminées par l'élève,
 * et celles qui restent à finir pour obtenir le certificat.
 */
export default async function CertificatesPage() {
  const parcours = await lireParcours()
  if (!parcours) redirect('/login')

  const terminees = parcours.formations.filter((f) => f.etat === 'terminee')
  const restantes = parcours.formations.filter((f) => f.etat !== 'terminee')

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Mes certificats</h1>
        <p className="text-gray-500">Un certificat par formation terminée.</p>
      </div>

      <section aria-labelledby="certificats-obtenus">
        <h2 id="certificats-obtenus" className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-800">
          <Award className="h-5 w-5 text-[#e97e42]" />
          Certificats obtenus ({terminees.length})
        </h2>
        {terminees.length === 0 ? (
          <p className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-6 text-sm text-gray-600">
            Vous n’avez pas encore terminé de formation. Votre premier certificat apparaîtra ici dès que ce sera fait.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {terminees.map((f) => (
              <article key={f.formation_id} className="overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
                <div className="bg-gradient-to-r from-[#e97e42] to-[#d56a2e] p-4 text-white">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Award className="h-6 w-6" />
                      Studia Academy
                    </span>
                    <CheckCircle className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-bold">{f.titre}</h3>
                </div>
                <div className="space-y-3 p-4">
                  {jour(f.termineeLe) && (
                    <p className="flex items-center gap-2 text-sm text-gray-600">
                      <Calendar className="h-4 w-4 text-gray-400" />
                      Terminée le {jour(f.termineeLe)}
                    </p>
                  )}
                  {f.meilleurQuiz !== null && (
                    <p className="text-sm text-gray-600">Quiz final : {f.meilleurQuiz} % de bonnes réponses</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {f.objectifs.slice(0, 4).map((o) => (
                      <span key={o} className="rounded-lg bg-[#fff7ed] px-2 py-1 text-xs text-[#a84d16]">{o}</span>
                    ))}
                  </div>
                  <Link href="/dashboard/skills" className="inline-block text-sm font-semibold text-[#a84d16] underline underline-offset-2">
                    Voir les compétences validées
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {restantes.length > 0 && (
        <section aria-labelledby="certificats-a-obtenir">
          <h2 id="certificats-a-obtenir" className="mb-4 text-lg font-bold text-gray-800">À obtenir</h2>
          <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
            {restantes.map((f) => (
              <li key={f.formation_id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-gray-800">{f.titre}</p>
                  <p className="text-sm text-gray-500">{f.etat === 'en_cours' ? 'En cours' : 'Pas encore commencée'}</p>
                </div>
                <div className="w-32">
                  <div className="mb-1 text-right text-sm font-semibold tabular-nums text-[#a84d16]">{f.avancement} %</div>
                  <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#e97e42] to-[#d56a2e]" style={{ width: `${f.avancement}%` }} />
                  </div>
                </div>
                <Link href={`/formations/${f.slug}/suivre`} className="text-sm font-semibold text-[#a84d16]">
                  {f.etat === 'en_cours' ? 'Continuer' : 'Commencer'}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
