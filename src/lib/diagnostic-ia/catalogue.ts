import { z } from 'zod'
import { normaliser, type Fiche } from './fiche'
import { INTERETS, PISTES } from './referentiels'

const TacheSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9_]{2,40}$/),
  label: z.string().trim().min(3).max(120),
  d: z.array(z.string().trim().min(1).max(40)).min(1).max(13),
  kw: z.array(z.string().trim().min(1).max(40)).max(10).transform((l) => l.map(normaliser)),
  pistes: z.array(z.enum(PISTES)).max(6).default([]),
})

const CatalogueSchema = z.object({
  accroche: z.string().trim().min(10).max(220),
  exemples_fonction: z.array(z.string().trim().min(2).max(60)).max(5).default([]),
  interets_libelles: z.record(z.string(), z.string().trim().max(80)).default({}),
  taches: z.array(TacheSchema).min(1).max(80),
})

export type Tache = z.output<typeof TacheSchema>
export type Catalogue = z.output<typeof CatalogueSchema>

export const TACHES_UNIVERSELLES_REQUISES = ['emails', 'reunions'] as const
export const TACHES_MIN = 6
export const TACHES_MAX = 12
export const LABEL_MAX = 70

/** Lit un catalogue de forme inconnue (sortie du modèle, saisie de l'admin). Null si la forme est invalide. */
export function lireCatalogue(brut: unknown): Catalogue | null {
  const lu = CatalogueSchema.safeParse(brut)
  if (!lu.success) return null
  const idsInterets = new Set<string>(INTERETS.map((i) => i.id))
  return {
    ...lu.data,
    interets_libelles: Object.fromEntries(Object.entries(lu.data.interets_libelles).filter(([k, v]) => idsInterets.has(k) && v)),
  }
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
  // « général » et « générale » restent permis : seul le verbe et ses formes sont visés.
  { motif: /\bgener(er|e|es|ez|ons|ent|ation|ations)\b/, mot: 'générer' },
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
