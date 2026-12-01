export const dynamic = 'force-dynamic'
// La génération peut prendre jusqu'à 100 s (délai du modèle).
export const maxDuration = 120

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { DiagnosticRelecture } from '@/components/admin/DiagnosticRelecture'
import { requireAdmin } from '@/lib/auth/require-admin'
import { generationConfiguree } from '@/lib/diagnostic-ia/generation'
import { lireAvancement } from '@/lib/diagnostic-ia/collecte'
import { estPerimee, LIBELLES_STATUT, lireDiagnostic } from '@/lib/diagnostic-ia/lecture'
import { lienQuestionnaire } from '@/lib/diagnostic-ia/messages'
import { FAMILLES, LICENCES_IA, SUITES } from '@/lib/diagnostic-ia/referentiels'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { libelleSecteur } from '@/lib/diagnostic-ia/secteurs'
import { createAdminClient } from '@/lib/supabase/admin'

const libelle = (liste: readonly { id: string; label: string }[], id: string) => liste.find((e) => e.id === id)?.label ?? id

/** Admin — une demande de diagnostic IA : fiche, génération, relecture, publication et suivi des réponses. */
export default async function AdminDiagnosticPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!estUuid(id)) notFound()
  const admin = createAdminClient()
  const d = await lireDiagnostic(admin, id)
  if (!d) notFound()
  const f = d.fiche
  const partage =
    d.code && ['publie', 'clos'].includes(d.statut)
      ? { lien: lienQuestionnaire(d.code), avancement: await lireAvancement(admin, d.id, f.departements) }
      : undefined

  return (
    <div className="space-y-6">
      <Link href="/admin/entreprise/diagnostics" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Diagnostics IA
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">{f.nom}</h1>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{LIBELLES_STATUT[d.statut]}</span>
      </div>

      <section className="grid gap-4 rounded-2xl border bg-white p-5 text-sm sm:grid-cols-2">
        <p><span className="text-gray-500">Secteur : </span>{libelleSecteur(f.secteur)} · {f.activite}</p>
        <p><span className="text-gray-500">Contact : </span>{f.contact.nom} · {f.contact.email} · {f.contact.telephone}</p>
        <p><span className="text-gray-500">Outils : </span>{libelle(SUITES, f.suite)} · {libelle(LICENCES_IA, f.licence_ia)}{f.logiciels ? ` · ${f.logiciels}` : ''}</p>
        <p><span className="text-gray-500">Origine du catalogue : </span>{d.origine_config === 'modele' ? `modèle ${d.modele ?? ''}` : d.origine_config === 'pack' ? 'pack générique' : 'pas encore généré'}</p>
        <ul className="sm:col-span-2">
          {f.departements.map((x) => (
            <li key={x.id}>{x.label} — {libelle(FAMILLES, x.famille)}, {x.effectif} personne{x.effectif > 1 ? 's' : ''}</li>
          ))}
        </ul>
        {d.motif_refus && <p className="text-red-700 sm:col-span-2">Refusée : {d.motif_refus}</p>}
      </section>

      {/* key : après chaque écriture, l'écran repart de la ligne relue (voir DiagnosticRelecture). */}
      <DiagnosticRelecture
        key={d.updated_at}
        diagnostic={d}
        modeleDisponible={generationConfiguree()}
        generationInterrompue={estPerimee(d)}
        partage={partage}
      />
    </div>
  )
}
