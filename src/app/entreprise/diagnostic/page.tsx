export const dynamic = 'force-dynamic'

import Link from 'next/link'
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

const ETAPES = [
  { titre: 'Décrivez votre entreprise', texte: 'Deux minutes : votre secteur et vos départements.' },
  { titre: 'Vos équipes répondent', texte: 'Un questionnaire adapté, 8 minutes par salarié sur son téléphone.' },
  { titre: 'Recevez la synthèse', texte: 'À la clôture : les heures passées par tâche et celles où l’IA peut vous en faire gagner.' },
]
const RETOUR = encodeURIComponent('/entreprise/diagnostic')

/** Titre et accroche du diagnostic, communs au visiteur et au compte connecté. */
function EnTete() {
  return (
    <div>
      <p className="inline-block rounded-full bg-[#fff7ed] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#a84d16]">Diagnostic IA</p>
      <h1 className="mt-3 font-heading text-3xl font-extrabold text-gray-900">Où part le temps de vos équipes ?</h1>
      <p className="mt-2 text-gray-600">
        Décrivez votre entreprise en deux minutes. Nous préparons un questionnaire adapté à votre secteur et à vos
        départements, que vos équipes remplissent en 8 minutes sur leur téléphone.
      </p>
    </div>
  )
}

/**
 * Ce que voit un visiteur non connecté : le diagnostic expliqué, puis l'accès au compte.
 * WHY: /entreprise redirige ici (menu, pied de page, accueil) ; renvoyer d'emblée vers la page de
 * connexion ferait perdre la présentation. Le formulaire reste réservé aux comptes connectés.
 */
function PresentationDiagnostic() {
  return (
    <div className="space-y-6 rounded-3xl border border-[#ece4d8] bg-white p-6 shadow-sm md:p-8">
      <ol className="space-y-4">
        {ETAPES.map((e, i) => (
          <li key={e.titre} className="flex gap-4">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#fff1e7] font-heading text-sm font-extrabold text-[#d56a2e]">
              {i + 1}
            </span>
            <div>
              <p className="font-heading font-bold text-gray-900">{e.titre}</p>
              <p className="text-sm text-gray-600">{e.texte}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link
          href={`/signup?redirect=${RETOUR}`}
          className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-r from-[#e97e42] to-[#d56a2e] px-6 py-3.5 font-bold text-white transition-shadow hover:shadow-lg hover:shadow-[#e97e42]/30"
        >
          Créer un compte et commencer
        </Link>
        <Link
          href={`/login?redirect=${RETOUR}`}
          className="inline-flex items-center justify-center rounded-2xl border border-[#e3d8c8] px-6 py-3.5 font-semibold text-gray-800 transition-colors hover:bg-[#fbf8f3]"
        >
          J’ai déjà un compte
        </Link>
      </div>
      <p className="text-sm text-gray-500">Gratuit · sans engagement · 8 min par salarié</p>
    </div>
  )
}

/** Demande de diagnostic IA : présentation pour un visiteur, formulaire court puis suivi pour un compte. */
export default async function DiagnosticEntreprisePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return (
      <div className="relative flex min-h-screen flex-col bg-[#fbf8f3]">
        <Header fondClair />
        <main className="flex-1 pb-16 pt-24">
          <div className="mx-auto max-w-3xl space-y-8 px-4 sm:px-6 lg:px-8">
            <EnTete />
            <PresentationDiagnostic />
          </div>
        </main>
      </div>
    )
  }

  const admin = createAdminClient()
  const demande = await lireDerniereDemande(admin, user.id)
  // Une demande close n'est plus en attente : le formulaire d'une nouvelle demande revient sous le suivi.
  const enAttente = demande && ['demande', 'generation', 'a_valider', 'publie'].includes(demande.statut)
  const partage = demande?.code && ['publie', 'clos'].includes(demande.statut) ? await lirePartage(admin, demande, demande.code) : undefined
  // WHY: l'inscription ne pose que `full_name` dans les métadonnées du compte ; aucun téléphone n'y est stocké.
  const meta = (user.user_metadata ?? {}) as { full_name?: string }

  return (
    <div className="relative flex min-h-screen flex-col bg-[#fbf8f3]">
      <Header fondClair />
      <main className="flex-1 pb-16 pt-24">
        <div className="mx-auto max-w-3xl space-y-8 px-4 sm:px-6 lg:px-8">
          <EnTete />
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
