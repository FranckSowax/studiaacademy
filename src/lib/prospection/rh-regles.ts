import { z } from 'zod'
import { SLUGS_SECTEURS_DIAGNOSTIC } from '@/lib/diagnostic-ia/secteurs'
import { cleLinkedin, nomComparable } from './regles'

/**
 * Règles de la prospection RH : forme du fichier importé, rapprochement avec les entreprises et les
 * contacts déjà connus, et plan d'import. Pur : la simulation et l'import réel suivent le même plan.
 */

const texte = (max: number) => z.string().trim().min(1).max(max)
const facultatif = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null)
const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const url = z.string().trim().url().max(400).refine((v) => /^https?:\/\//i.test(v), 'URL http(s) attendue')
const email = z.string().trim().toLowerCase().email().max(160)
const TROUVE = ['verifie', 'non_verifie']

/** Une adresse va toujours avec son statut et son origine ; sans adresse, on dit où en est la recherche. */
const coherent = (c: { email?: string | null; email_statut?: string; email_origine?: string | null; email_source_url?: string | null }) =>
  c.email
    ? TROUVE.includes(c.email_statut ?? '') && Boolean(c.email_origine) && (c.email_origine !== 'publie' || Boolean(c.email_source_url))
    : !TROUVE.includes(c.email_statut ?? '') && !c.email_origine
const INCOHERENT = 'Une adresse demande email_statut (verifie, non_verifie) et email_origine ; « publie » demande aussi email_source_url. Sans adresse : a_chercher ou introuvable.'

const ContactRhSchema = z
  .object({
    nom: texte(120),
    fonction: texte(120),
    email: email.nullable(),
    email_statut: z.enum(['verifie', 'non_verifie', 'introuvable', 'a_chercher']),
    email_origine: z.enum(['publie', 'service']).nullable(),
    email_source_url: url.nullish().transform((v) => v ?? null),
    linkedin_url: url.refine((v) => cleLinkedin(v) !== null, 'Profil LinkedIn attendu'),
    en_poste_depuis: facultatif(40),
    // « confirme » et « parti » se décident dans l'admin, pas à l'import.
    poste_statut: z.enum(['affiche_actuel', 'a_confirmer']),
  })
  .refine(coherent, { message: INCOHERENT })

const ProspectRhSchema = z.object({
  priorite: z.enum(['A', 'B', 'C']),
  entreprise: texte(120),
  secteur_diagnostic: z.string().refine((v) => SLUGS_SECTEURS_DIAGNOSTIC.includes(v), 'Secteur inconnu'),
  contact: ContactRhSchema,
  ville: facultatif(80),
  note: facultatif(500),
  /** Réponse de Franck à un rapprochement douteux : rattacher à cette entreprise, ou en créer une nouvelle. */
  decision: z.union([z.literal('nouvelle'), z.object({ entreprise_id: z.string().uuid() })]).optional(),
})
export type ProspectRh = z.output<typeof ProspectRhSchema>

export const ImportRhSchema = z.object({
  releve_le: dateIso.optional(),
  prospects: z.array(ProspectRhSchema).min(1).max(50),
})

/** Ce que l'agent peut mettre à jour sur un contact RH. Strict : tout autre champ est refusé. */
export const MajContactRhSchema = z
  .strictObject({
    email: email.optional(),
    email_statut: z.enum(['verifie', 'non_verifie', 'introuvable', 'a_chercher']).optional(),
    email_origine: z.enum(['publie', 'service']).optional(),
    email_source_url: url.optional(),
    poste_statut: z.enum(['affiche_actuel', 'a_confirmer']).optional(),
    en_poste_depuis: texte(40).optional(),
  })
  .refine((m) => (m.email || m.email_statut || m.email_origine || m.email_source_url ? coherent(m) : true), { message: INCOHERENT })
  .refine((m) => Object.keys(m).length > 0, { message: 'Rien à mettre à jour.' })

// ---------- Rapprochement ----------

const SANS_POIDS = new Set(
  'sa sas sarl sasu su gie ltd inc groupe group gabon gabonais gabonaise libreville de du des d la le les l et and for the en au'.split(' '),
)
/** Premiers mots trop courants pour rapprocher deux entreprises à eux seuls. */
const COMMUNS = new Set(
  'banque societe ministere direction agence caisse centre office union compagnie hotel port cabinet clinique institut universite ecole assurances assurance conseil haute haut cour fondation africa afrique international'.split(' '),
)

const tousMots = (nom: string) =>
  nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
const motsUtiles = (nom: string) => tousMots(nom).filter((m) => !SANS_POIDS.has(m))
const PARTICULES = new Set('de du des d la le les l et'.split(' '))
const initiales = (nom: string) => tousMots(nom).filter((m) => !PARTICULES.has(m)).map((m) => m[0]).join('')

/**
 * Deux noms différents qui désignent peut-être la même entreprise : l'un contient les mots de l'autre,
 * ils partagent leur premier mot distinctif, ou l'un est le sigle de l'autre. Volontairement large : le
 * doute remonte à Franck, il ne crée jamais de doublon.
 *
 * @example
 * nomsProches('Exemple', 'Exemple Gabon') // true
 */
export function nomsProches(a: string, b: string): boolean {
  const [x, y] = [motsUtiles(a), motsUtiles(b)]
  if (!x.length || !y.length) return false
  const inclus = (p: string[], q: string[]) => p.every((m) => q.includes(m))
  if (inclus(x, y) || inclus(y, x) || x.join('') === y.join('')) return true
  if (x[0] === y[0] && x[0].length >= 3 && !COMMUNS.has(x[0])) return true
  const sigle = (court: string[], long: string) => court.some((m) => m.length >= 3 && m === initiales(long))
  return sigle(x, b) || sigle(y, a)
}

/** Références citées dans nos messages : jamais prospectées. */
const jamaisProspectee = (nom: string) => /sobraga|caistab|caisse de stabilisation/.test(tousMots(nom).join(' '))

export interface EntrepriseConnue {
  id: string
  nom_entreprise: string
  origine: string | null
}
export interface ContactConnu {
  company_id: string
  nom: string
  email: string | null
  linkedin_url: string | null
  desinscrit: boolean
}

export interface LignePlan {
  entreprise: string
  contact: string
  raison?: string
  entreprise_id?: string
  /** Entreprises qui ressemblent, à départager. */
  proches?: { id: string | null; nom: string }[]
}
export interface PlanImport<T = LignePlan> {
  crees: T[]
  completes: T[]
  inchanges: T[]
  a_verifier: T[]
}
type LigneInterne = LignePlan & { prospect: ProspectRh }

const nomPersonne = (n: string) => tousMots(n).sort().join(' ')

/**
 * Range chaque prospect : entreprise à créer, à compléter d'un contact, déjà connue, ou à vérifier.
 *
 * @example
 * const plan = planifierImport(prospects, entreprises, contacts)
 */
export function planifierImport(prospects: ProspectRh[], entreprises: EntrepriseConnue[], contacts: ContactConnu[]): PlanImport<LigneInterne> {
  const plan: PlanImport<LigneInterne> = { crees: [], completes: [], inchanges: [], a_verifier: [] }
  // Ce que ce lot va créer compte comme déjà connu pour la suite du lot (id null : pas encore en base).
  const connues: { id: string | null; nom: string; origine: string | null }[] = entreprises.map((e) => ({ id: e.id, nom: e.nom_entreprise, origine: e.origine }))
  const personnes: (Omit<ContactConnu, 'company_id'> & { entreprise: (typeof connues)[number] | undefined })[] = contacts.map((c) => ({
    ...c,
    entreprise: connues.find((e) => e.id === c.company_id),
  }))

  for (const p of prospects) {
    const base = { prospect: p, entreprise: p.entreprise, contact: p.contact.nom }
    const verifier = (raison: string, proches?: LignePlan['proches']) => plan.a_verifier.push({ ...base, raison, ...(proches?.length ? { proches } : {}) })
    const exacte = connues.find((e) => nomComparable(e.nom) === nomComparable(p.entreprise))
    const proches = connues.filter((e) => e !== exacte && nomsProches(e.nom, p.entreprise))
    const choisie = typeof p.decision === 'object' ? connues.find((e) => e.id === (p.decision as { entreprise_id: string }).entreprise_id) : undefined

    if (jamaisProspectee(p.entreprise) || (choisie && jamaisProspectee(choisie.nom))) {
      verifier('Référence de Studia Academy : ne se prospecte pas.')
      continue
    }
    const memes = personnes.filter(
      (x) => cleLinkedin(x.linkedin_url) === cleLinkedin(p.contact.linkedin_url) || (p.contact.email !== null && x.email?.trim().toLowerCase() === p.contact.email),
    )
    const desinscrit = memes.find((x) => x.desinscrit)
    if (desinscrit) {
      plan.inchanges.push({ ...base, raison: 'Contact désinscrit : jamais recréé.', ...(desinscrit.entreprise?.id ? { entreprise_id: desinscrit.entreprise.id } : {}) })
      continue
    }
    if (memes.length) {
      const chez = memes[0].entreprise
      if (chez && (chez === exacte || chez === choisie || proches.includes(chez))) {
        plan.inchanges.push({ ...base, raison: 'Contact déjà connu.', ...(chez.id ? { entreprise_id: chez.id } : {}) })
      } else {
        verifier('Personne déjà connue dans une autre entreprise.', chez ? [{ id: chez.id, nom: chez.nom }] : undefined)
      }
      continue
    }
    if (typeof p.decision === 'object' && !choisie) {
      verifier('L’entreprise désignée par la décision est introuvable.')
      continue
    }
    const cible = choisie ?? exacte
    const memeNomChez = (e: (typeof connues)[number]) => personnes.some((x) => x.entreprise === e && nomPersonne(x.nom) === nomPersonne(p.contact.nom))
    if (!cible && proches.length && p.decision !== 'nouvelle') {
      verifier(
        `Nom proche d’une entreprise déjà connue${proches.some(memeNomChez) ? ', où cette personne figure déjà' : ''}.`,
        proches.map((e) => ({ id: e.id, nom: e.nom })),
      )
      continue
    }
    if (cible && cible.origine !== 'prospection') {
      verifier('Entreprise déjà cliente ou inscrite sur le site.', [{ id: cible.id, nom: cible.nom }])
      continue
    }
    if (cible && memeNomChez(cible)) {
      // Rattachement décidé par Franck : la personne y est déjà, on ne la double pas.
      if (choisie) plan.inchanges.push({ ...base, raison: 'Une personne du même nom existe déjà dans cette entreprise.', ...(cible.id ? { entreprise_id: cible.id } : {}) })
      else verifier('Une personne du même nom existe déjà dans cette entreprise.', [{ id: cible.id, nom: cible.nom }])
      continue
    }
    const entreprise = cible ?? { id: null, nom: p.entreprise, origine: 'prospection' }
    if (!cible) connues.push(entreprise)
    personnes.push({ nom: p.contact.nom, email: p.contact.email, linkedin_url: p.contact.linkedin_url, desinscrit: false, entreprise })
    if (cible) plan.completes.push({ ...base, ...(cible.id ? { entreprise_id: cible.id } : {}) })
    else plan.crees.push(base)
  }
  return plan
}
