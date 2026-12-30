export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { CalendarDays, FileCheck2, Timer } from 'lucide-react'
import { BoutonWhatsApp } from '@/components/layout/BoutonWhatsApp'
import { CalendrierConcours } from '@/components/concours/CalendrierConcours'
import { aujourdhuiLibreville, type Categorie, CATEGORIES, trierCalendrier, type Zone, ZONES } from '@/lib/concours/regles'
import { lireConcoursAvecCouvertures } from '@/lib/concours/galerie-prepas'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Concours, certifications et recrutements | Studia Academy',
  description:
    'Concours, certifications et recrutements accessibles depuis le Gabon et l’Afrique francophone : dates, conditions, préparation en ligne, préparation à l’entretien et aide à l’inscription.',
}

const ETAPES = [
  {
    icon: CalendarDays,
    titre: 'Choisissez votre objectif',
    texte: 'Un concours, une certification ou un recrutement : dates, conditions et pièces vérifiées.',
  },
  {
    icon: Timer,
    titre: 'Préparez-vous',
    texte: 'Concours et certifications : préparation en ligne selon le temps restant. Recrutements : entretiens simulés.',
  },
  {
    icon: FileCheck2,
    titre: 'Candidatez sans erreur',
    texte: 'Liste des pièces, relecture du dossier, guidage pas à pas. Vous gardez votre compte et soumettez vous-même.',
  },
]

export default async function ConcoursPage({ searchParams }: { searchParams: Promise<{ zone?: string; type?: string }> }) {
  const { zone, type } = await searchParams
  const zoneInitiale = (ZONES as readonly string[]).includes(zone ?? '') ? (zone as Zone) : null
  const categorieInitiale = (CATEGORIES as readonly string[]).includes(type ?? '') ? (type as Categorie) : null
  const aujourdHui = aujourdhuiLibreville()
  const concours = await lireConcoursAvecCouvertures(createAdminClient())

  return (
    <div className="bg-[#faf7f2]">
      <section className="relative overflow-hidden bg-[#0f0d0b] pb-10 pt-20 text-white md:pb-20 md:pt-28">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#e97e42]/25 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#f3a268]">Concours · Certifications · Recrutements</p>
          <h1 className="mt-4 max-w-3xl font-heading text-4xl font-extrabold leading-tight md:text-6xl">
            Concours, certifications et recrutements : <span className="text-[#e97e42]">préparez-vous en ligne</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/70">
            Trois façons d’accéder à un poste ou à un diplôme, trois préparations différentes. Afrique centrale, Afrique de l’Ouest, Europe,
            États-Unis, monde : les dates, les conditions et la bonne préparation pour chacune.
          </p>
          <div className="mt-8 grid gap-2.5 md:mt-10 md:grid-cols-3 md:gap-4">
            {ETAPES.map(({ icon: Icon, titre, texte }) => (
              <div key={titre} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 md:block md:p-5">
                <Icon className="h-5 w-5 shrink-0 text-[#e97e42] md:h-6 md:w-6" aria-hidden />
                <p className="text-sm font-semibold md:mt-3 md:text-base">{titre}</p>
                <p className="mt-1 hidden text-sm text-white/60 md:block">{texte}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-12 pt-4 sm:px-6 md:pt-12 lg:px-8">
        {concours === null ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            Le calendrier est momentanément indisponible. Réessayez dans quelques minutes.
          </p>
        ) : (
          <CalendrierConcours
            concours={trierCalendrier(concours, aujourdHui)}
            aujourdHui={aujourdHui}
            zoneInitiale={zoneInitiale}
            categorieInitiale={categorieInitiale}
          />
        )}
        <p className="mt-12 text-xs text-gray-500">
          Préparations indépendantes. Studia Academy n’est ni l’organisateur des concours et recrutements ni un centre agréé par les
          éditeurs de certifications cités ; les marques citées appartiennent à leurs propriétaires. Les dates sont vérifiées sur les
          sources officielles : seule l’information publiée par l’organisateur fait foi.
        </p>
      </div>
      <BoutonWhatsApp message="Bonjour, j’ai une question sur un concours, une certification ou un recrutement" />
    </div>
  )
}
