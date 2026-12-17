export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, ArrowLeft, CheckSquare, ListOrdered, ShieldAlert, Timer, Users } from 'lucide-react'
import { BadgeCategorie, BadgeStatut, BadgeZone, Rebours } from '@/components/concours/ConcoursCard'
import { DemandeForm } from '@/components/concours/DemandeForm'
import {
  aujourdhuiLibreville,
  categorieDe,
  dateLongue,
  EXERCICES_ENTRETIEN,
  INFOS_CATEGORIES,
  LIBELLES_ECHEANCE,
  LIBELLES_FAMILLES,
  FORMULES_AFFICHEES,
  formuleDeGrille,
  lecteurVideo,
  PARCOURS,
  parcoursConseille,
  PRIX_INSCRIPTION_SEULE,
  PRIX_PREPA_ENTRETIEN,
  prixParcours,
  prochaineEcheance,
  statutAffiche,
} from '@/lib/concours/regles'
import { lireConcoursPublie } from '@/lib/concours/service'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatNumber } from '@/lib/utils'

type Params = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const c = await lireConcoursPublie(createAdminClient(), slug)
  if (!c) return { title: 'Concours introuvable | Studia Academy' }
  return {
    title: `${c.intitule} : dates, conditions et préparation | Studia Academy`,
    description: c.resume ?? `${c.intitule} (${c.organisme}) : conditions, pièces à fournir, calendrier et préparation en ligne.`,
  }
}

function Bloc({ icon: Icon, titre, children }: { icon: typeof Users; titre: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#ece4d8] bg-white p-6">
      <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold text-gray-900">
        <Icon className="h-5 w-5 text-[#e97e42]" aria-hidden />
        {titre}
      </h2>
      <div className="mt-3 text-sm leading-relaxed text-gray-700">{children}</div>
    </section>
  )
}

