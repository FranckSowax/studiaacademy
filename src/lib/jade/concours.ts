// ============================================
// Jade — réponses tirées des pages concours (pur)
// ============================================
// Demande de Franck, 31 décembre 2026 : pour un concours, Jade consulte sa
// page (tenue à jour par la veille) et en tire la réponse. Les dates des
// demandes d'alerte sont écrites par le serveur ; dans une réponse du modèle,
// un chiffre n'est accepté que s'il figure mot pour mot dans la page.

import {
  aujourdhuiLibreville,
  categorieDe,
  dateLongue,
  inscriptionSeule,
  LIBELLES_STATUTS,
  prixParcours,
  PRIX_INSCRIPTION_SEULE,
  PRIX_PREPA_ENTRETIEN,
  selectionParEntretien,
  statutAffiche,
  type Concours,
} from '@/lib/concours/regles'
import { attendDate } from '@/lib/concours/alertes-regles'
import { formatNumber } from '@/lib/utils'
import { DATES_ALERT_REPEAT_TEXT, DATES_ALERT_TEXT } from './prompt'
import { jadeTextProblem, type ThreadLine } from './rules'
import type { RejectionReason } from '@/lib/copilot/reply-strategies'

/** Fiches jointes au plus à un appel du modèle. */
export const MAX_FICHES = 4

const plat = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .trim()

/** Encart de la page où l'on s'inscrit à l'alerte « date publiée » (AlerteDate.tsx). */
const pageAlerte = (page: string) => `${page}#alerte`

export const pageConcours = (c: Pick<Concours, 'slug'>, siteUrl: string) => `${siteUrl}/concours/${c.slug}`

/** Fiche nommée par le bouton « Me prévenir » : l'intitulé est repris tel quel après les deux-points. */
export function ficheDuBouton(text: string | null, fiches: readonly Concours[]): Concours | null {
  const t = text ?? ''
  const intitule = t.includes(':') ? plat(t.slice(t.indexOf(':') + 1)) : ''
  return intitule ? (fiches.find((c) => plat(c.intitule) === intitule) ?? null) : null
}

const mots = (t: string) => new Set(plat(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 3))

/**
 * Fiches dont parle le client, la plus probable d'abord. Un mot ne compte que
 * s'il distingue peu de fiches (« BEAC » oui, « concours » non).
 */
export function fichesCitees(messages: readonly string[], fiches: readonly Concours[]): Concours[] {
  const dits = mots(messages.join(' '))
  const index = fiches.map((c) => ({ c, mots: mots(`${c.intitule} ${c.organisme} ${c.slug}`) }))
  const frequence = (m: string) => index.filter((f) => f.mots.has(m)).length
  const rares = [...dits].map((m) => ({ m, n: frequence(m) })).filter(({ n }) => n > 0 && n <= 3)
  return index
    .map(({ c, mots: ms }) => ({ c, score: rares.reduce((s, { m, n }) => s + (ms.has(m) ? 1 / n : 0), 0) }))
    .filter((f) => f.score > 0)
    .sort((a, b) => b.score - a.score || a.c.priorite.localeCompare(b.c.priorite))
    .slice(0, MAX_FICHES)
    .map((f) => f.c)
}

/** Dates de la page, en phrases ; vide si aucune date à venir. */
function datesAVenir(c: Concours, jour: string): string[] {
  const lignes: Array<[string, string | null]> = [
    ['ouverture des inscriptions le', c.date_ouverture],
    ['clôture des inscriptions le', c.date_limite],
    ['épreuve le', c.date_epreuve],
  ]
  return lignes.flatMap(([l, d]) => (d && d >= jour ? [`${l} ${dateLongue(d)}`] : []))
}

