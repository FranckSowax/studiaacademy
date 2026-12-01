import { z } from 'zod'
import { heuresParAn, potentiel, SEUIL_INCOHERENCE_HEURES } from './baremes'
import type { Catalogue } from './catalogue'
import { DEPARTEMENT_AUTRE, normaliser, type Fiche } from './fiche'
import {
  DESTINATAIRES, DIFFICULTES, DUREES, FAMILLES, FORMATS, FORMES, FREINS, FREQUENCES, INTERETS, SOUHAITS, SOURCES, ids,
} from './referentiels'

export { DEPARTEMENT_AUTRE }
export const TACHE_LIBRE = 'custom'
export const TACHES_MAX_PAR_REPONSE = 3

const TacheSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().max(120).optional().default(''),
  freq: z.enum(ids(FREQUENCES)),
  dur: z.enum(ids(DUREES)),
  source: z.array(z.enum(ids(SOURCES))).max(SOURCES.length).default([]),
  pain: z.array(z.enum(ids(DIFFICULTES))).max(DIFFICULTES.length).default([]),
  format: z.enum(ids(FORMES)).nullable().optional().default(null),
  audience: z.array(z.enum(ids(DESTINATAIRES))).max(DESTINATAIRES.length).default([]),
  wish: z.array(z.enum(ids(SOUHAITS))).max(2).default([]),
  ideal: z.string().trim().max(300).optional().default(''),
})

const ReponseSchema = z.object({
  v: z.literal(1),
  cid: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  dept: z.string().trim().min(1).max(40),
  deptLibre: z.string().trim().max(60).optional().default(''),
  famille: z.enum(ids(FAMILLES)).nullable().optional().default(null),
  fonction: z.string().trim().min(2).max(80),
  level: z.number().int().min(0).max(3),
  tasks: z.array(TacheSchema).min(1).max(TACHES_MAX_PAR_REPONSE),
  interests: z.array(z.enum(ids(INTERETS))).max(INTERETS.length).default([]),
  formatPref: z.array(z.enum(FORMATS)).max(FORMATS.length).default([]),
  brakes: z.array(z.enum(FREINS)).max(FREINS.length).default([]),
  question: z.string().trim().max(500).optional().default(''),
})

type TacheLue = z.output<typeof TacheSchema>
export type TacheValidee = TacheLue & { custom: boolean; hours: number; potential: number }
export type ContenuReponse = Omit<z.output<typeof ReponseSchema>, 'tasks'> & { tasks: TacheValidee[]; totalHours: number }

/** Une réponse prête à enregistrer : les colonnes de `company_diagnostic_responses`. */
export interface ReponseValidee {
  cid: string
  fonction_norm: string
  departement_id: string
  departement_libre: string | null
  contenu: ContenuReponse
  total_heures: number
  incoherente: boolean
}

const MOT_CLE_MIN = 3
/** Lettres d'accord tolérées après un mot-clé : « intervention » vaut pour « interventions ». */
const ACCORD_MAX = 2

/**
 * Le mot-clé figure-t-il dans le texte normalisé, en début de mot ?
 * WHY: une comparaison par sous-chaîne rattachait « plantes » au mot-clé « plan ». Le mot-clé doit
 * ouvrir un mot et n'être suivi que d'une terminaison d'accord (pluriel, féminin, infinitif).
 * Pour un mot-clé de plusieurs mots, c'est l'expression entière qui est cherchée.
 */
function contientMotCle(texte: string, motCle: string): boolean {
  const litteral = motCle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^a-z0-9])${litteral}[a-z0-9]{0,${ACCORD_MAX}}(?![a-z0-9])`).test(texte)
}

/**
 * Tâche du catalogue la plus proche d'un libellé libre, par mots-clés ; « custom » sinon.
 *
 * @example
 * rattacherTacheLibre('Dépannages et interventions', catalogue) // 'maint_interventions'
 */
export function rattacherTacheLibre(label: string, catalogue: Catalogue): string {
  const texte = normaliser(label)
  let meilleur = { id: TACHE_LIBRE, score: 0 }
  for (const t of catalogue.taches) {
    const score = t.kw.filter((k) => k.length >= MOT_CLE_MIN && contientMotCle(texte, k)).length
    if (score > meilleur.score) meilleur = { id: t.id, score }
  }
  return meilleur.id
}

type Lecture = { ok: true; reponse: ReponseValidee } | { ok: false; error: string }
const INVALIDE: Lecture = { ok: false, error: 'Réponse invalide.' }

/**
 * Valide une réponse reçue du navigateur et recalcule tout ce qui se calcule.
 * WHY: heures, potentiel et total envoyés par le navigateur ne sont jamais crus ; les champs
 * inconnus sont écartés par le schéma, ce qui garantit qu'aucun nom ni e-mail n'est stocké.
 *
 * @example
 * const lu = lireReponse(await request.json(), catalogue, fiche.departements)
 * if (lu.ok) await enregistrerReponse(admin, diagnosticId, lu.reponse)
 */
export function lireReponse(brut: unknown, catalogue: Catalogue, departements: Fiche['departements']): Lecture {
  const lu = ReponseSchema.safeParse(brut)
  if (!lu.success) return INVALIDE
  const r = lu.data

  const autre = r.dept === DEPARTEMENT_AUTRE
  if (!autre && !departements.some((d) => d.id === r.dept)) return INVALIDE
  const libre = autre ? normaliser(r.deptLibre) : ''
  if (autre && libre.length < 2) return INVALIDE

  const parId = new Map(catalogue.taches.map((t) => [t.id, t]))
  const vues = new Set<string>()
  // WHY: un identifiant du catalogue ne figure qu'une fois par réponse. Une tâche libre que ses
  // mots-clés rattachent à une tâche cochée (où qu'elle soit dans la liste) ou déjà prise par une
  // autre tâche libre reste « custom » : sinon la même tâche compterait deux fois pour une personne.
  const prises = new Set(r.tasks.filter((t) => parId.has(t.id)).map((t) => t.id))
  const tasks: TacheValidee[] = []
  for (const t of r.tasks) {
    const connue = parId.get(t.id)
    let id = t.id
    if (connue) {
      if (vues.has(connue.id)) return INVALIDE
      vues.add(connue.id)
    } else {
      if (t.label.length < 3) return INVALIDE
      const rattachee = rattacherTacheLibre(t.label, catalogue)
      id = prises.has(rattachee) ? TACHE_LIBRE : rattachee
      if (id !== TACHE_LIBRE) prises.add(id)
    }
    tasks.push({
      ...t,
      id,
      label: connue ? connue.label : t.label,
      custom: !connue,
      hours: heuresParAn(t.freq, t.dur),
      potential: potentiel(t) ?? 0,
    })
  }

  const total = tasks.reduce((s, t) => s + t.hours, 0)
  return {
    ok: true,
    reponse: {
      cid: r.cid,
      fonction_norm: normaliser(r.fonction),
      departement_id: r.dept,
      departement_libre: autre ? libre : null,
      contenu: { ...r, deptLibre: autre ? r.deptLibre : '', famille: autre ? r.famille : null, tasks, totalHours: total },
      total_heures: total,
      incoherente: total > SEUIL_INCOHERENCE_HEURES,
    },
  }
}
