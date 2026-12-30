export const dynamic = 'force-dynamic'

import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ArrowUpRight, CalendarDays, MapPin, MessageCircle, Search, Send, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BoutonWhatsApp } from '@/components/layout/BoutonWhatsApp'
import { HeroAccueil } from '@/components/home/HeroAccueil'
import { ALaUne } from '@/components/home/ALaUne'
import { FAQSection } from '@/components/sections/FAQSection'
import { MetiersIASection } from '@/components/sections/MetiersIASection'
import { getFormationsParSecteur } from '@/lib/formations/secteur-formations'
import { horsCollectionMetier } from '@/lib/formations/secteur-link'
import { GrilleFormations, type CatalogFormation } from '@/components/home/CourseCatalog'
import { getPlacesFormations } from '@/lib/formations/places-data'
import { ConcoursProchesSection } from '@/components/home/ConcoursProchesSection'
import { StudiaLiveSection } from '@/components/home/StudiaLiveSection'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireConcoursAvecCouvertures } from '@/lib/concours/galerie-prepas'
import { aujourdhuiLibreville, jourMois, prochaineEcheance, prochainesEcheances, type Concours } from '@/lib/concours/regles'
import { formationsAccueil, resumePrix, selectionAccueil } from '@/lib/home/selection'
import { formationsIA, WHATSAPP_NUMBER } from '@/lib/formations-ia'
import { getSessionsBySlug } from '@/lib/formations-ia-data'
import { COLONNES_REGLAGES, estAfficheAccueil, normaliserReglages } from '@/lib/home/event-settings'
import { MAX_HOME_SLIDES, type HomeSlide } from '@/lib/home/slides'
import { formatNumber } from '@/lib/utils'
import { EVENT_TYPE_LABELS, lienEvenement, typeEvenement } from '@/lib/events/rules'
import type { PresentielSession } from '@/types/formation'

// ─── Types & helpers ─────────────────────────────────────────────────

interface HomeEvent {
  id: string
  date: Date
  showTime: boolean
  titre: string
  tag: string
  lieu: string
  placesLeft: number | null
  prixLabel: string
  href: string
}

const TZ = 'Africa/Libreville'
// Lus en base avant le tri « affiché sur l'accueil » ; le nombre affiché vient des réglages.
const MAX_SESSIONS_LUES = 50

/** Borne basse de l'agenda : une session commencée depuis moins de 24 h reste affichée. */
const sinceYesterdayIso = () => new Date(Date.now() - 86400000).toISOString()

const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  d.toLocaleDateString('fr-FR', { timeZone: TZ, ...opts })

const prixLabel = (n: number | null) =>
  n === null ? 'Sur devis' : n > 0 ? `${formatNumber(n)} FCFA` : 'Gratuit'

function placesText(n: number | null): { label: string; tone: string } | null {
  if (n === null) return null
  if (n <= 0) return { label: 'Complet', tone: 'text-red-600 bg-red-50' }
  if (n <= 3) return { label: `Plus que ${n} place${n > 1 ? 's' : ''}`, tone: 'text-amber-700 bg-amber-50' }
  return { label: `${n} places`, tone: 'text-emerald-700 bg-emerald-50' }
}

// ─── Contenus éditoriaux ─────────────────────────────────────────────

// WHY: reprend le parcours réel de /entreprise/diagnostic (fiche de 2 min, questionnaire de 8 min,
// synthèse à la clôture). Aucun délai de rapport n'est promis : la synthèse dépend de la clôture.
const diagnosticSteps = [
  { title: 'Décrivez votre entreprise', text: 'Deux minutes : votre secteur et vos départements.' },
  { title: 'Vos équipes répondent', text: 'Un questionnaire adapté, 8 minutes par salarié sur son téléphone.' },
  {
    title: 'Recevez la synthèse',
    text: 'À la clôture : les heures passées par tâche et celles où l’IA peut vous en faire gagner.',
  },
]

// Valeurs purement illustratives — l'aperçu est étiqueté « Exemple » dans l'interface.
const reportPreview = [
  { label: 'Saisie et ressaisie de données', heures: 620 },
  { label: 'Comptes rendus et rapports', heures: 410 },
  { label: 'Recherche d’informations', heures: 350 },
  { label: 'Réponses aux e-mails', heures: 280 },
]
const REPORT_PREVIEW_MAX = Math.max(...reportPreview.map((r) => r.heures))


// ─── Sous-composants ─────────────────────────────────────────────────

