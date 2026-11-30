export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BookOpen } from 'lucide-react'
import { CarteStudiaLive } from '@/components/studia-live/CarteStudiaLive'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { peutOuvrirStudiaLive } from '@/lib/studia-live/etat'

export const metadata: Metadata = { title: 'Ressources | Studia Academy' }

const ETAPES = [
  { titre: 'Préparer', texte: 'La session se prépare dans Studia Live : contenu, activités, déroulé.' },
  { titre: 'Animer', texte: 'Le jour dit, lancez-la depuis Studia Live et donnez le code aux participants.' },
  { titre: 'Suivre', texte: 'Après la clôture, les résultats arrivent dans « Mes sessions », au plus tard le lendemain.' },
]

/** Ressources du formateur : Studia Live, le catalogue, le déroulé d'une session. */
export default async function RessourcesPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur) redirect('/professeur')

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-heading text-2xl font-bold text-gray-900">Ressources</h1>
      <CarteStudiaLive disponible={await peutOuvrirStudiaLive()} />
      <section className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
        <h2 className="font-heading text-lg font-bold text-gray-900">Le déroulé d’une session</h2>
        <ol className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="rounded-xl bg-[#fbf8f3] p-4">
              <p className="text-xs font-semibold text-[#a84d16]">Étape {i + 1}</p>
              <p className="mt-1 font-semibold text-gray-900">{e.titre}</p>
              <p className="mt-1 text-sm text-gray-600">{e.texte}</p>
            </li>
          ))}
        </ol>
      </section>
      <Link href="/formations/en-ligne" className="flex items-center gap-3 rounded-2xl border border-[#f0ebe3] bg-white p-6 transition-all hover:shadow-lg">
        <BookOpen className="h-6 w-6 text-[#e97e42]" />
        <span>
          <span className="block font-semibold text-gray-900">Catalogue des formations</span>
          <span className="block text-sm text-gray-500">Les formations en ligne proposées aux apprenants de Studia Academy.</span>
        </span>
      </Link>
    </div>
  )
}