/** Contenu public de la page, une information par ligne. */
export function ficheEnTexte(c: Concours, siteUrl: string, now: Date): string {
  const jour = aujourdhuiLibreville(now)
  const date = (d: string | null) => (d ? dateLongue(d) : 'pas encore publiée')
  const fcfa = (n: number) => `${formatNumber(n)} FCFA`
  const seule = inscriptionSeule(c)
  const prix = seule
    ? `aide à l'inscription : ${fcfa(PRIX_INSCRIPTION_SEULE)} (aucune préparation proposée)`
    : selectionParEntretien(categorieDe(c.famille))
      ? `préparation aux entretiens : ${fcfa(PRIX_PREPA_ENTRETIEN)} ; aide à la candidature seule : ${fcfa(PRIX_INSCRIPTION_SEULE)}`
      : c.prepa_prix_fcfa === null
        ? 'non affiché'
        : `Standard ${fcfa(c.prepa_prix_fcfa)}, Intensif ${fcfa(prixParcours(c.prepa_prix_fcfa, 'intensif') ?? 0)}, Commando ${fcfa(prixParcours(c.prepa_prix_fcfa, 'commando') ?? 0)} ; aide à l'inscription seule : ${fcfa(PRIX_INSCRIPTION_SEULE)}`
  const lignes: Array<[string, string | null]> = [
    ['Page', pageConcours(c, siteUrl)],
    ['Alerte WhatsApp', attendDate(c, jour) ? pageAlerte(pageConcours(c, siteUrl)) : null],
    ['Organisme', c.organisme],
    ['Présentation', c.resume],
    ['Statut', LIBELLES_STATUTS[statutAffiche(c, jour)]],
    ['Ouverture des inscriptions', date(c.date_ouverture)],
    ['Clôture des inscriptions', date(c.date_limite)],
    ['Épreuve', date(c.date_epreuve)],
    ['Note sur les dates', c.dates_note],
    ['Fiabilité des dates', c.fiabilite === 'secondaire' ? 'source non officielle, à confirmer' : null],
    ['Nationalités', c.nationalites],
    ['Conditions', c.conditions],
    ['Épreuves', c.epreuves],
    ['Mode d’inscription', c.inscription_mode],
    ['Frais de l’organisateur', c.frais],
    ['Pièces à réunir', c.pieces?.join(' ; ') || null],
    ['Pièges à éviter', c.pieges?.join(' ; ') || null],
    ['Préparation', seule ? null : c.prepa_titre],
    ['Prix Studia Academy', prix],
  ]
  return `## ${c.intitule}\n${lignes.flatMap(([l, v]) => (v ? [`${l} : ${v}`] : [])).join('\n')}`
}

/** Réponse à une demande d'alerte, écrite par le serveur depuis la fiche (null : fiche introuvable). */
export function reponseAlerte(c: Concours | null, repete: boolean, siteUrl: string, now: Date): string {
  if (!c) return repete ? DATES_ALERT_REPEAT_TEXT : DATES_ALERT_TEXT
  const jour = aujourdhuiLibreville(now)
  const page = pageConcours(c, siteUrl)
  const salut = repete ? '' : 'Bonjour. '
  const statut = statutAffiche(c, jour)
  const dates = statut === 'clos' ? [] : datesAVenir(c, jour)
  if (dates.length > 0) {
    const reserve = c.fiabilite === 'secondaire' ? ' Ces dates viennent d’une source non officielle et restent à confirmer.' : ''
    return `${salut}${c.intitule} : ${dates.join(', ')}.${reserve}\n\nLes conditions et les pièces à réunir sont ici : ${page}`
  }
  if (statut === 'permanent') return `${salut}${c.intitule} : c’est ouvert toute l’année, vous choisissez votre date. Les détails sont ici : ${page}`
  if (attendDate(c, jour)) {
    return repete
      ? `${c.intitule} : les dates ne sont pas encore publiées. Pour l’alerte WhatsApp, c’est ici : ${pageAlerte(page)}`
      : `Bonjour. ${c.intitule} : les dates ne sont pas encore publiées, nous les vérifions tous les jours.\n\nPour recevoir un message WhatsApp dès leur publication, créez un compte gratuit et indiquez votre numéro ici : ${pageAlerte(page)}\n\nNous les annoncerons aussi sur nos réseaux sociaux.`
  }
  const etat =
    statut === 'clos'
      ? 'les inscriptions sont closes et les dates de la prochaine session ne sont pas encore publiées.'
      : statut === 'ouvert'
        ? 'les inscriptions sont ouvertes, mais la date de clôture n’est pas encore publiée.'
        : 'les dates ne sont pas encore publiées.'
  const suite = repete ? '' : ' Nous les vérifions tous les jours et nous les annoncerons aussi sur nos réseaux sociaux.'
  return `${salut}${c.intitule} : ${etat}${suite}\n\nPassez régulièrement sur la page, elle est mise à jour : ${page}`
}

