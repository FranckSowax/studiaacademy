export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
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

/** Cette page se lit sans compte ; la suite de la formation, elle, est dans le compte du participant. */
function InviteSuivi({ espaceId }: { espaceId: string }) {
  return (
    <section aria-labelledby="suite" className="space-y-3 rounded-2xl border border-[#f3c9ab] bg-[#fff7ed] p-5">
      <h2 id="suite" className="text-lg font-bold text-gray-900">La suite est dans votre compte</h2>
      <p className="text-[15px] text-gray-700">
        Retrouvez-y votre formation, puis mesurez ce que l’IA change sur vos tâches de travail, à 1 mois et à 3 mois.
      </p>
      <Link href={`/dashboard/suivi/${espaceId}`} className="inline-flex min-h-[44px] items-center rounded-lg bg-[#e97e42] px-5 font-semibold text-white">
        Ouvrir mon suivi
      </Link>
      <p className="text-sm text-gray-700">
        Première connexion ? <Link href="/forgot-password" className="font-semibold text-[#a84d16] underline">Choisissez votre mot de passe</Link> avec
        l’adresse e-mail donnée pendant la formation.
      </p>
    </section>
  )
}

/** Espace de ressources d'une formation, ouvert par un lien de partage ou par le lien personnel d'une relance. */
export default async function RessourcesPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  if (!(await consumeRateLimit(`ressources:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return <Indisponible titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const admin = createAdminClient()
  const partage = await lireEspacePartage(admin, jeton)
  const personnel = partage ? null : await lireDestinataireParJeton(admin, jeton, maintenant())
  const espace = partage ?? personnel?.espace
  if (!espace) {
    return <Indisponible titre="Ce lien n’est plus valable" detail="Demandez le lien à jour à la personne qui vous l’a transmis." />
  }
  return <RessourcesView espace={espace} baseFichier={`/ressources/${jeton}/fichier`} entete={<InviteSuivi espaceId={espace.id} />} />
}
