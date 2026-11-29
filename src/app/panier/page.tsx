export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, CalendarDays, MapPin, ShoppingCart } from 'lucide-react'
import { formatMoney } from '@/lib/config/app-config'
import { loadOffers } from '@/lib/inbox/offers'
import { OFFER_GROUPS, offerDate, offerPrice, parseCartRefs, selectionTotal, type Offer } from '@/lib/inbox/offers-rules'

// Page personnelle, reçue par WhatsApp : jamais indexée.
export const metadata: Metadata = {
  title: 'Votre panier — Studia Academy',
  robots: { index: false, follow: false },
}

const LIBELLE = Object.fromEntries(OFFER_GROUPS.map((g) => [g.group, g.label]))
const CONTACT = 'contact@studia.academy'

/**
 * Panier du client : la sélection que l'équipe lui a envoyée par WhatsApp,
 * avec le total et, pour chaque offre, le bouton qui mène à l'inscription.
 * Le lien ne porte que des références publiques ; titres et prix sont lus
 * en base, et seules les offres publiées s'affichent.
 */
export default async function PanierPage({ searchParams }: { searchParams: Promise<{ f?: string; e?: string }> }) {
  const refs = parseCartRefs(await searchParams)
  let offres: Offer[] = []
  try {
    const catalogue = await loadOffers()
    offres = [
      ...refs.formations.map((slug) => catalogue.find((o) => o.source === 'formation' && o.ref === slug)),
      ...refs.evenements.map((id) => catalogue.find((o) => o.source === 'evenement' && o.ref === id)),
    ].filter((o): o is Offer => !!o)
  } catch {
    offres = []
  }
  const demandees = refs.formations.length + refs.evenements.length
  const total = selectionTotal(offres)

  return (
    <main className="min-h-screen bg-[#fbf8f3] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <Link href="/" className="text-sm font-semibold text-[#a84d16]">Studia Academy</Link>
          <h1 className="mt-2 flex items-center gap-2 text-2xl font-bold text-gray-900 sm:text-3xl">
            <ShoppingCart className="h-7 w-7 text-[#e97e42]" />
            Votre panier
          </h1>
          <p className="mt-1 text-gray-600">La sélection préparée pour vous par notre équipe.</p>
        </header>

        {offres.length === 0 ? (
          <section className="rounded-3xl border border-[#f0ebe3] bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-gray-800">Ce panier est vide</h2>
            <p className="mt-1 text-sm text-gray-600">
              Les offres de ce lien ne sont plus disponibles. Répondez à notre message WhatsApp, ou parcourez nos formations.
            </p>
            <Link
              href="/formations/en-ligne"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d56a2e]"
            >
              Voir les formations
            </Link>
          </section>
        ) : (
          <>
            <ul className="space-y-3">
              {offres.map((o) => (
                <li key={o.key} className="overflow-hidden rounded-3xl border border-[#f0ebe3] bg-white sm:flex">
                  <div className="aspect-video w-full flex-shrink-0 bg-[#e97e42]/15 sm:aspect-auto sm:w-48">
                    {o.cover && (
                      // eslint-disable-next-line @next/next/no-img-element -- cover hébergée hors du domaine d'images configuré
                      <img src={o.cover} alt="" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#a84d16]">{LIBELLE[o.group]}</p>
                    <h2 className="text-lg font-bold leading-snug text-gray-900">{o.title}</h2>
                    {o.subtitle && <p className="text-sm text-gray-600">{o.subtitle}</p>}
                    {(offerDate(o.date) || o.place) && (
                      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
                        {offerDate(o.date) && (
                          <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" />{offerDate(o.date)}</span>
                        )}
                        {o.place && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{o.place}</span>}
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
                      <p className="text-lg font-bold tabular-nums text-gray-900">{offerPrice(o)}</p>
                      <a
                        href={o.url}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e]"
                      >
                        {o.group === 'evenement' ? 'Réserver ma place' : 'M’inscrire'}
                        <ArrowRight className="h-4 w-4" />
                      </a>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <section aria-label="Total" className="rounded-3xl border border-[#f0ebe3] bg-white p-5">
              <div className="flex items-baseline justify-between">
                <p className="font-semibold text-gray-700">Total de votre sélection</p>
                <p className="text-2xl font-bold tabular-nums text-gray-900">{total > 0 ? formatMoney(total) : 'Gratuit'}</p>
              </div>
              <p className="mt-2 text-sm text-gray-600">
                Chaque inscription se fait séparément : cliquez sur le bouton d’une offre pour créer votre accès et régler.
                {offres.length < demandees && ' Certaines offres de votre sélection ne sont plus disponibles.'}
              </p>
            </section>
          </>
        )}

        <p className="text-center text-xs text-gray-500">
          Une question ? Répondez à notre message WhatsApp ou écrivez à{' '}
          <a href={`mailto:${CONTACT}`} className="font-medium text-[#a84d16] underline underline-offset-2">{CONTACT}</a>
        </p>
      </div>
    </main>
  )
}
