import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, CalendarClock, Trophy } from 'lucide-react'
import { lireCartesPrepas, type CartePrepa } from '@/lib/concours/galerie-prepas'
import { LIBELLES_FORMULES } from '@/lib/concours/preparation'
import { aujourdhuiLibreville, dateLongue, LIBELLES_ECHEANCE } from '@/lib/concours/regles'
import { COULEURS_TYPE_FORMATION, LIBELLES_TYPE_FORMATION } from '@/lib/formations/type-formation'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatNumber } from '@/lib/utils'

function CartePrepaConcours({ p }: { p: CartePrepa }) {
  const e = p.echeance
  return (
    <Link
      href={`/concours/${p.slug}`}
      className="group flex w-full flex-col overflow-hidden rounded-2xl border border-[#ece4d8] bg-white transition-all duration-300 hover:-translate-y-1 hover:border-[#e97e42]/50 hover:shadow-[0_18px_40px_-18px_rgba(168,77,22,0.45)]"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-[#e3efe7] to-[#f3ede3]">
        {p.cover ? (
          <Image
            src={p.cover}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Trophy className="h-12 w-12 text-[#1f5f3a]/40" aria-hidden />
          </div>
        )}
        <span
          className="absolute bottom-3 right-3 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
          style={{ backgroundColor: COULEURS_TYPE_FORMATION.preparation_concours }}
        >
          Préparation
        </span>
        {e.jours !== null && e.quoi && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#a84d16] shadow-sm">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            {e.jours === 0 ? 'Aujourd’hui' : `J-${e.jours}`}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="mb-1 truncate text-xs font-semibold uppercase tracking-wide text-[#1f5f3a]">{p.organisme}</p>
        <h4 className="font-heading text-[15px] font-bold leading-snug text-gray-900 line-clamp-2 group-hover:text-[#a84d16]">
          {p.titre}
        </h4>
        {p.sousTitre && <p className="mt-1.5 text-sm leading-relaxed text-gray-500 line-clamp-2">{p.sousTitre}</p>}
        {e.date && e.quoi && (
          <p className="mt-2 text-xs text-gray-500">
            {LIBELLES_ECHEANCE[e.quoi]} : <span className="font-semibold text-gray-700">{dateLongue(e.date)}</span>
          </p>
        )}
        {p.formules.length > 0 && (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {p.formules.map((f) => (
              <span key={f} className="rounded-full bg-[#f3ede3] px-2 py-0.5 text-[11px] font-semibold text-gray-700">
                {LIBELLES_FORMULES[f]}
              </span>
            ))}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between border-t border-[#f3ede3] pt-3">
          <span className="font-heading text-base font-extrabold text-gray-900">
            {p.prixDes !== null && p.prixDes > 0 ? (
              <>
                <span className="text-xs font-semibold text-gray-500">dès </span>
                {formatNumber(p.prixDes)} <span className="text-xs font-semibold text-gray-500">FCFA</span>
              </>
            ) : (
              <span className="text-sm text-gray-500">Voir les formules</span>
            )}
          </span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#a84d16]">
            Voir
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  )
}

/**
 * Accueil, section « 01 · Formations en ligne » : galerie des préparations concours
 * déjà créées, avec la couverture de leur formation. Chaque carte mène à la fiche concours.
 * WHY: masquée s'il n'y a aucune préparation publiée ou si la lecture échoue.
 */
export async function PrepasGallery() {
  let cartes: CartePrepa[] = []
  try {
    cartes = await lireCartesPrepas(createAdminClient(), aujourdhuiLibreville())
  } catch {
    return null
  }
  if (!cartes.length) return null
  const n = cartes.length

  return (
    <section id="categorie-preparation_concours" aria-labelledby="titre-galerie-prepas" className="mt-12 scroll-mt-24">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 id="titre-galerie-prepas" className="font-heading text-xl font-bold text-gray-900 md:text-2xl">
          {LIBELLES_TYPE_FORMATION.preparation_concours}
          <span className="ml-2 whitespace-nowrap align-middle text-sm font-medium text-gray-400">
            {n} préparation{n > 1 ? 's' : ''}
          </span>
        </h3>
        <Link href="/concours" className="inline-flex flex-shrink-0 items-center gap-1 text-sm font-semibold text-[#a84d16] hover:underline">
          Tout voir <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-6 pt-2 [scrollbar-width:thin] sm:mx-0 sm:px-0">
        {cartes.map((p) => (
          <li key={p.id} className="flex w-[80%] flex-shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3.75rem)/4)]">
            <CartePrepaConcours p={p} />
          </li>
        ))}
      </ul>
    </section>
  )
}