/** La réponse complète (« réseaux sociaux ») a-t-elle été donnée par Jade depuis `since` ? */
export function alerteDejaExpliquee(lines: readonly ThreadLine[], since: Date): boolean {
  return lines.some((l) => l.fromMe && l.sentBy === 'jade' && /réseaux sociaux/i.test(l.text ?? '') && new Date(l.sentAt).getTime() >= since.getTime())
}

const MOIS = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre'
const CHIFFRES = [
  new RegExp(`\\b\\d{1,2}(?:er)? (?:${MOIS})(?: \\d{4})?\\b`, 'g'),
  /\b\d[\d .]*(?:f ?cfa|francs?)\b/g,
  /(?:[<>≤≥] ?)?\b\d+ ?(?:jours?|semaines?|mois|heures?|h|min(?:utes?)?)\b/g,
  // « Bac+4/5 », « 15/02 »
  /\b\d{1,2} ?[/.-] ?\d{1,2}\b/g,
  /\b\d{4}\b/g,
]
// « diplôme » cité comme pièce ou niveau à avoir, jamais comme promesse.
const DIPLOME_PIECE = /\b(?:copies? (?:certifiees? )?(?:conformes? )?(?:de |des |du |de vos |de votre )|vos |votre )diplomes?\b/g
// « ne garantit pas », « rien n'est garanti » : une réserve, pas une promesse.
const RESERVE = /\b(?:ne (?:peux |peut |pouvons )?(?:pas |rien )?garanti\w*(?: pas| rien)?|rien n['’]est garanti|sans garantie)\b/g

/**
 * Comme jadeTextProblem, en acceptant l'adresse des pages fournies et les
 * chiffres qui y figurent mot pour mot. Le reste du filtre s'applique.
 */
export function problemeAvecFiches(text: string, fiches: readonly string[], urls: readonly string[]): RejectionReason | null {
  if (fiches.length === 0 || !text.trim() || text.length > 600) return jadeTextProblem(text)
  const faits = plat(fiches.join('\n'))
  // Le chiffre doit être entier dans la page : « 2 mois » n'est pas dans « 12 mois ».
  const connu = (m: string) => {
    for (let i = faits.indexOf(m); i >= 0; i = faits.indexOf(m, i + 1)) {
      if (!/[\d][ .]?$/.test(faits.slice(Math.max(0, i - 2), i)) && !/^\d/.test(faits.slice(i + m.length))) return true
    }
    return false
  }
  let reste = plat(text)
  for (const u of [...urls].sort((a, b) => b.length - a.length)) {
    const p = plat(u)
    reste = reste.split(p).map((s, i) => (i > 0 && /^[a-z0-9/_-]/.test(s) ? `https://${s}` : s)).join(' ')
  }
  for (const re of CHIFFRES) reste = reste.replace(re, (m) => (connu(m.trim()) ? ' ' : m))
  reste = reste.replace(RESERVE, (m) => (/pas|rien|sans/.test(m) ? ' ' : m))
  if (faits.includes('diplome')) reste = reste.replace(DIPLOME_PIECE, ' ')
  return reste.trim() ? jadeTextProblem(reste) : null
}
