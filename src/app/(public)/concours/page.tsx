export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { CalendarDays, FileCheck2, Timer } from 'lucide-react'
import { CalendrierConcours } from '@/components/concours/CalendrierConcours'
import { aujourdhuiLibreville, trierCalendrier, type Zone, ZONES } from '@/lib/concours/regles'
import { lireConcoursPublies } from '@/lib/concours/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Calendrier des concours et certifications | Studia Academy',
  description:
    'Concours de recrutement, concours d’écoles, certifications IA et tests de langue accessibles en ligne depuis le Gabon et l’Afrique francophone : dates, conditions, préparation en ligne et aide à l’inscription.',
}

const ETAPES = [
  { icon: CalendarDays, titre: 'Choisissez votre concours', texte: 'Dates, conditions et pièces, vérifiées sur les pages officielles.' },
  { icon: Timer, titre: 'Préparez-vous selon le temps restant', texte: 'Parcours standard, intensif ou commando, 100 % en ligne.' },
  { icon: FileCheck2, titre: 'Inscrivez-vous sans erreur', texte: 'Liste des pièces, relecture du dossier, guidage sur le portail officiel.' },
]

export default async function ConcoursPage({ searchParams }: { searchParams: Promise<{ zone?: string }> }) {
  const { zone } = await searchParams
  const zoneInitiale = (ZONES as readonly string[]).includes(zone ?? '') ? (zone as Zone) : null
  const aujourdHui = aujourdhuiLibreville()
  const concours = await lireConcoursPublies(createAdminClient())

  return (
    <div className="bg-[#faf7f2]">
      <section className="relative overflow-hidden bg-[#0f0d0b] pb-16 pt-20 text-white md:pb-20 md:pt-28">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#e97e42]/25 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#f3a268]">Concours & certifications</p>
          <h1 className="mt-4 max-w-3xl font-heading text-4xl font-extrabold leading-tight md:text-6xl">
            Le calendrier des concours <span className="text-[#e97e42]">accessibles en ligne</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/70">
            Afrique centrale, Afrique de l’Ouest, Europe, États-Unis, monde : les dates, les conditions et une préparation en ligne calée
            sur le temps qu’il vous reste.
          </p>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {ETAPES.map(({ icon: Icon, titre, texte }) => (
              <div key={titre} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <Icon className="h-6 w-6 text-[#e97e42]" aria-hidden />
                <p className="mt-3 font-semibold">{titre}</p>
                <p className="mt-1 text-sm text-white/60">{texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {concours === null ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            Le calendrier est momentanément indisponible. Réessayez dans quelques minutes.
          </p>
        ) : (
          <CalendrierConcours concours={trierCalendrier(concours, aujourdHui)} aujourdHui={aujourdHui} zoneInitiale={zoneInitiale} />
        )}
        <p className="mt-12 text-xs text-gray-500">
          Préparations indépendantes. Studia Academy n’est ni l’organisateur des concours ni un centre agréé par les éditeurs de
          certifications cités ; les marques citées appartiennent à leurs propriétaires. Les dates sont vérifiées sur les pages
          officielles : seule la page de l’organisateur fait foi.
        </p>
      </div>
    </div>
  )
}
