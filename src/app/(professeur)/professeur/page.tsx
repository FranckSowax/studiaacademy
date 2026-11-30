export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, FileCheck, GraduationCap, Users } from 'lucide-react'
import { SessionsAnimees, SessionsAVenir } from '@/components/formateur/ListeSessions'
import { TuilesIndicateurs } from '@/components/formateur/TuilesIndicateurs'
import { CarteStudiaLive } from '@/components/studia-live/CarteStudiaLive'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { situationAcces } from '@/lib/formateur/acces-regles'
import { aujourdhuiLibreville, lireSessionsAnimees, lireSessionsAVenir } from '@/lib/formateur/sessions'
import { calculerIndicateurs } from '@/lib/formateur/sessions-regles'
import { peutOuvrirStudiaLive } from '@/lib/studia-live/etat'
import { jourLong } from '@/lib/studia-live/suivi-regles'

const APERCU = 5

/** Accueil de l'espace formateur : ce que le compte voit dépend de sa situation. */
export default async function ProfesseurHome() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  const situation = situationAcces(acces)

  if (situation === 'refuse') return <EspaceReserve />
  if (situation === 'outils_scolaires' || !acces.fiche) return <OutilsScolaires />

  const [aVenir, { sessions: animees, indisponible }, liveDisponible] = await Promise.all([
    lireSessionsAVenir(acces.fiche, aujourdhuiLibreville()),
    lireSessionsAnimees(acces.fiche),
    peutOuvrirStudiaLive(),
  ])
  const prochaine = aVenir[0] ?? null

  return (
    <div className="max-w-6xl space-y-6">
      <section className="rounded-3xl border border-[#f0ebe3] bg-gradient-to-br from-[#fff7ed] to-white p-6">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-medium text-[#a84d16]">
          <GraduationCap className="h-3.5 w-3.5" />
          Formateur Studia Academy
        </div>
        <h1 className="font-heading text-2xl font-bold text-gray-900 sm:text-3xl">Bonjour {acces.fiche.nom.split(/\s+/)[0]}</h1>
        {prochaine ? (
          <p className="mt-2 text-gray-600">
            Votre prochaine session : <strong className="text-gray-900">{prochaine.titre}</strong>
            {prochaine.date ? `, ${jourLong(prochaine.date)}` : ''} — code <span className="font-mono font-semibold">{prochaine.code}</span>
          </p>
        ) : (
          <p className="mt-2 text-gray-600">Aucune session prévue pour le moment.</p>
        )}
        <div className="mt-4">
          <CarteStudiaLive disponible={liveDisponible} />
        </div>
      </section>

      <TuilesIndicateurs indicateurs={calculerIndicateurs(aVenir.length, animees)} />

      {!acces.fiche.email && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Votre fiche n’a pas d’adresse e-mail : vos sessions animées ne peuvent pas vous être rattachées. Demandez à
          l’administration de la compléter.
        </p>
      )}
      {indisponible && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Les résultats de vos sessions arrivent ici après leur première synchronisation avec Studia Live.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-gray-900">
              <CalendarDays className="h-5 w-5 text-[#e97e42]" />
              Prochaines sessions
            </h2>
            <Link href="/professeur/sessions" className="text-sm font-medium text-[#a84d16] hover:underline">
              Tout voir
            </Link>
          </div>
          <SessionsAVenir sessions={aVenir.slice(0, APERCU)} vide="Aucune session ne vous est attribuée pour le moment." />
        </section>
        <section>
          <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">Dernières sessions</h2>
          <SessionsAnimees sessions={animees.slice(0, APERCU)} vide="Vos sessions clôturées apparaîtront ici avec leurs résultats." />
        </section>
      </div>
    </div>
  )
}

/** Compte qui n'est ni formateur désigné ni ancien professeur. */
function EspaceReserve() {
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-[#f0ebe3] bg-[#fbf8f3] p-8 text-center">
      <GraduationCap className="mx-auto h-10 w-10 text-[#e97e42]" />
      <h1 className="mt-3 font-heading text-xl font-bold text-gray-900">Espace réservé aux formateurs de Studia Academy</h1>
      <p className="mt-2 text-sm text-gray-600">
        Cet espace est ouvert aux formateurs désignés par l’administration. Si vous animez des sessions pour Studia
        Academy, contactez l’équipe pour y être ajouté.
      </p>
      <Link href="/dashboard" className="mt-5 inline-flex rounded-xl bg-[#e97e42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d56f37]">
        Retour à mon tableau de bord
      </Link>
    </div>
  )
}

/** Ancien mode professeur : seuls ses outils scolaires restent. */
function OutilsScolaires() {
  const outils = [
    { href: '/professeur/correction', icone: FileCheck, titre: 'Correction de copies', texte: 'Vos corrections et vos barèmes.' },
    { href: '/professeur/classes', icone: Users, titre: 'Mes classes', texte: 'Vos classes et vos élèves.' },
  ]
  return (
    <div className="max-w-3xl">
      <h1 className="font-heading text-2xl font-bold text-gray-900">Outils scolaires</h1>
      <p className="mt-1 text-sm text-gray-500">Vos outils de professeur restent disponibles.</p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {outils.map((o) => (
          <Link key={o.href} href={o.href} className="rounded-2xl border border-[#f0ebe3] bg-white p-6 transition-all hover:shadow-lg">
            <o.icone className="h-6 w-6 text-[#e97e42]" />
            <h2 className="mt-3 font-semibold text-gray-900">{o.titre}</h2>
            <p className="mt-1 text-sm text-gray-500">{o.texte}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
