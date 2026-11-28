import { coverSure } from './propositions'
import { getPrestation } from './tarifs'

/**
 * Sondage des équipes sur une formation proposée (pur, partagé serveur /
 * interface) : contenu de la page de présentation et décompte des votes.
 *
 * La présentation ne contient jamais de prix : elle dit ce que l'on
 * apprend, pour qui, et sous quelle forme.
 */

export type DecisionClient = 'retenue' | 'ecartee'
export const estDecisionClient = (v: unknown): v is DecisionClient => v === 'retenue' || v === 'ecartee'

export interface ContenuSondage {
  version: 1
  entreprise: string
  titre: string
  cover: string | null
  /** Une ou deux phrases de présentation. */
  accroche: string | null
  /** « Ce que vous allez apprendre ». */
  objectifs: string[]
  format: string | null
  duree: string | null
  niveau: string | null
  public: string | null
}

export interface ResultatsSondage {
  interesses: number
  pas_interesses: number
}

const texte = (v: unknown, max: number): string | null => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
  return t === '' ? null : t
}
const textes = (v: unknown, max: number) =>
  (Array.isArray(v) ? v : []).map((x) => texte(x, 240)).filter((x): x is string => !!x).slice(0, max)

/**
 * Assemble la présentation d'une formation à partir de la proposition
 * et, pour une formation du catalogue, de sa fiche. Les objectifs
 * rédigés pour l'entreprise passent avant ceux de la fiche.
 *
 * @example
 * construireContenuSondage({ entreprise: 'Sobraga', proposition, formation })
 */
export function construireContenuSondage(source: {
  entreprise: string
  proposition: { titre: string; justification?: string | null; details?: { objectifs?: unknown; format?: unknown; public?: unknown } | null }
  /** Fiche de la formation du catalogue, si la proposition en vient. */
  formation?: {
    titre?: unknown; sous_titre?: unknown; description?: unknown; objectifs?: unknown; duree_estimee?: unknown; niveau?: unknown; cover_image?: unknown
  } | null
}): ContenuSondage {
  const f = source.formation ?? null
  const d = source.proposition.details ?? null
  const prestation = typeof d?.format === 'string' ? getPrestation(d.format) : undefined
  const objectifs = textes(d?.objectifs, 6)
  return {
    version: 1,
    entreprise: source.entreprise,
    titre: (texte(f?.titre, 200) ?? source.proposition.titre).replace(/^Sur mesure : /, ''),
    cover: coverSure(f?.cover_image),
    accroche: texte(f?.sous_titre, 300) ?? texte(f?.description, 300),
    objectifs: objectifs.length > 0 ? objectifs : textes(f?.objectifs, 6),
    format: prestation ? prestation.libelle : null,
    duree: prestation?.duree ?? texte(f?.duree_estimee, 60),
    niveau: texte(f?.niveau, 60),
    public: texte(d?.public, 200),
  }
}

/** Relit une présentation conservée ; null si elle n'a pas la forme attendue. */
export function lireContenuSondage(v: unknown): ContenuSondage | null {
  if (!v || typeof v !== 'object') return null
  const c = v as Partial<ContenuSondage>
  if (c.version !== 1 || typeof c.titre !== 'string' || c.titre.trim() === '') return null
  return {
    version: 1,
    entreprise: typeof c.entreprise === 'string' ? c.entreprise : '',
    titre: c.titre,
    cover: coverSure(c.cover),
    accroche: texte(c.accroche, 300),
    objectifs: textes(c.objectifs, 6),
    format: texte(c.format, 120),
    duree: texte(c.duree, 60),
    niveau: texte(c.niveau, 60),
    public: texte(c.public, 200),
  }
}

/** Décompte des votes d'un sondage. */
export function compterVotes(votes: { interesse: boolean }[]): ResultatsSondage {
  const interesses = votes.filter((v) => v.interesse === true).length
  return { interesses, pas_interesses: votes.length - interesses }
}

/** « 12 intéressés, 3 pas intéressés » ; « Aucune réponse pour l'instant » si vide. */
export function phraseResultats(r: ResultatsSondage): string {
  const total = r.interesses + r.pas_interesses
  if (total === 0) return 'Aucune réponse pour l’instant'
  return `${r.interesses} intéressé${r.interesses > 1 ? 's' : ''}, ${r.pas_interesses} pas intéressé${r.pas_interesses > 1 ? 's' : ''}`
}
