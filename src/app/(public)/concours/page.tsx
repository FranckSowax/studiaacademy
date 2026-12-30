export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { BoutonWhatsApp } from '@/components/layout/BoutonWhatsApp'
import { CalendrierConcours } from '@/components/concours/CalendrierConcours'
import { aujourdhuiLibreville, type Categorie, CATEGORIES, trierCalendrier, type Zone, ZONES } from '@/lib/concours/regles'
import { versFicheCalendrier } from '@/lib/concours/calendrier'
import { lireConcoursAvecDurees } from '@/lib/concours/galerie-prepas'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Concours, bourses, stages, certifications et recrutements | Studia Academy',
  description:
    'Concours, bourses, stages, certifications et recrutements accessibles depuis le Gabon et l’Afrique francophone : dates, conditions, préparation en ligne, préparation à l’entretien et aide à l’inscription.',
}

const ETAPES = [
  {
    titre: 'Choisissez votre objectif',
    texte: 'Un concours, une bourse, un stage, une certification ou un recrutement : dates, conditions et pièces vérifiées.',
  },
  {
    titre: 'Préparez-vous',
    texte: 'Concours et certifications : préparation en ligne selon le temps restant. Bourses, stages et recrutements : dossier et entretien. Certaines fiches proposent seulement l’aide à l’inscription.',
  },
  {
    titre: 'Candidatez sans erreur',
    texte: 'Liste des pièces, relecture du dossier, guidage pas à pas. Vous gardez votre compte et soumettez vous-même.',
  },
]

export default async function ConcoursPage({ searchParams }: { searchParams: Promise<{ zone?: string; type?: string }> }) {
  const { zone, type } = await searchParams
  const zoneInitiale = (ZONES as readonly string[]).includes(zone ?? '') ? (zone as Zone) : null
  const categorieInitiale = (CATEGORIES as readonly string[]).includes(type ?? '') ? (type as Categorie) : null
  const aujourdHui = aujourdhuiLibreville()
  const concours = await lireConcoursAvecDurees(createAdminClient())

  return (
    <div className="bg-[#faf7f2]">
      <section className="relative overflow-hidden bg-[#0f0d0b] pb-14 pt-20 text-white md:pb-20 md:pt-28">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#e97e42]/25 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h1 className="max-w-3xl font-heading text-3xl font-extrabold leading-tight md:text-5xl">
            Trouvez votre concours, <span className="text-[#e97e42]"><span className="whitespace-nowrap">préparez-le</span> en ligne</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base text-white/80 md:text-lg">
            Concours, bourses, stages, certifications et recrutements : dates vérifiées, préparation en ligne et aide au dossier.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        {concours === null ? (
          <p role="alert" className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-700">
            Le calendrier est momentanément indisponible. Réessayez dans quelques minutes.
          </p>
        ) : (
          <CalendrierConcours
            concours={trierCalendrier(concours, aujourdHui).map(versFicheCalendrier)}
            aujourdHui={aujourdHui}
            zoneInitiale={zoneInitiale}
            categorieInitiale={categorieInitiale}
          />
        )}

        <section aria-labelledby="titre-etapes" className="mt-14 border-t border-[#e5dccf] pt-8">
          <h2 id="titre-etapes" className="font-heading text-xl font-extrabold text-gray-900">
            Comment ça se passe
          </h2>
          <ol className="mt-4 grid gap-5 md:grid-cols-3 md:gap-8">
            {ETAPES.map(({ titre, texte }, i) => (
              <li key={titre}>
                <p className="font-semibold text-gray-900">
                  {i + 1}. {titre}
                </p>
                <p className="mt-1 text-sm text-gray-600">{texte}</p>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-10 text-xs text-gray-500">
          Préparations indépendantes. Studia Academy n’est ni l’organisateur des concours et recrutements ni un centre agréé par les
          éditeurs de certifications cités ; les marques citées appartiennent à leurs propriétaires. Les dates sont vérifiées sur les
          sources officielles : seule l’information publiée par l’organisateur fait foi.
        </p>
      </div>
      <BoutonWhatsApp message="Bonjour, j’ai une question sur un concours, une certification ou un recrutement" />
    </div>
  )
}
