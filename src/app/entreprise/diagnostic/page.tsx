export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/header'
import { FormulaireDiagnostic } from '@/components/diagnostic-ia/FormulaireDiagnostic'
import { SuiviDemande } from '@/components/diagnostic-ia/SuiviDemande'
import { lireAvancement } from '@/lib/diagnostic-ia/collecte'
import { lireDerniereDemande, type Diagnostic } from '@/lib/diagnostic-ia/lecture'
import { lienQuestionnaire } from '@/lib/diagnostic-ia/messages'
import { SECTEURS_DIAGNOSTIC } from '@/lib/diagnostic-ia/secteurs'
import { lireSyntheseDirection } from '@/lib/diagnostic-ia/synthese-lecture'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata = { title: 'Diagnostic IA de votre entreprise — Studia Academy' }

/**
 * Ce que le gérant voit d'un questionnaire publié ou clos : le lien, des comptes et, une fois le
 * questionnaire clos, une synthèse.
 * WHY: la synthèse est calculée sur le serveur par `lireSyntheseDirection`, qui ne rend que des
 * agrégats. Cette page ne lit jamais les réponses elle-même : aucune réponse, fonction ou texte
 * libre ne peut donc être passé à un composant, ni atteindre le navigateur du gérant.
 * WHY: pour un questionnaire encore publié, `lireSyntheseDirection` ne lit pas les réponses et ne
 * rend aucune synthèse — sinon deux affichages successifs se compareraient réponse par réponse.
 */
async function lirePartage(admin: ReturnType<typeof createAdminClient>, demande: Diagnostic, code: string) {
  const [avancement, lue] = await Promise.all([
    lireAvancement(admin, demande.id, demande.fiche.departements),
    lireSyntheseDirection(admin, demande),
  ])
  return { lien: lienQuestionnaire(code), avancement, synthese: lue.synthese, syntheseIndisponible: lue.indisponible }
}

/** Demande de diagnostic IA : formulaire court, puis suivi de la demande. */
export default async function DiagnosticEntreprisePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/entreprise/diagnostic')

  const admin = createAdminClient()
  const demande = await lireDerniereDemande(admin, user.id)
  // Une demande close n'est plus en attente : le formulaire d'une nouvelle demande revient sous le suivi.
  const enAttente = demande && ['demande', 'generation', 'a_valider', 'publie'].includes(demande.statut)
  const partage = demande?.code && ['publie', 'clos'].includes(demande.statut) ? await lirePartage(admin, demande, demande.code) : undefined
  // WHY: l'inscription ne pose que `full_name` dans les métadonnées du compte ; aucun téléphone n'y est stocké.
  const meta = (user.user_metadata ?? {}) as { full_name?: string }

  return (
    <div className="relative flex min-h-screen flex-col bg-[#fbf8f3]">
      <Header />
      <main className="flex-1 pb-16 pt-24">
        <div className="mx-auto max-w-3xl space-y-8 px-4 sm:px-6 lg:px-8">
          <div>
            <p className="inline-block rounded-full bg-[#fff7ed] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#a84d16]">Diagnostic IA</p>
            <h1 className="mt-3 font-heading text-3xl font-extrabold text-gray-900">Où part le temps de vos équipes ?</h1>
            <p className="mt-2 text-gray-600">
              Décrivez votre entreprise en deux minutes. Nous préparons un questionnaire adapté à votre secteur et à vos
              départements, que vos équipes remplissent en 8 minutes sur leur téléphone.
            </p>
          </div>
          {demande && <SuiviDemande diagnostic={demande} partage={partage} />}
          {!enAttente && (
            <FormulaireDiagnostic
              secteurs={SECTEURS_DIAGNOSTIC}
              contact={{ nom: meta.full_name ?? '', email: user.email ?? '', telephone: '' }}
            />
          )}
        </div>
      </main>
    </div>
  )
}
