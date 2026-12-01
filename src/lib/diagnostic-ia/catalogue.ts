import { z } from 'zod'
import { normaliser, type Fiche } from './fiche'
import { INTERETS, PISTES, type PisteId } from './referentiels'

const PISTES_MAX = 6
const EXEMPLES_MAX = 5
const EXEMPLE_LONGUEUR_MAX = 60
const INTERET_LONGUEUR_MAX = 80

const estPiste = (v: unknown): v is PisteId => (PISTES as readonly unknown[]).includes(v)
const IDS_INTERETS = new Set<string>(INTERETS.map((i) => i.id))

// WHY: un détail d'habillage (piste inconnue, libellé trop long, exemple en trop) est nettoyé
// plutôt que de faire rejeter tout le catalogue ; seule la structure des tâches est stricte.
const TacheSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
  label: z.string().trim().min(3).max(120),
  d: z.array(z.string().trim().min(1).max(40)).min(1).max(13),
  kw: z.array(z.string().trim().min(1).max(40)).max(10).transform((l) => l.map(normaliser)),
  pistes: z.array(z.unknown()).default([]).transform((l) => l.filter(estPiste).slice(0, PISTES_MAX)),
})

const CatalogueSchema = z.object({
  accroche: z.string().trim().min(10).max(220),
  exemples_fonction: z
    .array(z.unknown())
    .default([])
    .transform((l) =>
      l
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim().slice(0, EXEMPLE_LONGUEUR_MAX))
        .filter((v) => v.length >= 2)
        .slice(0, EXEMPLES_MAX),
    ),
  interets_libelles: z
    .record(z.string(), z.unknown())
    .default({})
    .transform((r) => {
      const libelles: Record<string, string> = {}
      for (const [cle, valeur] of Object.entries(r)) {
        const texte = typeof valeur === 'string' ? valeur.trim().slice(0, INTERET_LONGUEUR_MAX) : ''
        if (IDS_INTERETS.has(cle) && texte) libelles[cle] = texte
      }
      return libelles
    }),
  taches: z.array(TacheSchema).min(1).max(80),
})

export type Tache = z.output<typeof TacheSchema>
export type Catalogue = z.output<typeof CatalogueSchema>

export const TACHES_UNIVERSELLES_REQUISES = ['emails', 'reunions'] as const
export const TACHES_MIN = 6
export const TACHES_MAX = 12
export const LABEL_MAX = 70

/**
 * Lit un catalogue de forme inconnue (sortie du modèle, saisie de l'admin). Null si la structure
 * est invalide (pas de tâches, identifiant ou libellé de tâche fautif) ; les détails sont nettoyés.
 *
 * @example
 * const catalogue = lireCatalogue(JSON.parse(sortie))
 * if (!catalogue) signalerUneSortieIncomplete()
 */
export function lireCatalogue(brut: unknown): Catalogue | null {
  const lu = CatalogueSchema.safeParse(brut)
  return lu.success ? lu.data : null
}

/** Tâches proposées à un département : les siennes et les universelles. */
export function tachesVisibles(catalogue: Catalogue, departementId: string): Tache[] {
  return catalogue.taches.filter((t) => t.d.includes('*') || t.d.includes(departementId))
}

// WHY: une tâche décrit une activité, jamais une solution ; l'effet de surprise est gardé pour l'atelier.
const MOTS_INTERDITS: { motif: RegExp; mot: string }[] = [
  { motif: /\bcopilot\b/, mot: 'Copilot' },
  { motif: /\bchat ?gpt\b/, mot: 'ChatGPT' },
  { motif: /\bgemini\b/, mot: 'Gemini' },
  { motif: /\bia\b/, mot: 'IA' },
  { motif: /\bintelligence artificielle\b/, mot: 'intelligence artificielle' },
  { motif: /\bautomatis\w*/, mot: 'automatiser' },
  { motif: /\bautomatique\w*/, mot: 'automatique' },
  { motif: /\bpower automate\b/, mot: 'Power Automate' },
  { motif: /\bexcel\b/, mot: 'Excel' },
  { motif: /\bmacros?\b/, mot: 'macro' },
  { motif: /\bformules?\b/, mot: 'formule' },
  { motif: /\ben un clic\b/, mot: 'en un clic' },
  // Toute la famille de « générer » (« générées », « générant »…) ; « général », « générale(s) »
  // et « généraux » restent permis (texte normalisé : « general… », « generaux »).
  // « générateur », « générique » et « généreux » décrivent des choses, pas une solution : permis aussi.
  { motif: /\bgener(?!al|aux\b|ateur|atrice|ique|eu)\w*/, mot: 'générer' },
]

/**
 * Contrôles automatiques avant validation. Renvoie la liste des défauts, vide si tout va bien.
 *
 * @example
 * const defauts = controlerCatalogue(catalogue, fiche.departements)
 * if (defauts.length === 0) valider()
 */
export function controlerCatalogue(catalogue: Catalogue, departements: Fiche['departements']): string[] {
  const defauts: string[] = []
  const connus = new Set(departements.map((d) => d.id))

  for (const requis of TACHES_UNIVERSELLES_REQUISES) {
    if (!catalogue.taches.some((t) => t.id === requis && t.d.includes('*'))) {
      defauts.push(`La tâche universelle « ${requis} » est absente.`)
    }
  }

  const vus = new Set<string>()
  for (const t of catalogue.taches) {
    if (vus.has(t.id)) defauts.push(`L’identifiant « ${t.id} » est utilisé deux fois.`)
    vus.add(t.id)
    if (t.label.length > LABEL_MAX) defauts.push(`« ${t.label} » dépasse ${LABEL_MAX} caractères.`)
    if (t.kw.length < 3) defauts.push(`« ${t.label} » doit avoir au moins 3 mots-clés.`)
    const texte = normaliser(t.label)
    const interdit = MOTS_INTERDITS.find((m) => m.motif.test(texte))
    if (interdit) defauts.push(`« ${t.label} » nomme une solution (${interdit.mot}) : décrivez l’activité.`)
    for (const d of t.d) {
      if (d !== '*' && !connus.has(d)) defauts.push(`« ${t.label} » cite un département inconnu : ${d}.`)
    }
  }

  for (const d of departements) {
    const n = tachesVisibles(catalogue, d.id).length
    if (n < TACHES_MIN || n > TACHES_MAX) {
      defauts.push(`« ${d.label} » a ${n} tâches visibles : il en faut entre ${TACHES_MIN} et ${TACHES_MAX}.`)
    }
  }
  return defauts
}
