export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { Header } from '@/components/layout/header'
import { Footer } from '@/components/layout/footer'
import { createClient } from '@/lib/supabase/server'
import { afficherNumeroWhatsApp, WHATSAPP_NUMBER } from '@/lib/formations-ia'
import {
  ArrowRight, Briefcase, Building2, MapPin, MessageCircle, PlayCircle, Users,
  type LucideIcon,
} from 'lucide-react'
import { getFormationsParSecteur } from '@/lib/formations/secteur-formations'
import { horsCollectionMetier } from '@/lib/formations/secteur-link'
import { EVENT_TYPE_LABELS, lienEvenement, placesRestantes, typeEvenement } from '@/lib/events/rules'
import { formatNumber } from '@/lib/utils'
import { FormationsBrowser, type BrowserFormation } from '@/components/formations/FormationsBrowser'
import { getPlacesFormations } from '@/lib/formations/places-data'
import type { PresentielSession } from '@/types/formation'

export const metadata: Metadata = {
  title: 'Formations en ligne au Gabon — Studia Academy',
  description:
    'Ateliers, formations courtes et certifiantes à suivre en ligne, à votre rythme : IA, bureautique, langues, métiers. Inscription en ligne, paiement Mobile Money.',
}

const FUSEAU = 'Africa/Libreville'

interface AutreFormat {
  icon: LucideIcon
  titre: string
  texte: string
  href: string
  action: string
}

const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 100)

/** Un événement commencé depuis moins de 24 h compte encore comme « à venir ». */
const depuisHier = () => new Date(Date.now() - 24 * 3600 * 1000).toISOString()

const prix = (montant: number | null | undefined) => ((montant ?? 0) > 0 ? `${formatNumber(montant ?? 0)} FCFA` : 'Gratuit')

/**
 * /formations — le catalogue en ligne, affiché directement (recherche, filtres, une ligne par
 * catégorie), puis les autres formats, l'inscription et le conseil. Remplace l'ancienne page
 * d'orientation et /formations/en-ligne, qui redirige ici.
 */
