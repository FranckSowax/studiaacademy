import Link from 'next/link'
import { BellRing, ChevronRight } from 'lucide-react'
import { type FicheCalendrier, phraseEcheance, prixPrepa } from '@/lib/concours/calendrier'
import { LIBELLES_FORMULES } from '@/lib/concours/preparation'
import { categorieDe, type Echeance, INFOS_CATEGORIES, prochaineEcheance, statutAffiche } from '@/lib/concours/regles'
import { lienWhatsApp } from '@/lib/formations-ia'
import { formatNumber } from '@/lib/utils'
import { LogoInstitution } from './ConcoursCard'

/** Une clôture à moins de 30 jours passe en rouge : c'est la seule échéance qui ferme une porte. */
const CLOTURE_PROCHE = 30

function couleurEcheance(e: Echeance): string {
  if (e.quoi === 'ouverture') return 'text-emerald-800'
  if (e.quoi === 'cloture' && e.jours !== null && e.jours <= CLOTURE_PROCHE) return 'text-red-700'
  return 'text-gray-700'
}

function Pastille({ date }: { date: string }) {
  const d = new Date(`${date}T12:00:00Z`)
  return (
    <time
      dateTime={date}
      className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#0f0d0b] leading-none text-white"
    >
      <span className="font-heading text-xl font-extrabold tabular-nums">{d.getUTCDate()}</span>
      <span className="mt-1 text-xs font-semibold text-[#f3a268]">
        {d.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' })}
      </span>
    </time>
  )
}

function Logo({ c, className }: { c: FicheCalendrier; className: string }) {
  return (
    <span className={`relative shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ece4d8] bg-white ${className}`}>
      <LogoInstitution c={c} />
    </span>
  )
}

function Prix({ c, aujourdHui }: { c: FicheCalendrier; aujourdHui: string }) {
  const { prix, formule, aPartirDe } = prixPrepa(c, aujourdHui)
  if (prix === null) return <>Prépa : tarif sur WhatsApp</>
  const nom = categorieDe(c.famille) === 'recrutement' ? 'Prépa entretien' : formule && !aPartirDe ? `Prépa ${LIBELLES_FORMULES[formule]}` : 'Prépa'
  return (
    <>
      {nom} {aPartirDe ? 'dès' : ':'} <span className="whitespace-nowrap">{formatNumber(prix)} FCFA</span>
    </>
  )
}

/**
 * Une fiche en une ligne compacte : date, nom, échéance en clair, prix de la préparation.
 * Toute la ligne mène à la fiche ; sans date publiée, un lien propose d'être prévenu sur WhatsApp.
 *
 * @example
 * <LigneConcours c={fiche} aujourdHui="2026-12-30" />
 */
export function LigneConcours({ c, aujourdHui }: { c: FicheCalendrier; aujourdHui: string }) {
  const e = prochaineEcheance(c, aujourdHui)
  const statut = statutAffiche(c, aujourdHui)
  const ouverte = statut !== 'clos'
  const datee = ouverte && e.date !== null
  const aPrevenir = ouverte && !datee && statut !== 'permanent'
  // Le titre du groupe dit déjà « Dates pas encore publiées » : la note ne s'affiche que si elle ajoute quelque chose.
  const note = c.dates_note?.startsWith('Dates pas encore publiées') ? null : c.dates_note
  const info = !ouverte ? 'Session close' : datee ? phraseEcheance(e) : statut === 'permanent' ? 'Examen toute l’année, à la date de votre choix' : note
  return (
    <li className="group relative flex items-start gap-3.5 rounded-2xl border border-[#ece4d8] bg-white p-3.5 transition-colors focus-within:border-[#b8541c] hover:border-[#b8541c]">
      {datee ? <Pastille date={e.date!} /> : <Logo c={c} className="flex h-14 w-14" />}
      <div className="min-w-0 flex-1">
        <h3 className="font-heading text-[15px] font-bold leading-snug text-gray-900 md:text-base">
          <Link href={`/concours/${c.slug}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-4 focus-visible:after:ring-[#e97e42]/30">
            {c.intitule}
          </Link>
        </h3>
        <p className="mt-0.5 truncate text-xs text-gray-500">
          {INFOS_CATEGORIES[categorieDe(c.famille)].libelle} · {c.organisme}
        </p>
        {info && <p className={`mt-1 line-clamp-2 text-sm ${datee ? `font-semibold ${couleurEcheance(e)}` : 'text-gray-600'}`}>{info}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-4">
          <p className="text-sm font-semibold text-[#a84d16]">
            <Prix c={c} aujourdHui={aujourdHui} />
          </p>
          {aPrevenir && (
            <a
              href={lienWhatsApp(`Bonjour, prévenez-moi quand les dates seront publiées : ${c.intitule}`)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Me prévenir sur WhatsApp : ${c.intitule}`}
              className="relative z-10 -my-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0b7a55] underline-offset-4 hover:underline"
            >
              <BellRing className="h-4 w-4" aria-hidden />
              Me prévenir sur WhatsApp
            </a>
          )}
        </div>
      </div>
      {datee && <Logo c={c} className="hidden h-12 w-12 sm:flex" />}
      <ChevronRight className="h-5 w-5 shrink-0 self-center text-[#b8541c] transition-transform group-hover:translate-x-0.5" aria-hidden />
    </li>
  )
}
