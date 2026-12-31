export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, CheckCircle, CheckSquare, ListOrdered, ShieldAlert, Timer, Users } from 'lucide-react'
import { BadgeCategorie, BadgeStatut, BadgeZone, Rebours } from '@/components/concours/ConcoursCard'
import { AlerteDate } from '@/components/concours/AlerteDate'
import { DemandeForm } from '@/components/concours/DemandeForm'
import {
  aujourdhuiLibreville,
  categorieDe,
  CONTENU_AIDE_INSCRIPTION,
  dateLongue,
  EXERCICES_ENTRETIEN,
  INFOS_CATEGORIES,
  inscriptionSeule,
  LIBELLES_ECHEANCE,
  LIBELLES_FAMILLES,
  lecteurVideo,
  PARCOURS,
  parcoursConseille,
  PRIX_INSCRIPTION_SEULE,
  PRIX_PREPA_ENTRETIEN,
  prochaineEcheance,
  statutAffiche,
  selectionParEntretien,
} from '@/lib/concours/regles'
import { lireAlerte } from '@/lib/concours/alertes'
import { attendDate, noteSansVerification } from '@/lib/concours/alertes-regles'
import { lireConcoursPublie } from '@/lib/concours/service'
import { dureeFormule, dureesPrepa, FORMULES, fusionnerPrepa, LIBELLES_FORMULES, lirePrepasConcours, lireProgrammePrepa } from '@/lib/concours/preparation'
import { codeLiveActif } from '@/lib/studia-live/lancement'
import { lireEtapesPayees, reclamerPrepasPayees } from '@/lib/concours/acces-prepa'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lienWhatsApp } from '@/lib/formations-ia'
import { formatNumber } from '@/lib/utils'

