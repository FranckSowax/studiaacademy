export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { ReponseRelance } from '@/components/entreprise/ReponseRelance'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
import { estReponse } from '@/lib/entreprise/relance-regles'
import { lireEspacePartage } from '@/lib/entreprise/ressources-acces'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

// Page réservée aux participants, par lien : jamais indexée.
export const metadata: Metadata = {
  title: 'Vos ressources de formation — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

// Les participants d'une même entreprise partagent souvent une adresse IP.
const LECTURES_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }
const maintenant = () => Date.now()

function Indisponible({ titre, detail }: { titre: string; detail: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
        <h1 className="mt-3 text-xl font-bold text-gray-900">{titre}</h1>
        <p className="mt-2 text-sm text-gray-600">{detail}</p>
      </div>
    </main>
  )
}

/** Espace de ressources d'une formation, ouvert par un lien de partage ou par le lien personnel d'une relance. */
export default async function RessourcesPage({
  params, searchParams,
}: {
  params: Promise<{ jeton: string }>
  searchParams: Promise<{ r?: string }>
}) {
  const { jeton } = await params
  const { r } = await searchParams
  if (!(await consumeRateLimit(`ressources:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return <Indisponible titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const admin = createAdminClient()
  const partage = await lireEspacePartage(admin, jeton)
  // Ouvrir le lien personnel ne fait que LIRE : la réponse n'est enregistrée qu'à la validation du formulaire.
  const personnel = partage ? null : await lireDestinataireParJeton(admin, jeton, maintenant())
  const espace = partage ?? personnel?.espace
  if (!espace) {
    return <Indisponible titre="Ce lien n’est plus valable" detail="Demandez le lien à jour à la personne qui vous l’a transmis." />
  }
  // Seuls les champs de la réponse vont au navigateur : ni adresse ni identifiant.
  const initiale = personnel
    ? {
        reponse: personnel.destinataire.reponse,
        tache: personnel.destinataire.tache,
        temps_avant_min: personnel.destinataire.temps_avant_min,
        temps_apres_min: personnel.destinataire.temps_apres_min,
        question_clinique: personnel.destinataire.question_clinique,
      }
    : null
  return (
    <RessourcesView
      espace={espace}
      baseFichier={`/ressources/${jeton}/fichier`}
      entete={initiale ? <ReponseRelance jeton={jeton} initiale={initiale} preselection={estReponse(r) ? r : null} /> : undefined}
    />
  )
}
