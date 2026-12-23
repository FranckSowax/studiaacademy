export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { ArrowRight, Bot, ShieldCheck } from 'lucide-react'
import { DepotForm } from '@/components/formateur/DepotForm'
import { EssaiForm } from '@/components/formateur/EssaiForm'
import { LecteurVideo } from '@/components/formateur/LecteurVideo'
import { MaquetteEnLigne, MaquetteSalle } from '@/components/home/StudiaLiveSection'
import { StudiaLiveVideo } from '@/components/home/StudiaLiveVideo'
import { lireConditions } from '@/lib/formateur/depots'
import { ETAPES_FORMATEUR, GARANTIE_DROITS, lireSrc, type ConditionsFormateur } from '@/lib/formateur/depots-regles'
import { essaiDisponible } from '@/lib/formateur/essais'
import { FORMATION_ESSAI } from '@/lib/formateur/essais-regles'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'
import { VIDEO_CONCEPT, VIDEO_STUDIA_LIVE } from '@/lib/formateur/videos'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Formateurs : votre formation interactive avec Studia Live | Studia Academy',
  description:
    'Studia Live transforme votre formation en formation interactive, en ligne et en présentiel à Libreville. Vous en gardez la propriété. Entretien sans engagement, essai de 24 h.',
  alternates: { canonical: '/formateurs' },
}

const H2 = 'font-heading text-2xl font-extrabold text-gray-900 md:text-3xl'
const CADRE = 'mx-auto max-w-6xl px-4 sm:px-6 lg:px-8'
const PRINCIPAL = 'inline-flex items-center gap-2 rounded-xl bg-[#a84d16] px-6 py-3.5 font-semibold text-white hover:bg-[#8a3d12]'

/** Ce que Studia Live fait des éléments d'un cours classique. */
const TRANSFORMATIONS = [
  { avant: 'Vos diapositives', apres: 'Des leçons animées, révélées point par point' },
  { avant: 'Vos questions à la salle', apres: 'Des quiz chronométrés et des sondages, où chacun répond depuis son téléphone' },
  { avant: 'Vos exercices', apres: 'Des ateliers et des exercices notés, corrigés tout de suite' },
  { avant: 'Votre tour de table', apres: 'Un classement et un bilan de séance pour chaque participant' },
]

const LIEUX = [
  {
    titre: 'En présentiel, une séance qui se joue ensemble',
    texte: 'Vous animez depuis votre console. Les réponses s’affichent en direct sur l’écran de la salle, et chacun voit sa progression. Vos cours se donnent dans nos locaux à Libreville.',
    maquette: MaquetteSalle,
  },
  {
    titre: 'En ligne, un cours que l’on suit jusqu’au bout',
    texte: 'Vos participants avancent à leur rythme avec leurs leçons, leurs notes et leurs exercices. Ils reprennent là où ils se sont arrêtés, sur téléphone ou sur ordinateur.',
    maquette: MaquetteEnLigne,
  },
]

/** Conditions saisies par l'admin, seulement celles qui sont renseignées. */
function conditionsAffichees(c: ConditionsFormateur): { titre: string; texte: string }[] {
  if (!c.afficher_public) return []
  const lignes: { titre: string; texte: string }[] = []
  if (c.part_en_ligne_pct) lignes.push({ titre: 'Votre part en ligne', texte: `${c.part_en_ligne_pct} % du prix de chaque vente.` })
  if (c.part_presentiel_pct) lignes.push({ titre: 'Votre part en présentiel', texte: `${c.part_presentiel_pct} % du prix de chaque place.` })
  if (c.locaux_mode) {
    const base = c.locaux_mode === 'inclus' ? 'Compris dans le partage des ventes : vous ne payez rien en plus.' : c.locaux_tarif_fcfa ? `${formatFcfa(c.locaux_tarif_fcfa)}.` : 'Payants.'
    lignes.push({ titre: 'Nos locaux', texte: [base, c.locaux_precision].filter(Boolean).join(' ') })
  }
  if (c.versement) lignes.push({ titre: 'Versement', texte: c.versement })
  return lignes
}