function CatalogSearch({ className = '' }: { className?: string }) {
  return (
    <form
      action="/formations/en-ligne"
      role="search"
      className={`flex items-center gap-2 rounded-2xl bg-white p-2 ${className}`}
    >
      <Search className="ml-3 h-5 w-5 flex-shrink-0 text-gray-400" />
      <input
        type="search"
        name="q"
        aria-label="Rechercher une formation"
        placeholder="Que voulez-vous apprendre ?"
        className="min-w-0 flex-1 bg-transparent py-2.5 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none"
      />
      <button
        type="submit"
        className="flex-shrink-0 rounded-xl bg-gradient-to-r from-[#b8541c] to-[#a84d16] px-5 py-3 text-sm font-bold text-white transition-shadow hover:shadow-lg hover:shadow-[#e97e42]/40"
      >
        Rechercher
      </button>
    </form>
  )
}

function SectionHeader({
  title,
  description,
  action,
}: {
  title: React.ReactNode
  description: string
  action?: { href: string; label: string }
}) {
  return (
    <div className="mb-7 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <h2 className="font-heading text-3xl font-extrabold leading-tight text-gray-900 md:text-[2.6rem]">{title}</h2>
        <p className="mt-3 text-lg text-gray-500">{description}</p>
      </div>
      {action && (
        <Link
          href={action.href}
          className="group inline-flex flex-shrink-0 items-center gap-2 self-start rounded-full border border-gray-900 px-5 py-2.5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-900 hover:text-white md:self-auto"
        >
          {action.label}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  )
}

function EventRow({ event }: { event: HomeEvent }) {
  const places = placesText(event.placesLeft)
  return (
    <Link
      href={event.href}
      className="group flex items-center gap-4 rounded-2xl border border-[#ece4d8] bg-white p-4 transition-all hover:border-[#e97e42]/60 hover:shadow-[0_14px_34px_-20px_rgba(168,77,22,0.5)] sm:gap-5 sm:p-5"
    >
      <div className="flex h-[68px] w-[68px] flex-shrink-0 flex-col items-center justify-center rounded-xl bg-gray-900 text-white">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#f3a268]">
          {fmt(event.date, { month: 'short' }).replace('.', '')}
        </span>
        <span className="font-heading text-2xl font-extrabold leading-none">{fmt(event.date, { day: 'numeric' })}</span>
        <span className="text-[10px] capitalize text-white/60">{fmt(event.date, { weekday: 'short' }).replace('.', '')}</span>
      </div>

      <div className="min-w-0 flex-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#a84d16]">{event.tag}</span>
        <h3 className="font-heading font-bold leading-snug text-gray-900 group-hover:text-[#a84d16]">{event.titre}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" />
            {event.lieu}
          </span>
          {event.showTime && (
            <span>{event.date.toLocaleTimeString('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}</span>
          )}
          {places && <span className={`rounded-full px-2 py-0.5 font-semibold ${places.tone}`}>{places.label}</span>}
        </div>
      </div>

      <div className="hidden flex-shrink-0 flex-col items-end gap-1.5 sm:flex">
        <span className="font-heading text-sm font-extrabold text-gray-900">{event.prixLabel}</span>
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#a84d16]">
          Réserver
          <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  )
}

/** Fiches concours publiées ; liste vide si la table est illisible, pour que l'accueil s'affiche quand même. */
async function lireConcours(): Promise<Concours[]> {
  try {
    return (await lireConcoursAvecCouvertures(createAdminClient())) ?? []
  } catch {
    return []
  }
}

// ─── Page ────────────────────────────────────────────────────────────

export default async function HomePage() {
  const supabase = await createClient()

  const [slidesRes, formationsRes, sessionsRes, fiaSessions, reglagesRes, concours] = await Promise.all([
    supabase
      .from('home_slides')
      .select('id, ordre, titre, sous_titre, texte, cta_label, cta_href, image_url, is_active')
      .eq('is_active', true)
      .order('ordre', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(MAX_HOME_SLIDES),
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
      .gte('date_debut', sinceYesterdayIso())
      .order('date_debut', { ascending: true })
      .limit(MAX_SESSIONS_LUES),
    getSessionsBySlug(),
    supabase.from('home_settings').select(COLONNES_REGLAGES).maybeSingle(),
    lireConcours(),
  ])
  const aujourdHui = aujourdhuiLibreville()

  // Réglages de /admin/accueil ; valeurs par défaut si la table n'existe pas encore.
  const reglages = normaliserReglages(reglagesRes.data)

  // Mises en avant de /admin/accueil, montrées avec les formations.
  const slides = (slidesRes.data ?? []) as HomeSlide[]
  // La collection « Upgrade Métier » ne se montre que dans sa section, pas dans le catalogue.
  const formations = horsCollectionMetier(
    (formationsRes.data ?? []) as CatalogFormation[],
    await getFormationsParSecteur(),
  )
  const sessions = ((sessionsRes.data ?? []) as PresentielSession[]).filter((s) => estAfficheAccueil(s))
  // Agenda unifié : sessions en salle + prochaines journées IA
  const todayIso = sinceYesterdayIso().slice(0, 10)
  const nextFiaDate: Record<string, Date | undefined> = {}
  const events: HomeEvent[] = sessions.map((s) => ({
    id: `p-${s.id}`,
    date: new Date(s.date_debut),
    showTime: true,
    titre: s.titre,
    tag: EVENT_TYPE_LABELS[typeEvenement(s)],
    lieu: s.lieu || s.ville,
    placesLeft: s.places_total - s.places_reservees,
    prixLabel: prixLabel(s.prix_fcfa),
    href: lienEvenement(s.id),
  }))
  for (const f of reglages.journeesIa ? formationsIA : []) {
    // Le repli statique (base injoignable) peut contenir des dates passées : on les écarte.
    const list = (fiaSessions[f.slug] ?? []).filter((s) => s.date >= todayIso)
    if (list[0]) nextFiaDate[f.slug] = new Date(list[0].date)
    for (const s of list.slice(0, 2)) {
      events.push({
        id: `fia-${s.id}`,
        date: new Date(s.date),
        showTime: false,
        titre: `${f.titre} — ${f.sousTitre}`,
        tag: `Journée IA · ${f.tag}`,
        lieu: s.lieu,
        placesLeft: s.placesRestantes,
        prixLabel: prixLabel(f.prixFcfa),
        href: `/formations-ia/${f.slug}`,
      })
    }
  }
  events.sort((a, b) => a.date.getTime() - b.date.getTime())
  const agenda = events.slice(0, reglages.max)
  const nextEvent = agenda[0]

  const proposees = formationsAccueil(formations)
  const selection = selectionAccueil(formations, slides)
  const prix = resumePrix(proposees)
  const prochainConcours = prochainesEcheances(concours, aujourdHui, 1)[0]
  const dateConcours = prochainConcours && prochaineEcheance(prochainConcours, aujourdHui).date

  const portes = [
    {
      titre: 'Préparer un concours',
      info: dateConcours
        ? `Prochaine date : ${jourMois(dateConcours)}`
        : 'Dates, préparation, aide au dossier',
      href: '/concours',
    },
    {
      titre: 'Se former en ligne',
      info:
        prix.min === null
          ? 'Voir le catalogue'
          : `Dès ${formatNumber(prix.min)} FCFA${prix.gratuites > 0 ? `, ${prix.gratuites} gratuite${prix.gratuites > 1 ? 's' : ''}` : ''}`,
      href: '/formations/en-ligne',
    },
    { titre: 'Former mon équipe', info: 'Commencez par un diagnostic gratuit', href: '/entreprise/diagnostic' },
  ]

  return (
    <div className="flex flex-col bg-[#fbf8f3]">
      {/* ─── TITRE FIXE ET TROIS CHOIX ─────────────────────────────── */}
      <HeroAccueil
        portes={portes}
        evenement={nextEvent ? { titre: nextEvent.titre, date: fmt(nextEvent.date, { day: 'numeric', month: 'long' }) } : null}
      />

      {/* ─── CONCOURS : dates et prix de la préparation ────────────── */}
      <ConcoursProchesSection concours={concours} aujourdHui={aujourdHui} />

      {/* ─── FORMATIONS EN LIGNE ───────────────────────────────────── */}
      <section id="formations" className="w-full scroll-mt-20 bg-white py-14 md:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeader
            title={
              <>
                Formations <span className="text-[#c4622a]">en ligne</span>
              </>
            }
            description="Des cours IA concrets, à suivre à votre rythme : ateliers, formations courtes ou certifiantes."
          />
          <CatalogSearch className="mb-8 max-w-xl border border-[#ece4d8] shadow-sm" />

          <ALaUne slides={slides} />

          {selection.length > 0 ? (
            <GrilleFormations formations={selection} places={await getPlacesFormations(supabase)} />
          ) : (
            slides.length === 0 && (
              <div className="rounded-3xl border border-[#ece4d8] bg-[#fbf8f3] py-12 text-center">
                <p className="text-gray-600">Les premières formations arrivent bientôt.</p>
                <Link href="/contact" className="mt-4 inline-block font-semibold text-[#a84d16] hover:underline">
                  Être prévenu·e
                </Link>
              </div>
            )
          )}

          <Link
            href="/formations/en-ligne"
            className="group mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#b8541c] px-6 py-3.5 font-semibold text-white transition-colors hover:bg-[#a84d16] sm:w-auto"
          >
            Tout le catalogue
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      </section>

        {/* ─── 2 · ÉVÉNEMENTS EN PRÉSENTIEL : masqués tant qu'aucune date n'est publiée ── */}
        {nextEvent && (
        <section id="evenements" className="w-full scroll-mt-20 py-14 md:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <SectionHeader
              title={
                <>
                  Rendez-vous <span className="text-[#c4622a]">en salle</span>, à Libreville
                </>
              }
              description="Formations en présentiel, masterclass, présentations et événements : réservez votre place en ligne, les places sont limitées."
              action={{ href: '/formations/presentiel', label: 'Tout l’agenda' }}
            />

            <div className={`grid grid-cols-1 gap-8 ${reglages.journeesIa ? 'lg:grid-cols-[1.1fr_0.9fr]' : ''}`}>
              {/* Agenda */}
              <div>
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-500">
                  <CalendarDays className="h-4 w-4 text-[#e97e42]" />
                  Prochaines dates
                </h3>
                <div className="space-y-3">
                  {agenda.map((e) => (
                    <EventRow key={e.id} event={e} />
                  ))}
                </div>
              </div>

              {/* Programmes des journées IA (masquables depuis /admin/accueil) */}
              {reglages.journeesIa && (
              <div>
                <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-500">
                  <Users className="h-4 w-4 text-[#e97e42]" />
                  Les journées IA
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {formationsIA.map((f) => {
                    const next = nextFiaDate[f.slug]
                    return (
                      <Link
                        key={f.slug}
                        href={`/formations-ia/${f.slug}`}
                        className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl bg-gray-900 p-4 text-white"
                      >
                        <Image
                          src={`/fia-hero-${f.slug}-poster.jpg`}
                          alt=""
                          fill
                          sizes="(max-width: 1024px) 50vw, 260px"
                          className="object-cover opacity-70 transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0d0b] via-[#0f0d0b]/50 to-transparent" />
                        <span className="absolute left-3 top-3 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md">
                          {f.code} · {f.tag}
                        </span>
                        <div className="relative">
                          <h4 className="font-heading text-base font-extrabold leading-tight">{f.titre}</h4>
                          <p className="mt-1 text-xs text-white/70 line-clamp-2">{f.sousTitre}</p>
                          <p className="mt-2 text-xs font-semibold text-[#f3a268]">
                            {next ? fmt(next, { day: 'numeric', month: 'long' }) : 'Dates sur demande'} ·{' '}
                            {prixLabel(f.prixFcfa)}
                          </p>
                        </div>
                      </Link>
                    )
                  })}
                </div>
                <Link
                  href="/contact?sujet=presentiel"
                  className="mt-4 flex items-center justify-between rounded-2xl border border-dashed border-[#d9cdbb] px-5 py-4 text-sm transition-colors hover:border-[#e97e42] hover:bg-white"
                >
                  <span className="text-gray-600">
                    <strong className="text-gray-900">Une session pour vos équipes ?</strong> Toutes nos journées
                    existent en intra-entreprise.
                  </span>
                  <ArrowRight className="ml-3 h-5 w-5 flex-shrink-0 text-[#e97e42]" />
                </Link>
              </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ─── STUDIA LIVE, en version courte ────────────────────────── */}
      <StudiaLiveSection />

      {/* ─── UNE FORMATION PAR MÉTIER ──────────────────────────────── */}
      <MetiersIASection />

      {/* ─── DIAGNOSTIC ENTREPRISE ET RÉFÉRENCES ─────────────────────────────── */}
      <section id="diagnostic" className="relative w-full scroll-mt-20 overflow-hidden bg-[#0f0d0b] py-14 text-white md:py-20">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        <div className="pointer-events-none absolute -left-32 bottom-0 h-[420px] w-[420px] rounded-full bg-[#e97e42]/20 blur-[130px]" />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8">
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#f3a268]">
              Pour les entreprises
            </p>
            <h2 className="font-heading text-3xl font-extrabold leading-tight md:text-[2.6rem]">
              Où part le temps de vos équipes&nbsp;?
            </h2>
            <p className="mt-4 max-w-lg text-lg text-white/70">
              Un questionnaire adapté à votre secteur, rempli par vos collaborateurs. Vous voyez les tâches qui
              coûtent le plus d&apos;heures et celles où l&apos;IA peut faire gagner du temps.
            </p>

            <ol className="mt-8 space-y-4">
              {diagnosticSteps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-[#e97e42] font-heading text-sm font-extrabold text-[#f3a268]">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-heading font-bold">{s.title}</p>
                    <p className="text-sm text-white/60">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/entreprise/diagnostic"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#b8541c] to-[#a84d16] px-7 py-4 font-bold text-white transition-shadow hover:shadow-xl hover:shadow-[#e97e42]/30"
              >
                Lancer mon diagnostic gratuit
                <ArrowRight className="h-5 w-5" />
              </Link>
            </div>
            <p className="mt-4 text-sm text-white/70">Gratuit · sans engagement · 8 min par salarié</p>
            <p className="mt-6 border-t border-white/10 pt-5 text-sm text-white/70">
              Ils nous font confiance : <strong className="font-semibold text-white">SOBRAGA</strong> et{' '}
              <strong className="font-semibold text-white">CAISTAB</strong>
            </p>
          </div>

          {/* Aperçu de rapport (illustratif) */}
          <div className="rounded-3xl border border-white/10 bg-[#1b1714] p-6 shadow-2xl md:p-8">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-white/50">Exemple de synthèse</p>
                <p className="mt-1 font-heading text-lg font-bold">Heures par an, par tâche</p>
              </div>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/70">Aperçu</span>
            </div>

            <div className="mt-7 space-y-5">
              {reportPreview.map((r) => (
                <div key={r.label}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="text-white/80">{r.label}</span>
                    <span className="flex-shrink-0 pl-3 font-heading font-bold text-[#f3a268]">{r.heures} h</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#e97e42] to-[#f8b98a]"
                      style={{ width: `${Math.round((r.heures / REPORT_PREVIEW_MAX) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex items-start gap-3 rounded-2xl bg-white/5 p-4">
              <Send className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#f3a268]" />
              <p className="text-sm text-white/70">
                <strong className="text-white">Et ensuite :</strong> la synthèse indique aussi les sujets que vos
                équipes veulent approfondir et les formats qu&apos;elles préfèrent.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ─── FAQ ───────────────────────────────────────────────────── */}
      <FAQSection />

      {/* ─── CTA FINAL ─────────────────────────────────────────────── */}
      <section className="relative w-full overflow-hidden bg-gradient-to-br from-[#c4622a] via-[#b8541c] to-[#a84d16] py-14 md:py-20">
        <div className="absolute left-0 top-0 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-white/10 blur-3xl" />

        <div className="relative mx-auto max-w-3xl px-4 text-center text-white sm:px-6 lg:px-8">
          <h2 className="font-heading text-3xl font-extrabold leading-tight md:text-5xl">
            Votre prochaine compétence commence ici
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-white/90">
            Créez votre compte, choisissez une formation et commencez dès aujourd&apos;hui
            {nextEvent ? ', ou réservez votre place à notre prochain événement.' : '.'}
          </p>

          <div className="mt-8 flex flex-col justify-center gap-4 sm:flex-row">
            <Link href="/signup">
              <Button
                size="lg"
                className="w-full rounded-xl bg-white px-8 py-6 text-base font-bold text-[#a84d16] hover:bg-[#fbf8f3] sm:w-auto"
              >
                Créer mon compte gratuit
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </Link>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=Bonjour%2C%20je%20souhaite%20en%20savoir%20plus%20sur%20les%20formations%20Studia%20Academy`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button
                size="lg"
                variant="outline"
                className="w-full rounded-xl border-2 border-white bg-transparent px-8 py-6 text-base text-white hover:bg-white/15 hover:text-white sm:w-auto"
              >
                <MessageCircle className="mr-2 h-5 w-5" />
                Nous écrire sur WhatsApp
              </Button>
            </a>
          </div>
        </div>
      </section>

      <BoutonWhatsApp message="Bonjour, je souhaite en savoir plus sur les formations Studia Academy" />
    </div>
  )
}
