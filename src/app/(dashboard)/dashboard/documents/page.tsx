export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ClipboardList, ExternalLink, MonitorPlay } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { lireParcours } from '@/lib/dashboard/parcours'
import { DocumentsList } from '@/components/outils/DocumentsList'
import type { OutilGeneration } from '@/types/ai-service'

export const metadata = {
  title: 'Mes documents — Studia Academy',
  description: 'Vos bilans de formation et les résultats générés par les outils IA.',
}

export default async function MesDocumentsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/dashboard/documents')

  const { data } = await supabase
    .from('outil_generations')
    .select('id, user_id, tool_slug, title, inputs, output, output_type, credits_used, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  const items = (data ?? []) as OutilGeneration[]
  const parcours = await lireParcours()
  const formations = parcours?.formations ?? []
  const sessions = parcours?.sessions ?? []
  const jour = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null
  const ETATS = { terminee: 'Terminée', en_cours: 'En cours', a_demarrer: 'À démarrer' }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold font-heading text-gray-900">Mes documents</h1>
        <p className="text-gray-500 mt-1">Vos bilans de formation et les résultats générés par les outils IA.</p>
      </div>

      <section aria-labelledby="documents-bilans" className="space-y-3">
        <h2 id="documents-bilans" className="text-lg font-bold text-gray-900">
          Mes bilans
          <span className="ml-1 text-sm font-normal text-gray-500">({formations.length + sessions.length})</span>
        </h2>
        {formations.length + sessions.length === 0 ? (
          <p className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5 text-sm text-gray-600">
            Vos bilans apparaîtront ici dès votre première formation ou votre première session Studia Live.
          </p>
        ) : (
          <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3]">
            {formations.map((f) => (
              <li key={`formation-${f.formation_id}`}>
                <Link href={`/dashboard/documents/bilan/${f.slug}`} className="flex items-center gap-3 p-4 transition-colors hover:bg-white">
                  <ClipboardList className="h-5 w-5 flex-shrink-0 text-[#e97e42]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-gray-900">Bilan de formation : {f.titre}</span>
                    <span className="block text-xs text-gray-500">
                      {ETATS[f.etat]} · {f.avancement} % · {f.points.toLocaleString('fr-FR')} points
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-[#a84d16]">Ouvrir</span>
                </Link>
              </li>
            ))}
            {sessions.map((s) => {
              const contenu = (
                <>
                  <MonitorPlay className="h-5 w-5 flex-shrink-0 text-[#8B5CF6]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-gray-900">Bilan de session : {s.titre}</span>
                    <span className="block text-xs text-gray-500">
                      {[s.formation, jour(s.date), `${s.score.toLocaleString('fr-FR')} points`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </>
              )
              return (
                <li key={`session-${s.id}`}>
                  {s.bilan ? (
                    <a href={s.bilan} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-4 transition-colors hover:bg-white">
                      {contenu}
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#a84d16]">
                        Ouvrir <ExternalLink className="h-3.5 w-3.5" />
                      </span>
                    </a>
                  ) : (
                    <div className="flex items-center gap-3 p-4">
                      {contenu}
                      <span className="text-xs text-gray-500">Bilan pas encore disponible</span>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <div>
        <h2 className="text-lg font-bold text-gray-900">
          Mes documents IA
          {items.length > 0 && <span className="ml-1 text-sm font-normal text-gray-500">({items.length})</span>}
        </h2>
        <p className="mt-0.5 text-sm text-gray-500">Les résultats générés par les outils IA, sauvegardés automatiquement.</p>
      </div>

      <DocumentsList initial={items} />
    </div>
  )
}