/** /formateurs — Studia Live présentée aux formateurs, l'essai de 24 h, le parcours et la demande d'entretien. */
export default async function FormateursPage({ searchParams }: { searchParams: Promise<{ src?: string | string[] }> }) {
  const src = lireSrc((await searchParams).src)
  // Une panne laisse les conditions vides : la page dit alors qu'elles sont fixées au protocole.
  const { conditions } = await lireConditions(createAdminClient())
  const lignes = conditionsAffichees(conditions)
  const essai = essaiDisponible()
  const videoConcept = essai ? VIDEO_CONCEPT : null

  return (
    <>
      <section className="bg-gradient-to-b from-[#fff7ed] to-white pb-16 pt-28">
        <div className={`${CADRE} grid items-center gap-12 ${videoConcept ? 'lg:grid-cols-2' : 'lg:grid-cols-[1.3fr_0.7fr]'}`}>
          <div>
            <h1 className="font-heading text-4xl font-extrabold leading-tight text-gray-900 md:text-5xl">Studia Live rend votre formation interactive</h1>
            <p className="mt-5 text-lg leading-relaxed text-gray-700">
              Vous avez l’expertise. Studia Live transforme votre formation en un cours moderne, pédagogique et interactif, à
              donner en ligne et en présentiel. Studia la distribue, et vous en restez propriétaire.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#deposer" className={PRINCIPAL}>
                Demander un entretien
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
              {essai && (
                <a href="#essai" className="inline-flex items-center rounded-xl border border-gray-900 px-6 py-3.5 font-semibold text-gray-900 hover:bg-white">
                  Essayer pendant 24 h
                </a>
              )}
            </div>
            <p className="mt-4 text-sm text-gray-600">Sans engagement, et sans envoyer vos supports.</p>
          </div>
          {videoConcept ? <LecteurVideo video={videoConcept} /> : <StudiaLiveVideo />}
        </div>
      </section>

      <section className={`${CADRE} py-14`} aria-labelledby="transformation">
        <h2 id="transformation" className={H2}>Ce que votre formation devient</h2>
        <dl className="mt-8 divide-y divide-[#f0ebe3] border-y border-[#f0ebe3]">
          {TRANSFORMATIONS.map((t) => (
            <div key={t.avant} className="grid gap-1 py-4 sm:grid-cols-[16rem_1fr] sm:gap-8">
              <dt className="text-gray-600">{t.avant}</dt>
              <dd className="font-heading text-lg font-bold text-gray-900">{t.apres}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 flex gap-4 rounded-2xl bg-[#fff7ed] p-6">
          <Bot className="h-7 w-7 shrink-0 text-[#a84d16]" aria-hidden />
          <div>
            <h3 className="font-heading text-lg font-bold text-gray-900">Un assistant IA accompagne vos étudiants</h3>
            <p className="mt-1 text-gray-700">
              Chaque formation a son assistant IA. Quand une notion n’est pas claire, l’étudiant lui pose sa question et reçoit
              une autre explication, même quand vous n’êtes pas là.
            </p>
          </div>
        </div>
      </section>

      <section className="border-y border-[#f0ebe3] bg-[#fbf8f3]" aria-labelledby="studia-live">
        <div className={`${CADRE} py-14`}>
          <h2 id="studia-live" className={H2}>Vos cours avec Studia Live</h2>
          {VIDEO_STUDIA_LIVE && <div className="mt-8"><LecteurVideo video={VIDEO_STUDIA_LIVE} /></div>}
          <div className="mt-10 space-y-14">
            {LIEUX.map((l, i) => (
              <div key={l.titre} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
                <div className={i % 2 ? 'lg:order-2' : undefined}>
                  <h3 className="font-heading text-xl font-bold text-gray-900">{l.titre}</h3>
                  <p className="mt-3 leading-relaxed text-gray-700">{l.texte}</p>
                </div>
                <div className="min-w-0"><l.maquette /></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {essai && (
        <section id="essai" className={`${CADRE} scroll-mt-20 py-14`} aria-labelledby="titre-essai">
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <h2 id="titre-essai" className={H2}>Essayez une formation pendant 24 h</h2>
              <p className="mt-4 text-lg text-gray-700">
                Mettez-vous à la place de vos participants. {FORMATION_ESSAI.titre}, notre formation au clavier et aux raccourcis,
                vous est ouverte en entier pendant 24 h : leçons animées, exercices notés et progression.
              </p>
              <p className="mt-4 text-gray-600">Les 24 h partent quand vous l’ouvrez. Prévoyez un ordinateur avec un clavier.</p>
            </div>
            <div className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-6"><EssaiForm src={src} /></div>
          </div>
        </section>
      )}

      <section className={`${CADRE} ${essai ? 'pb-14' : 'py-14'}`} aria-labelledby="etapes">
        <h2 id="etapes" className={H2}>De la première rencontre à la mise en ligne</h2>
        <p className="mt-3 max-w-3xl text-gray-700">Vous ne confiez vos supports qu’après avoir signé. Jusque-là, rien ne vous engage.</p>
        <ol className="mt-8 max-w-3xl">
          {ETAPES_FORMATEUR.map((e, i) => (
            <li key={e.titre} className="relative flex gap-5 pb-8 last:pb-0">
              {i < ETAPES_FORMATEUR.length - 1 && <span className="absolute left-[1.1rem] top-10 h-[calc(100%-2.75rem)] w-px bg-[#f3d6c2]" aria-hidden />}
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#a84d16] font-heading font-bold text-white" aria-hidden>{i + 1}</span>
              <div>
                <h3 className="font-heading text-lg font-bold text-gray-900">{e.titre}</h3>
                <p className="mt-1 leading-relaxed text-gray-700">{e.texte}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-[#141828] text-white" aria-labelledby="droits">
        <div className={`${CADRE} grid gap-6 py-14 lg:grid-cols-[auto_1fr] lg:gap-10`}>
          <ShieldCheck className="h-12 w-12 text-[#f3a268]" aria-hidden />
          <div className="max-w-3xl">
            <h2 id="droits" className="font-heading text-2xl font-extrabold md:text-3xl">{GARANTIE_DROITS}</h2>
            <p className="mt-4 text-lg text-white/85">
              La propriété intellectuelle de votre formation vous est garantie et réservée. C’est écrit dans le protocole
              d’accord que nous signons ensemble, avant que vous nous transmettiez le moindre support.
            </p>
          </div>
        </div>
      </section>

      <section className={`${CADRE} py-14`} aria-labelledby="conditions">
        <h2 id="conditions" className={H2}>Vos conditions</h2>
        {lignes.length > 0 && (
          <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {lignes.map((l) => (
              <div key={l.titre}>
                <dt className="font-heading font-bold text-gray-900">{l.titre}</dt>
                <dd className="mt-1 text-sm text-gray-600">{l.texte}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-4 max-w-3xl text-gray-700">
          Nous fixons ensemble, pendant l’entretien, le prix de vente, votre part et l’usage de nos locaux. Tout est écrit dans le
          protocole d’accord, que vous lisez avant de le signer.
        </p>
      </section>

      <section id="deposer" className="scroll-mt-20 border-t border-[#f0ebe3] bg-[#fbf8f3]" aria-labelledby="titre-depot">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <h2 id="titre-depot" className={H2}>Décrivez votre formation</h2>
          <p className="mt-2 text-gray-700">Nous vous écrivons ensuite sur WhatsApp pour fixer un entretien, sans engagement.</p>
          <div className="mt-8">
            <DepotForm src={src} />
          </div>
        </div>
      </section>
    </>
  )
}