export default async function ConcoursFichePage({ params }: Params) {
  const { slug } = await params
  const c = await lireConcoursPublie(createAdminClient(), slug)
  if (!c) notFound()

  const aujourdHui = aujourdhuiLibreville()
  const e = prochaineEcheance(c, aujourdHui)
  const statut = statutAffiche(c, aujourdHui)
  const cleParcours = parcoursConseille(c, aujourdHui)
  const parcours = PARCOURS[cleParcours]
  const formuleConseillee = formuleDeGrille(cleParcours)
  const video = lecteurVideo(c.prepa_video_url)
  const categorie = categorieDe(c.famille)
  const info = INFOS_CATEGORIES[categorie]
  const dates: Array<[string, string | null]> = [
    ['Ouverture des inscriptions', c.date_ouverture],
    ['Clôture des inscriptions', c.date_limite],
    ['Épreuve', c.date_epreuve],
  ]

  return (
    <div className="bg-[#faf7f2]">
      <section className="bg-[#0f0d0b] pb-14 pt-16 text-white md:pt-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Link href="/concours" className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-[#f3a268]">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Concours, certifications et recrutements
          </Link>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <BadgeCategorie c={c} />
            <BadgeZone zone={c.zone} />
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold">{LIBELLES_FAMILLES[c.famille]}</span>
            <BadgeStatut statut={statut} />
          </div>
          <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="flex items-start gap-5">
              {c.image_url && c.image_type === 'logo' && (
                <span className="relative hidden h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-white sm:block">
                  <Image src={c.image_url} alt={`Logo : ${c.organisme}`} fill sizes="80px" className="object-contain p-2" />
                </span>
              )}
              <div>
                <h1 className="max-w-3xl font-heading text-3xl font-extrabold leading-tight md:text-5xl">{c.intitule}</h1>
                <p className="mt-3 text-white/60">{c.organisme}</p>
                {c.resume && <p className="mt-4 max-w-2xl text-white/80">{c.resume}</p>}
              </div>
            </div>
            {e.date && e.quoi && e.jours !== null && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-6 py-5">
                <p className="text-xs uppercase tracking-wider text-white/50">{LIBELLES_ECHEANCE[e.quoi]}</p>
                <p className="mt-1 font-semibold">{dateLongue(e.date)}</p>
                <div className="mt-2">
                  <Rebours jours={e.jours} />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_420px] lg:px-8">
        <div className="space-y-5">
          {video && (
            <div className="overflow-hidden rounded-2xl border border-[#ece4d8] bg-black">
              <div className="relative aspect-video w-full">
                {video.type === 'fichier' ? (
                  <video src={video.src} controls preload="metadata" playsInline className="absolute inset-0 h-full w-full" />
                ) : (
                  <iframe
                    src={video.src}
                    title={`Présentation : ${c.prepa_titre ?? c.intitule}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                    loading="lazy"
                    className="absolute inset-0 h-full w-full"
                  />
                )}
              </div>
            </div>
          )}
          {c.image_url && c.image_type === 'affiche' && (
            <figure className="overflow-hidden rounded-2xl border border-[#ece4d8] bg-white">
              <div className="relative aspect-[4/3] w-full bg-[#faf7f2]">
                <Image
                  src={c.image_url}
                  alt={`Affiche : ${c.intitule}`}
                  fill
                  sizes="(min-width: 1024px) 60vw, 100vw"
                  className="object-contain"
                />
              </div>
              <figcaption className="px-4 py-2 text-xs text-gray-500">Affiche officielle publiée par {c.organisme}.</figcaption>
            </figure>
          )}
          <Bloc icon={Timer} titre="Calendrier">
            <ul className="grid gap-2 sm:grid-cols-3">
              {dates.map(([label, d]) => (
                <li key={label} className="rounded-xl bg-[#faf7f2] p-3">
                  <p className="text-xs text-gray-500">{label}</p>
                  <p className="mt-0.5 font-semibold text-gray-900">{d ? dateLongue(d) : 'À confirmer'}</p>
                </li>
              ))}
            </ul>
            {c.dates_note && <p className="mt-3">{c.dates_note}</p>}
          </Bloc>

          {(c.nationalites || c.conditions) && (
            <Bloc icon={Users} titre="Qui peut candidater ?">
              {c.nationalites && (
                <p>
                  <strong>Nationalités : </strong>
                  {c.nationalites}
                </p>
              )}
              {c.conditions && <p className="mt-2">{c.conditions}</p>}
            </Bloc>
          )}

          {(c.epreuves || c.inscription_mode || c.frais) && (
            <Bloc icon={ListOrdered} titre="Épreuves et inscription">
              {c.epreuves && <p>{c.epreuves}</p>}
              {c.inscription_mode && (
                <p className="mt-2">
                  <strong>Inscription : </strong>
                  {c.inscription_mode}
                </p>
              )}
              {c.frais && (
                <p className="mt-2">
                  <strong>Frais de l’organisateur : </strong>
                  {c.frais}
                </p>
              )}
            </Bloc>
          )}

          {c.pieces.length > 0 && (
            <Bloc icon={CheckSquare} titre="Pièces à réunir">
              <ul className="space-y-2">
                {c.pieces.map((p) => (
                  <li key={p} className="flex gap-2">
                    <CheckSquare className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </Bloc>
          )}

          {c.etapes.length > 0 && (
            <Bloc icon={ListOrdered} titre="S’inscrire étape par étape">
              <ol className="space-y-2">
                {c.etapes.map((s, i) => (
                  <li key={s} className="flex gap-3">
                    <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#0f0d0b] text-xs font-bold text-white">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </Bloc>
          )}

          {c.pieges.length > 0 && (
            <Bloc icon={ShieldAlert} titre="Pièges à éviter">
              <ul className="list-disc space-y-1.5 pl-5">
                {c.pieges.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Bloc>
          )}

          <div className="rounded-2xl border border-dashed border-[#d9cdbb] p-5 text-sm text-gray-600">
            {c.date_verif && (
              <p>Informations vérifiées le {dateLongue(c.date_verif)}. Seule l’information publiée par l’organisateur fait foi.</p>
            )}
            {c.fiabilite === 'secondaire' && (
              <p className="mt-2 flex items-start gap-2 text-amber-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
                Certaines dates viennent d’une source non officielle et restent à confirmer.
              </p>
            )}
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-[#ece4d8] bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#e97e42]">
              {categorie === 'recrutement'
                ? 'Préparation à l’entretien'
                : categorie === 'certification'
                  ? 'Préparation à l’examen'
                  : 'Préparation au concours'}
            </p>
            <p className="mt-3 rounded-2xl bg-[#faf7f2] p-4 text-sm text-gray-700">
              <span className={`mr-2 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${info.couleur}`}>{info.libelle}</span>
              {info.definition}
            </p>
            {categorie === 'recrutement' ? (
              <>
                <h2 className="mt-4 font-heading text-xl font-extrabold text-gray-900">Réussir vos entretiens et tests techniques</h2>
                <p className="mt-2 text-sm text-gray-600">{info.offre}</p>
                <ul className="mt-3 space-y-2 text-sm text-gray-700">
                  {EXERCICES_ENTRETIEN.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CheckSquare className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#e97e42]" aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
                <ul className="mt-4 divide-y divide-[#f1ebe2] rounded-2xl border border-[#ece4d8] text-sm">
                  <li className="flex items-center justify-between gap-3 bg-orange-50/70 px-4 py-3">
                    <span className="font-semibold text-[#a84d16]">Préparation entretiens + tests techniques</span>
                    <strong className="text-lg text-gray-900">{formatNumber(PRIX_PREPA_ENTRETIEN)} FCFA</strong>
                  </li>
                  <li className="flex items-center justify-between gap-3 px-4 py-3 text-gray-600">
                    <span>
                      Aide à la candidature seule
                      <span className="block text-xs text-gray-500">offerte avec la préparation</span>
                    </span>
                    <strong className="text-gray-700">{formatNumber(PRIX_INSCRIPTION_SEULE)} FCFA</strong>
                  </li>
                </ul>
              </>
            ) : (
              <>
                <h2 className="mt-4 font-heading text-xl font-extrabold text-gray-900">{c.prepa_titre ?? `Préparer : ${c.intitule}`}</h2>
                {c.prepa_description && <p className="mt-2 text-sm text-gray-600">{c.prepa_description}</p>}
                <div className="mt-4 rounded-2xl bg-[#faf7f2] p-4">
                  <p className="text-sm font-semibold text-gray-900">{parcours.titre} conseillé aujourd’hui</p>
                  <p className="mt-1 text-sm text-gray-600">{parcours.description}</p>
                </div>
                {c.prepa_prix_fcfa !== null ? (
                  <ul className="mt-4 divide-y divide-[#f1ebe2] rounded-2xl border border-[#ece4d8] text-sm">
                    {FORMULES_AFFICHEES.map(({ parcours: p, delai }) => {
                      const actif = p === formuleConseillee
                      return (
                        <li key={p} className={`flex items-center justify-between gap-3 px-4 py-3 ${actif ? 'bg-orange-50/70' : ''}`}>
                          <span>
                            <span className={`font-semibold ${actif ? 'text-[#a84d16]' : 'text-gray-900'}`}>
                              {PARCOURS[p].titre.replace('Parcours ', '')}
                            </span>
                            <span className="block text-xs text-gray-500">
                              {delai} avant l’épreuve{actif ? ' · conseillé pour vous' : ''}
                            </span>
                          </span>
                          <strong className={actif ? 'text-lg text-gray-900' : 'text-gray-700'}>
                            {formatNumber(prixParcours(c.prepa_prix_fcfa, p) ?? 0)} FCFA
                          </strong>
                        </li>
                      )
                    })}
                    <li className="flex items-center justify-between gap-3 px-4 py-3 text-gray-600">
                      <span>
                        Aide à l’inscription seule
                        <span className="block text-xs text-gray-500">offerte avec une préparation</span>
                      </span>
                      <strong className="text-gray-700">{formatNumber(PRIX_INSCRIPTION_SEULE)} FCFA</strong>
                    </li>
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-gray-700">Tarif communiqué sur WhatsApp selon le parcours.</p>
                )}
              </>
            )}
            <p className="mt-2 text-xs text-gray-500">Prix TTC.</p>
            <div className="mt-5 border-t border-[#f1ebe2] pt-5">
              <DemandeForm
                concoursId={c.id}
                intitule={c.intitule}
                sansDate={!e.date}
                prixStandard={c.prepa_prix_fcfa}
                parcours={cleParcours}
                categorie={categorie}
              />
            </div>
          </div>
          <p className="mt-3 px-2 text-xs text-gray-500">
            Préparation indépendante : Studia Academy n’est pas l’organisateur, ne recrute pas et ne délivre pas le diplôme ou la
            certification.
          </p>
        </aside>
      </div>
    </div>
  )
}