export default async function FormationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; secteur?: string | string[] }>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const hier = depuisHier()

  const [collection, places, formationsRes, evenementsRes] = await Promise.all([
    getFormationsParSecteur(),
    getPlacesFormations(supabase),
    supabase
      .from('formations')
      .select('id, slug, titre, sous_titre, categorie, type_formation, niveau, duree_estimee, prix_fcfa, cover_image')
      .eq('is_published', true)
      .order('ordre', { ascending: true })
      .order('created_at', { ascending: false }),
    supabase
      .from('presentiel_sessions')
      .select('*')
      .eq('is_published', true)
      .gte('date_debut', hier)
      .order('date_debut', { ascending: true }),
  ])

  // La collection « Upgrade Métier » ne se montre que dans sa section de l'accueil.
  const enLigne = horsCollectionMetier((formationsRes.data ?? []) as BrowserFormation[], collection)
  const evenements = (evenementsRes.data ?? []) as PresentielSession[]
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

  const autresFormats: AutreFormat[] = [
    {
      icon: MapPin,
      titre: 'En présentiel à Libreville',
      texte: 'En petit groupe, avec un formateur, à Studia Academy.',
      href: '/formations/presentiel',
      action: 'Voir l’agenda',
    },
    {
      icon: Briefcase,
      titre: 'Une formation IA pour mon métier',
      texte: 'RH, comptabilité, commerce, santé, éducation… une formation par secteur.',
      href: '/#metiers',
      action: 'Choisir mon métier',
    },
    {
      icon: Building2,
      titre: 'Former mon équipe',
      texte: 'Diagnostic gratuit des besoins, puis un plan de formation sur mesure.',
      href: '/entreprise',
      action: 'Découvrir l’offre',
    },
  ]

  const etapes = [
    { titre: 'Choisissez', texte: 'Une formation en ligne, ou une date en présentiel.' },
    { titre: 'Inscrivez-vous en ligne', texte: 'En quelques champs, avec votre numéro WhatsApp. Les places en salle sont retenues tout de suite.' },
    { titre: 'Réglez si la formation est payante', texte: 'Par Mobile Money (Airtel ou Moov), directement depuis votre téléphone, ou en espèces à Studia Academy.' },
    { titre: 'Apprenez', texte: 'L’équipe valide votre inscription, vous prévient sur WhatsApp, et vous commencez.' },
  ]

  return (
    <div className="relative flex min-h-screen flex-col">
      <Header fondClair />
      <main className="flex-1">
        {/* Catalogue : les formations sont la première chose que l'on voit */}
        <section className="bg-[#faf7f2] pb-14 pt-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h1 className="font-heading text-3xl font-extrabold leading-tight text-gray-900 md:text-4xl">Nos formations en ligne</h1>
            <p className="mb-5 mt-2 text-gray-600">À votre rythme, sur téléphone ou ordinateur, avec un certificat à la clé.</p>
            {enLigne.length === 0 ? (
              <div className="rounded-3xl border border-[#f0ebe3] bg-white px-6 py-14 text-center">
                <PlayCircle className="mx-auto mb-3 h-12 w-12 text-gray-300" aria-hidden />
                <p className="text-gray-600">Les premières formations arrivent bientôt.</p>
                <Link href="/contact" className="mt-3 inline-block font-semibold text-[#a84d16] hover:underline">
                  Être prévenu·e
                </Link>
              </div>
            ) : (
              <FormationsBrowser
                formations={enLigne}
                places={places}
                initialQuery={premier(params.q) ?? ''}
                initialSecteur={premier(params.secteur)}
              />
            )}
          </div>
        </section>

        {/* Prochaines dates en présentiel : masquées tant qu'aucune n'est publiée */}
        {evenements.length > 0 && (
        <section className="bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold uppercase tracking-wider text-[#a84d16]">À Studia Academy, Libreville</p>
                <h2 className="mt-1 font-heading text-2xl font-bold text-gray-900 md:text-3xl">Prochaines dates en présentiel</h2>
              </div>
              <Link href="/formations/presentiel" className="inline-flex items-center gap-1.5 font-semibold text-[#a84d16] hover:underline">
                Tout l’agenda <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {evenements.slice(0, 3).map((e) => {
                  const date = new Date(e.date_debut)
                  const places = placesRestantes(e)
                  return (
                    <Link
                      key={e.id}
                      href={lienEvenement(e.id)}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#f0ebe3] bg-white transition-shadow hover:shadow-lg"
                    >
                      <div className="relative aspect-[16/9] bg-gradient-to-br from-[#fff7ed] to-[#fde8d3]">
                        {e.cover_image && (
                          // eslint-disable-next-line @next/next/no-img-element -- adresse libre saisie par l'admin (hôte non prévu par next/image)
                          <img src={e.cover_image} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                        <span className="absolute left-3 top-3 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#a84d16] shadow-sm">
                          {EVENT_TYPE_LABELS[typeEvenement(e)]}
                        </span>
                        <span className="absolute right-3 top-3 rounded-full bg-gray-900/80 px-2.5 py-1 text-xs font-semibold text-white">
                          {prix(e.prix_fcfa)}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col p-4">
                        <p className="text-sm font-semibold capitalize text-[#a84d16]">
                          {date.toLocaleDateString('fr-FR', { timeZone: FUSEAU, weekday: 'long', day: 'numeric', month: 'long' })} ·{' '}
                          {date.toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })}
                        </p>
                        <h3 className="mt-1 line-clamp-2 font-heading font-bold text-gray-900 group-hover:text-[#a84d16]">{e.titre}</h3>
                        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-gray-500">
                          <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{e.lieu || e.ville}</span>
                          <span className={`inline-flex items-center gap-1 ${places === 0 ? 'text-red-600' : places <= 3 ? 'text-amber-700' : ''}`}>
                            <Users className="h-3.5 w-3.5" />
                            {places === 0 ? 'Complet' : `${pluriel(places, 'place')} restante${places > 1 ? 's' : ''}`}
                          </span>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
          </div>
        </section>
        )}

        {/* Autres façons de se former */}
        <section className="bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2 className="font-heading text-2xl font-bold text-gray-900 md:text-3xl">Autres façons de se former</h2>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {autresFormats.map((p) => (
                <Link
                  key={p.href}
                  href={p.href}
                  className="group flex items-start gap-4 rounded-2xl border border-[#ece4d8] bg-white p-5 transition-colors hover:border-[#e97e42]"
                >
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-[#fff7ed]">
                    <p.icon className="h-5 w-5 text-[#b8541c]" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-heading font-bold text-gray-900">{p.titre}</span>
                    <span className="mt-1 block text-sm text-gray-600">{p.texte}</span>
                    <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#a84d16]">
                      {p.action} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Comment s'inscrire */}
        <section className="bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-center font-heading text-2xl font-bold text-gray-900 md:text-3xl">Comment s’inscrire</h2>
            <ol className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {etapes.map((e, i) => (
                <li key={e.titre} className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#b8541c] font-heading font-bold text-white">{i + 1}</span>
                  <h3 className="mt-3 font-heading font-bold text-gray-900">{e.titre}</h3>
                  <p className="mt-1 text-sm text-gray-600">{e.texte}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Conseil */}
        <section className="bg-[#141828] py-16 text-white">
          <div className="mx-auto max-w-3xl px-4 text-center">
            <h2 className="font-heading text-2xl font-bold md:text-3xl">Vous hésitez encore ?</h2>
            <p className="mt-3 text-white/80">
              Dites-nous votre métier et votre objectif : l’équipe vous oriente vers la bonne formation, sans engagement.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Bonjour, je souhaite des conseils pour choisir une formation.')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-500 px-7 py-3.5 font-semibold text-white transition-colors hover:bg-green-600"
              >
                <MessageCircle className="h-5 w-5" />
                WhatsApp · {afficherNumeroWhatsApp(WHATSAPP_NUMBER)}
              </a>
              <Link
                href="/contact"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-7 py-3.5 font-semibold text-white transition-colors hover:bg-white/10"
              >
                Écrire à l’équipe <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  )
}