type Params = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const c = await lireConcoursPublie(createAdminClient(), slug)
  if (!c) return { title: 'Concours introuvable | Studia Academy' }
  const seule = inscriptionSeule(c)
  return {
    title: `${c.intitule} : dates, conditions et ${seule ? 'aide à l’inscription' : 'préparation'} | Studia Academy`,
    description: c.resume ?? `${c.intitule} (${c.organisme}) : conditions, pièces à fournir, calendrier et ${seule ? 'aide à l’inscription' : 'préparation en ligne'}.`,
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

  // Préparation en ligne rattachée à la fiche (formations Standard, Intensif, Commando) :
  // cette fiche est sa seule page publique, elle en reprend donc le contenu.
  const admin = createAdminClient()
  const prepas = await lirePrepasConcours(admin, c.id)
  const durees = dureesPrepa(prepas)
  const cleParcours = parcoursConseille({ ...c, durees_prepa: durees }, aujourdHui)
  const parcours = PARCOURS[cleParcours]
  // Fiche « aide à l'inscription seulement » : aucun contenu de préparation, même si une formation est rattachée.
  const seule = inscriptionSeule(c)
  const prepa = seule ? null : fusionnerPrepa(c, prepas)
  const surLive = prepa ? codeLiveActif(prepa.principale) !== null : false
  const programme = prepa && !surLive ? await lireProgrammePrepa(admin, prepa.principale.id) : []
  // Élève déjà inscrit à l'une des formules : accès direct à sa préparation.
  let prepaSuivie: string | null = null
  let connecte = false
  // « S'inscrire étape par étape » est un service vendu : affiché seulement à qui a payé.
  let etapes: string[] = []
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) {
    connecte = true
    if (prepas.length > 0) {
      // Préparation payée sur cette fiche avant d'avoir un compte (ou sous ce compte) :
      // l'accès s'ouvre ici, à la première visite connectée.
      await reclamerPrepasPayees(admin, c.id, user)
      const { data } = await supabase
        .from('formation_enrollments')
        .select('formation_id')
        .eq('user_id', user.id)
        .in('formation_id', prepas.map((p) => p.id))
        .in('status', ['active', 'completed'])
        .limit(1)
        .maybeSingle()
      const suivie = data ? prepas.find((p) => p.id === (data as { formation_id: string }).formation_id) : undefined
      prepaSuivie = suivie?.slug ?? null
    }
    etapes = await lireEtapesPayees(admin, c.id, user, prepaSuivie !== null)
  }

  // Concours sans date : dernière vérification de l'agent, et alerte WhatsApp pour les inscrits.
  const alerte = attendDate(c, aujourdHui) ? await lireAlerte(admin, c.id, user?.id ?? null) : null
  const verifieeLe = c.date_verif ? dateLongue(c.date_verif) : null
  const note = noteSansVerification(c.dates_note)

  const video = lecteurVideo(prepa?.videoUrl ?? c.prepa_video_url)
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
            Concours, bourses, stages, certifications et recrutements
          </Link>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <BadgeCategorie c={c} />
            <BadgeZone zone={c.zone} />
            {LIBELLES_FAMILLES[c.famille] !== info.libelle && (
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold">{LIBELLES_FAMILLES[c.famille]}</span>
            )}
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
                  <Rebours jours={e.jours} sombre />
                </div>
              </div>
            )}
            {alerte && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] px-6 py-5">
                <p className="font-semibold">Date pas encore publiée</p>
                {verifieeLe && <p className="mt-1 text-sm font-semibold text-red-400">Vérifiée le {verifieeLe}</p>}
                <a href="#alerte" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#f3a268] underline underline-offset-4">
                  Me prévenir sur WhatsApp
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_420px] lg:px-8">
        <div className="space-y-5">
          {prepa?.cover && (
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[#ece4d8] bg-white">
              <Image
                src={prepa.cover}
                alt={`Couverture : ${prepa.titre}`}
                fill
                priority
                sizes="(min-width: 1280px) 770px, (min-width: 1024px) 60vw, 100vw"
                className="object-cover"
              />
            </div>
          )}
          {video && (
            <div className="overflow-hidden rounded-2xl border border-[#ece4d8] bg-black">
              <div className="relative aspect-video w-full">
                {video.type === 'fichier' ? (
                  <video src={video.src} controls preload="metadata" playsInline className="absolute inset-0 h-full w-full" />
                ) : (
                  <iframe
                    src={video.src}
                    title={`Présentation : ${prepa?.titre ?? c.prepa_titre ?? c.intitule}`}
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
            {note && (
              <p className="mt-3">
                {note}
                {alerte && verifieeLe && <span className="font-semibold text-red-700"> Vérifié le {verifieeLe}.</span>}
              </p>
            )}
          </Bloc>

          {prepa && (
            <Bloc icon={BookOpen} titre={`La préparation en ligne : ${prepa.titre}`}>
              {prepa.description && <p className="whitespace-pre-line">{prepa.description}</p>}
              {prepa.objectifs.length > 0 && (
                <>
                  <h3 className="mt-5 font-semibold text-gray-900">Ce que vous allez travailler</h3>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                    {prepa.objectifs.map((o) => (
                      <li key={o} className="flex gap-2">
                        <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#e97e42]" aria-hidden />
                        {o}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h3 className="mt-5 font-semibold text-gray-900">Les formules</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                {FORMULES.map((formule) => (
                  <li key={formule} className="rounded-xl bg-[#faf7f2] p-3">
                    <p className="font-semibold text-gray-900">{LIBELLES_FORMULES[formule]}</p>
                    <p className="mt-0.5 text-sm text-gray-600">
                      {dureeFormule(formule, prepa.formules.find((x) => x.formule === formule)?.prepa, prepa.principale)}
                    </p>
                  </li>
                ))}
              </ul>
              {prepa.prerequis.length > 0 && (
                <>
                  <h3 className="mt-5 font-semibold text-gray-900">Prérequis</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {prepa.prerequis.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </>
              )}
              {programme.length > 0 && (
                <>
                  <h3 className="mt-5 font-semibold text-gray-900">Programme · {programme.length} leçons</h3>
                  <ol className="mt-2 divide-y divide-[#f1ebe2] rounded-xl border border-[#ece4d8]">
                    {programme.map((l, i) => (
                      <li key={l.id} className="flex items-center gap-3 px-3 py-2">
                        <span className="w-5 text-xs text-gray-400">{i + 1}</span>
                        <span className="flex-1">{l.titre}</span>
                        {(l.duree_minutes ?? 0) > 0 && <span className="text-xs text-gray-400">{l.duree_minutes} min</span>}
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {surLive && (
                <p className="mt-5 rounded-xl bg-[#faf7f2] p-3">
                  Séances en ligne avec exercices interactifs, examens blancs chronométrés et corrigés, avancement suivi dans
                  votre tableau de bord.
                </p>
              )}
            </Bloc>
          )}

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

          {alerte && (
            <AlerteDate
              concoursId={c.id}
              slug={c.slug}
              verifieeLe={verifieeLe}
              connecte={connecte}
              alerte={alerte}
              lienSecours={lienWhatsApp(`Bonjour, prévenez-moi quand les dates seront publiées : ${c.intitule}`)}
            />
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

          {etapes.length > 0 && (
            <Bloc icon={ListOrdered} titre="S’inscrire étape par étape">
              <ol className="space-y-2">
                {etapes.map((s, i) => (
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
            {prepaSuivie && (
              <a
                href={`/formations/${prepaSuivie}/suivre`}
                className="mb-5 flex items-center justify-between gap-3 rounded-2xl bg-[#0f0d0b] px-4 py-3 text-sm font-semibold text-white hover:bg-[#2a2420]"
              >
                Accéder à ma préparation
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
            )}
            <p className="text-xs font-semibold uppercase tracking-wider text-[#e97e42]">
              {seule
                ? 'Aide à l’inscription'
                : selectionParEntretien(categorie)
                  ? 'Préparation à l’entretien'
                  : categorie === 'certification'
                    ? 'Préparation à l’examen'
                    : categorie === 'bourse'
                      ? 'Préparation à la bourse'
                      : 'Préparation au concours'}
            </p>
            <p className="mt-3 rounded-2xl bg-[#faf7f2] p-4 text-sm text-gray-700">
              <span className={`mr-2 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${info.couleur}`}>{info.libelle}</span>
              {info.definition}
            </p>
            {seule ? (
              <>
                <h2 className="mt-4 font-heading text-xl font-extrabold text-gray-900">Déposer un dossier complet, dans les temps</h2>
                <ul className="mt-3 space-y-2 text-sm text-gray-700">
                  {CONTENU_AIDE_INSCRIPTION.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CheckSquare className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#e97e42]" aria-hidden />
                      {x}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-orange-50/70 px-4 py-3 text-sm">
                  <span className="font-semibold text-[#a84d16]">Aide à l’inscription</span>
                  <strong className="text-lg text-gray-900">{formatNumber(PRIX_INSCRIPTION_SEULE)} FCFA</strong>
                </p>
              </>
            ) : selectionParEntretien(categorie) ? (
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
                <h2 className="mt-4 font-heading text-xl font-extrabold text-gray-900">
                  {prepa?.titre ?? c.prepa_titre ?? `Préparer : ${c.intitule}`}
                </h2>
                {(c.prepa_description ?? prepa?.principale.sous_titre) && (
                  <p className="mt-2 text-sm text-gray-600">{c.prepa_description ?? prepa?.principale.sous_titre}</p>
                )}
                <div className="mt-4 rounded-2xl bg-[#faf7f2] p-4">
                  <p className="text-sm font-semibold text-gray-900">{parcours.titre} conseillé aujourd’hui</p>
                  <p className="mt-1 text-sm text-gray-600">{parcours.description}</p>
                </div>
                {c.prepa_prix_fcfa === null && (
                  <p className="mt-4 text-sm text-gray-700">Tarif communiqué sur WhatsApp selon le parcours.</p>
                )}
              </>
            )}
            {(seule || selectionParEntretien(categorie)) && <p className="mt-2 text-xs text-gray-500">Prix TTC.</p>}
            {prepa && !connecte && !prepaSuivie && (
              <p className="mt-5 rounded-2xl bg-orange-50/70 p-4 text-sm text-gray-700">
                <Link href={`/login?redirect=/concours/${c.slug}`} className="font-semibold text-[#a84d16] underline">
                  Connectez-vous
                </Link>{' '}
                avant de payer : votre préparation s’ouvre dès le paiement. Sans compte, indiquez votre e-mail ; l’accès
                s’ouvrira quand vous reviendrez ici connecté avec cette adresse.
              </p>
            )}
            <div className="mt-5 border-t border-[#f1ebe2] pt-5">
              {seule && statut === 'clos' ? (
                <p className="rounded-2xl bg-[#faf7f2] p-4 text-sm text-gray-700">
                  Les inscriptions sont closes.{' '}
                  <a
                    href={lienWhatsApp(`Bonjour, prévenez-moi de la prochaine session : ${c.intitule}`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#a84d16] underline"
                  >
                    Me prévenir de la prochaine session
                  </a>
                </p>
              ) : (
                <DemandeForm
                  concoursId={c.id}
                  intitule={c.intitule}
                  sansDate={!e.date}
                  prixStandard={c.prepa_prix_fcfa}
                  parcours={cleParcours}
                  durees={durees}
                  categorie={categorie}
                  inscriptionSeule={seule}
                />
              )}
            </div>
          </div>
          <p className="mt-3 px-2 text-xs text-gray-500">
            {seule ? 'Service indépendant' : 'Préparation indépendante'} : Studia Academy n’est pas l’organisateur, ne recrute pas et ne délivre pas le diplôme ou la
            certification.
          </p>
        </aside>
      </div>
    </div>
  )
}
