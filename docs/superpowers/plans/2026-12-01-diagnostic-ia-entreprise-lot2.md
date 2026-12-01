# Diagnostic IA entreprise — lot 2 : publication, questionnaire, collecte

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un admin publie un questionnaire relu ; le gérant reçoit un lien court à partager ; chaque employé répond sans compte sur `/d/<code>`, voit son bilan, et sa réponse est collectée et recalculée par le serveur.

**Architecture:** Trois modules purs testés (`code.ts`, `reponse.ts`, `questionnaire.ts`) portent toute la logique ; une route `POST /api/d/[code]/reponses` valide, recalcule et enregistre ; deux actions admin (`publierDiagnostic`, `cloreDiagnostic`) changent l'état ; l'interface du questionnaire est un composant client qui s'appuie sur `questionnaire.ts` et sauvegarde dans le navigateur.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (service_role), Zod 4, Vitest, Tailwind, `qrcode.react` (déjà installé).

Spécification : `docs/superpowers/specs/2026-12-01-diagnostic-ia-entreprise-design.md` (§ 3.1, 3.3, 3.4, 4, 6.1, 6.2).
Branche : `feature/diagnostic-ia-lot2`, partie de `feature/diagnostic-ia-entreprise` (lot 1, PR 78).

## Ce que le lot 1 fournit déjà (à lire avant de commencer)

| Fichier | Ce qu'on en utilise |
|---|---|
| `src/lib/diagnostic-ia/referentiels.ts` | `FREQUENCES`, `DUREES`, `SOURCES`, `DIFFICULTES`, `FORMES`, `DESTINATAIRES`, `SOUHAITS`, `INTERETS`, `FORMATS`, `FREINS`, `NIVEAUX_IA`, `FAMILLES`, `ids()` |
| `src/lib/diagnostic-ia/baremes.ts` | `heuresParAn`, `joursDeTravail`, `potentiel`, `libellePotentiel`, `badge`, `SEUIL_INCOHERENCE_HEURES` |
| `src/lib/diagnostic-ia/fiche.ts` | `normaliser`, type `Fiche` |
| `src/lib/diagnostic-ia/catalogue.ts` | `lireCatalogue`, `controlerCatalogue`, `tachesVisibles`, types `Catalogue`, `Tache` |
| `src/lib/diagnostic-ia/lecture.ts` | `Diagnostic`, `COLONNES_DIAGNOSTIC`, `lireDiagnostic`, `lireDerniereDemande`, `LIBELLES_STATUT` |
| `src/lib/diagnostic-ia/admin-actions.ts` | helpers privés `lire`, `majSi`, `revalider` ; patron des actions |
| Migration `20261218120000_company_diagnostics.sql` | colonnes `code`, `publie_le`, `clos_le` et table `company_diagnostic_responses` **déjà créées** : ce lot n'ajoute aucune migration |

## Règles du dépôt

- Pas d'`origin` : `git push https://github.com/FranckSowax/studiaacademy.git <branche>`.
- Ne jamais fusionner dans `main` sans accord explicite. Aucune migration nouvelle dans ce lot.
- Commits en anglais (Conventional Commits) terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Ne jamais committer `.claude/launch.json` ni `motion/`.
- Chaque action admin commence par `await requireAdmin()`.
- Textes d'interface en français avec accents, sans emoji, sans nom d'outil d'IA côté employé.
- Tests : `npx vitest run <fichier>` ; types : `npx tsc --noEmit` ; lint : `npx eslint <fichiers>`.

## Carte des fichiers

**Créés**

| Fichier | Rôle |
|---|---|
| `src/lib/diagnostic-ia/code.ts` (+ test) | code public court |
| `src/lib/diagnostic-ia/reponse.ts` (+ test) | validation et recalcul d'une réponse |
| `src/lib/diagnostic-ia/collecte.ts` (+ test) | enregistrement d'une réponse, avancement |
| `src/lib/diagnostic-ia/messages.ts` (+ test) | lien, messages au gérant et aux équipes |
| `src/lib/diagnostic-ia/questionnaire.ts` (+ test) | état du questionnaire côté navigateur, bilan |
| `src/app/api/d/[code]/reponses/route.ts` (+ test) | réception des réponses |
| `src/app/d/[code]/page.tsx` | page publique du questionnaire |
| `src/components/diagnostic-ia/questionnaire/*.tsx` | les six écrans |
| `src/components/diagnostic-ia/PartageQuestionnaire.tsx` | lien, QR code, message, avancement (gérant) |

**Modifiés**

`src/lib/diagnostic-ia/admin-actions.ts` (+ test), `src/lib/diagnostic-ia/lecture.ts`,
`src/lib/security/rate-limit.ts`, `src/components/admin/DiagnosticRelecture.tsx`,
`src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx`,
`src/components/diagnostic-ia/SuiviDemande.tsx`, `src/app/entreprise/diagnostic/page.tsx`.

---

### Task 1 : Code public

**Files:**
- Create: `src/lib/diagnostic-ia/code.ts`
- Test: `src/lib/diagnostic-ia/code.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import { estCode, genererCode } from './code'

describe('code public', () => {
  it('fait 8 caractères sans lettre ambiguë', () => {
    for (let i = 0; i < 200; i++) {
      const code = genererCode()
      expect(code).toMatch(/^[a-hjkmnp-z2-9]{8}$/)
      expect(estCode(code)).toBe(true)
    }
  })
  it('ne se répète pas', () => {
    expect(new Set(Array.from({ length: 500 }, genererCode)).size).toBe(500)
  })
  it('refuse toute autre forme', () => {
    for (const v of ['', 'abc', 'ABCDEFGH', 'abcdefg!', 'a'.repeat(13), null, 12345678]) expect(estCode(v)).toBe(false)
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/code.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
import { randomInt } from 'node:crypto'

// Sans i, l, o, 0, 1 : le code se dicte et se recopie sans erreur.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const LONGUEUR = 8

/**
 * Code public d'un questionnaire (lien `/d/<code>`). Il ne donne accès qu'au questionnaire.
 *
 * @example
 * genererCode() // 'k7m2xq9d'
 */
export function genererCode(): string {
  let code = ''
  for (let i = 0; i < LONGUEUR; i++) code += ALPHABET[randomInt(ALPHABET.length)]
  return code
}

/** Forme acceptée par la colonne `code` (contrainte `^[a-z0-9]{6,12}$`). */
export const estCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{6,12}$/.test(v)
```

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/code.test.ts` → PASS (3 tests).

```bash
git add src/lib/diagnostic-ia/code.ts src/lib/diagnostic-ia/code.test.ts
git commit -m "feat(api): add the short public code of a diagnostic questionnaire

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 2 : Validation et recalcul d'une réponse

**Files:**
- Create: `src/lib/diagnostic-ia/reponse.ts`
- Test: `src/lib/diagnostic-ia/reponse.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import { packGenerique } from './pack-generique'
import { lireReponse, rattacherTacheLibre } from './reponse'

const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 }]
const CATALOGUE = packGenerique(DEPTS)
const TACHE = {
  id: 'maint_interventions', label: '', freq: 'jour', dur: 'd22',
  source: ['oral', 'terrain'], pain: ['rediger', 'ressaisir'], format: 'toujours',
  audience: ['hierarchie'], wish: ['premier_jet'], ideal: 'Dicter et avoir le rapport prêt',
}
const BRUT = {
  v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: ' Technicien de  Maintenance ', level: 2,
  tasks: [TACHE], interests: ['organisation'], formatPref: ['Séances courtes de 2 h'], brakes: ['Manque de temps'],
  question: 'Les données restent-elles chez nous ?',
}

describe('rattacherTacheLibre', () => {
  it('trouve la tâche la plus proche par mots-clés', () => {
    expect(rattacherTacheLibre('Les dépannages et interventions curatives', CATALOGUE)).toBe('maint_interventions')
  })
  it('renvoie « custom » quand rien ne correspond', () => {
    expect(rattacherTacheLibre('Arroser les plantes du hall', CATALOGUE)).toBe('custom')
  })
})

describe('lireReponse', () => {
  it('recalcule heures, potentiel et total, sans croire le navigateur', () => {
    const lu = lireReponse({ ...BRUT, tasks: [{ ...TACHE, hours: 9999, potential: 1 }], totalHours: 9999 }, CATALOGUE, DEPTS)
    expect(lu.ok).toBe(true)
    if (!lu.ok) return
    expect(lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'maint_interventions', label: "Comptes rendus d'intervention", custom: false, hours: 84, potential: 80 })
    expect(lu.reponse.total_heures).toBe(84)
    expect(lu.reponse.incoherente).toBe(false)
    expect(lu.reponse.fonction_norm).toBe('technicien de maintenance')
    expect(lu.reponse.departement_id).toBe('maint')
    expect(lu.reponse.contenu.fonction).toBe('Technicien de  Maintenance')
  })
  it('rattache une tâche libre et garde les mots de l’employé', () => {
    const libre = { ...TACHE, id: 'libre', label: 'Dépannages et interventions curatives' }
    const lu = lireReponse({ ...BRUT, tasks: [libre] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'maint_interventions', label: 'Dépannages et interventions curatives', custom: true })
  })
  it('traite un identifiant inconnu comme une tâche libre, et exige alors un libellé', () => {
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, id: 'inventee', label: '' }] }, CATALOGUE, DEPTS).ok).toBe(false)
    const lu = lireReponse({ ...BRUT, tasks: [{ ...TACHE, id: 'inventee', label: 'Arroser les plantes' }] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.contenu.tasks[0]).toMatchObject({ id: 'custom', custom: true })
  })
  it('marque incohérente une réponse au-delà de 1 600 heures', () => {
    const lourde = { ...TACHE, freq: 'plusieurs', dur: 'd150' }
    const lu = lireReponse({ ...BRUT, tasks: [lourde] }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.total_heures).toBe(1725)
    expect(lu.ok && lu.reponse.incoherente).toBe(true)
  })
  it('accepte « Autre » avec un libellé libre normalisé', () => {
    const lu = lireReponse({ ...BRUT, dept: 'autre', deptLibre: '  Traitement des  EAUX ', famille: 'production' }, CATALOGUE, DEPTS)
    expect(lu.ok && lu.reponse.departement_id).toBe('autre')
    expect(lu.ok && lu.reponse.departement_libre).toBe('traitement des eaux')
    expect(lireReponse({ ...BRUT, dept: 'autre', deptLibre: '' }, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('refuse un département inconnu, deux fois la même tâche, plus de 3 tâches, aucun détail', () => {
    expect(lireReponse({ ...BRUT, dept: 'compta' }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [TACHE, TACHE] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [TACHE, TACHE, TACHE, TACHE] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, freq: 'parfois' }] }, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('refuse un identifiant de navigateur malformé et plus de 2 souhaits', () => {
    expect(lireReponse({ ...BRUT, cid: 'x' }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse({ ...BRUT, tasks: [{ ...TACHE, wish: ['premier_jet', 'calculs', 'alerter'] }] }, CATALOGUE, DEPTS).ok).toBe(false)
    expect(lireReponse(null, CATALOGUE, DEPTS).ok).toBe(false)
  })
  it('ne garde aucun champ inconnu', () => {
    const lu = lireReponse({ ...BRUT, nom: 'Awa Ndong', email: 'awa@exemple.ga' }, CATALOGUE, DEPTS)
    expect(lu.ok && Object.keys(lu.reponse.contenu)).not.toContain('nom')
    expect(lu.ok && Object.keys(lu.reponse.contenu)).not.toContain('email')
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/reponse.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
import { z } from 'zod'
import { heuresParAn, potentiel, SEUIL_INCOHERENCE_HEURES } from './baremes'
import type { Catalogue } from './catalogue'
import { normaliser, type Fiche } from './fiche'
import {
  DESTINATAIRES, DIFFICULTES, DUREES, FAMILLES, FORMATS, FORMES, FREINS, FREQUENCES, INTERETS, SOUHAITS, SOURCES, ids,
} from './referentiels'

export const DEPARTEMENT_AUTRE = 'autre'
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
    const score = t.kw.filter((k) => k.length >= 3 && texte.includes(k)).length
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
  const tasks: TacheValidee[] = []
  for (const t of r.tasks) {
    const connue = parId.get(t.id)
    if (connue) {
      if (vues.has(connue.id)) return INVALIDE
      vues.add(connue.id)
    } else if (t.label.length < 3) {
      return INVALIDE
    }
    tasks.push({
      ...t,
      id: connue ? connue.id : rattacherTacheLibre(t.label, catalogue),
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
```

Note : `z.string().trim()` garde les espaces intérieurs, d'où `contenu.fonction === 'Technicien de  Maintenance'` dans le test ; seul `fonction_norm` est normalisé.

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/reponse.test.ts` → PASS (10 tests).
Run: `npx tsc --noEmit` → aucune erreur (si `z.enum(FORMATS)` est refusé pour un tableau `readonly`, écrire `z.enum([...FORMATS] as [string, ...string[]])` et noter l'écart).

```bash
git add src/lib/diagnostic-ia/reponse.ts src/lib/diagnostic-ia/reponse.test.ts
git commit -m "feat(api): validate and recompute a diagnostic response on the server

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 3 : Enregistrement et avancement

**Files:**
- Create: `src/lib/diagnostic-ia/collecte.ts`
- Test: `src/lib/diagnostic-ia/collecte.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { calculerAvancement, enregistrerReponse } from './collecte'
import type { ReponseValidee } from './reponse'

const DIAG = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const REPONSE = {
  cid: '1762850000000-k3j9x2ab', fonction_norm: 'technicien', departement_id: 'maint', departement_libre: null,
  contenu: { v: 1 }, total_heures: 84, incoherente: false,
} as unknown as ReponseValidee

const base = {
  lignes: [] as Record<string, unknown>[],
  erreurInsertion: null as { code: string } | null,
  ecritures: [] as { type: 'insert' | 'update'; valeurs: Record<string, unknown> }[],
}
function fauxAdmin() {
  return {
    from() {
      const filtres: Record<string, unknown> = {}
      let ecriture: { type: 'insert' | 'update'; valeurs: Record<string, unknown> } | null = null
      const trouvees = () => base.lignes.filter((l) => Object.entries(filtres).every(([c, v]) => l[c] === v))
      const requete = {
        select: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        insert: (v: Record<string, unknown>) => ((ecriture = { type: 'insert', valeurs: v }), requete),
        update: (v: Record<string, unknown>) => ((ecriture = { type: 'update', valeurs: v }), requete),
        maybeSingle: async () => ({ data: trouvees()[0] ?? null, error: null }),
        then: (ok: (r: { data: unknown; error: { code: string } | null }) => unknown) => {
          if (ecriture?.type === 'insert') {
            if (base.erreurInsertion) {
              const erreur = base.erreurInsertion
              base.erreurInsertion = null
              return ok({ data: null, error: erreur })
            }
            base.ecritures.push(ecriture)
            base.lignes.push({ id: `r${base.lignes.length + 1}`, envois: 1, ...ecriture.valeurs })
          } else if (ecriture?.type === 'update') {
            base.ecritures.push(ecriture)
            for (const l of trouvees()) Object.assign(l, ecriture.valeurs)
          }
          return ok({ data: [], error: null })
        },
      }
      return requete
    },
  } as never
}

beforeEach(() => {
  base.lignes = []
  base.erreurInsertion = null
  base.ecritures = []
})

describe('enregistrerReponse', () => {
  it('insère une première réponse', async () => {
    expect(await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)).toBe(true)
    expect(base.ecritures).toHaveLength(1)
    expect(base.ecritures[0]).toMatchObject({ type: 'insert', valeurs: { diagnostic_id: DIAG, cid: REPONSE.cid, total_heures: 84 } })
  })
  it('remplace la réponse du même navigateur et de la même fonction', async () => {
    await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)
    expect(await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, total_heures: 120 })).toBe(true)
    expect(base.lignes).toHaveLength(1)
    expect(base.lignes[0]).toMatchObject({ total_heures: 120, envois: 2 })
  })
  it('crée une réponse distincte pour une autre fonction (ordinateur partagé)', async () => {
    await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)
    await enregistrerReponse(fauxAdmin(), DIAG, { ...REPONSE, fonction_norm: 'chef de ligne' })
    expect(base.lignes).toHaveLength(2)
  })
  it('rejoue en mise à jour quand deux envois se croisent', async () => {
    base.lignes.push({ id: 'r1', diagnostic_id: DIAG, cid: REPONSE.cid, fonction_norm: 'technicien', envois: 1 })
    // La lecture ne voit rien (course), l'insertion heurte l'unicité, la seconde lecture trouve la ligne.
    const admin = fauxAdmin()
    let premiere = true
    const from = admin.from.bind(admin)
    ;(admin as { from: () => unknown }).from = () => {
      const requete = from() as { maybeSingle: () => Promise<{ data: unknown; error: null }> }
      if (premiere) {
        premiere = false
        requete.maybeSingle = async () => ({ data: null, error: null })
      }
      return requete
    }
    base.erreurInsertion = { code: '23505' }
    expect(await enregistrerReponse(admin, DIAG, REPONSE)).toBe(true)
    expect(base.lignes[0]).toMatchObject({ envois: 2 })
  })
  it('renvoie faux sur une autre erreur de base', async () => {
    base.erreurInsertion = { code: 'XX000' }
    expect(await enregistrerReponse(fauxAdmin(), DIAG, REPONSE)).toBe(false)
  })
})

describe('calculerAvancement', () => {
  const DEPTS = [
    { id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 15 },
    { id: 'prod', label: 'Production', famille: 'production' as const, effectif: 10 },
  ]
  it('compte les réponses par département et à part les « Autre »', () => {
    const a = calculerAvancement(['maint', 'maint', 'prod', 'autre', 'inconnu'], DEPTS)
    expect(a.total).toBe(5)
    expect(a.parDepartement).toEqual([
      { id: 'maint', label: 'Maintenance', effectif: 15, reponses: 2 },
      { id: 'prod', label: 'Production', effectif: 10, reponses: 1 },
    ])
    expect(a.autres).toBe(2)
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/collecte.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
import type { createAdminClient } from '@/lib/supabase/admin'
import type { Fiche } from './fiche'
import type { ReponseValidee } from './reponse'

type Admin = ReturnType<typeof createAdminClient>
const UNICITE_VIOLEE = '23505'

/**
 * Enregistre une réponse. Même navigateur et même fonction : la réponse précédente est
 * remplacée et le compteur d'envois augmente. Renvoie faux si la base a refusé.
 *
 * @example
 * if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return erreur(503)
 */
export async function enregistrerReponse(admin: Admin, diagnosticId: string, r: ReponseValidee, rejeu = false): Promise<boolean> {
  const valeurs = {
    departement_id: r.departement_id,
    departement_libre: r.departement_libre,
    contenu: r.contenu,
    total_heures: r.total_heures,
    incoherente: r.incoherente,
  }
  const { data: existante } = await admin
    .from('company_diagnostic_responses')
    .select('id, envois')
    .eq('diagnostic_id', diagnosticId)
    .eq('cid', r.cid)
    .eq('fonction_norm', r.fonction_norm)
    .maybeSingle()

  if (existante) {
    const ligne = existante as { id: string; envois: number }
    const { error } = await admin
      .from('company_diagnostic_responses')
      .update({ ...valeurs, envois: (ligne.envois ?? 1) + 1, recue_le: new Date().toISOString() })
      .eq('id', ligne.id)
    if (error) console.error(`[diagnostic-ia] mise à jour d'une réponse impossible (${error.code})`)
    return !error
  }

  const { error } = await admin
    .from('company_diagnostic_responses')
    .insert({ diagnostic_id: diagnosticId, cid: r.cid, fonction_norm: r.fonction_norm, ...valeurs })
  if (!error) return true
  // WHY: deux envois simultanés du même navigateur ; le second repasse en mise à jour, une seule fois.
  if (error.code === UNICITE_VIOLEE && !rejeu) return enregistrerReponse(admin, diagnosticId, r, true)
  console.error(`[diagnostic-ia] enregistrement d'une réponse impossible (${error.code})`)
  return false
}

export interface Avancement {
  total: number
  parDepartement: { id: string; label: string; effectif: number; reponses: number }[]
  /** Réponses « Autre » ou d'un département qui n'existe plus dans la fiche. */
  autres: number
}

/** Nombre de réponses par département, face à l'effectif visé. */
export function calculerAvancement(departementsDesReponses: string[], departements: Fiche['departements']): Avancement {
  const parDepartement = departements.map((d) => ({
    id: d.id,
    label: d.label,
    effectif: d.effectif,
    reponses: departementsDesReponses.filter((x) => x === d.id).length,
  }))
  const connues = parDepartement.reduce((s, d) => s + d.reponses, 0)
  return { total: departementsDesReponses.length, parDepartement, autres: departementsDesReponses.length - connues }
}

/** Avancement d'un questionnaire : des comptes seulement, jamais une réponse. */
export async function lireAvancement(admin: Admin, diagnosticId: string, departements: Fiche['departements']): Promise<Avancement> {
  const { data } = await admin
    .from('company_diagnostic_responses')
    .select('departement_id')
    .eq('diagnostic_id', diagnosticId)
    .limit(5000)
  return calculerAvancement(((data ?? []) as { departement_id: string }[]).map((l) => l.departement_id), departements)
}
```

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/collecte.test.ts` → PASS (6 tests). Si le test de course est trop lié au faux client, le simplifier en gardant l'assertion : après un `23505`, la ligne existante a `envois: 2` et la fonction renvoie `true`.

```bash
git add src/lib/diagnostic-ia/collecte.ts src/lib/diagnostic-ia/collecte.test.ts
git commit -m "feat(api): store diagnostic responses and count them per department

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 4 : Route de réception

**Files:**
- Modify: `src/lib/security/rate-limit.ts`
- Create: `src/app/api/d/[code]/reponses/route.ts`
- Test: `src/app/api/d/[code]/reponses/route.test.ts`

- [ ] **Step 1 : règles de débit**

Dans `RATE_LIMITS` :

```ts
  // Réponses au diagnostic IA. Par adresse IP : large, tout un service répond derrière la même adresse.
  diagnosticReponsePerIp: { limit: 300, windowSeconds: 3600 },
  // Par questionnaire : borne haute contre un envoi en masse.
  diagnosticReponsePerCode: { limit: 3000, windowSeconds: 86_400 },
```

- [ ] **Step 2 : test (échoue)**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from '@/lib/diagnostic-ia/pack-generique'

const DEPTS = [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }]
const etat = {
  debit: { ip: true, code: true },
  diagnostic: null as Record<string, unknown> | null,
  enregistre: true,
}
const enregistrer = vi.fn(async () => etat.enregistre)

vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { diagnosticReponsePerIp: { limit: 300, windowSeconds: 3600 }, diagnosticReponsePerCode: { limit: 3000, windowSeconds: 86_400 } },
  clientIpFrom: () => '203.0.113.7',
  consumeRateLimit: async (cle: string) => (cle.startsWith('diag-reponse:ip:') ? etat.debit.ip : etat.debit.code),
}))
vi.mock('@/lib/diagnostic-ia/collecte', () => ({ enregistrerReponse: (...a: unknown[]) => enregistrer(...(a as [])) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const requete = { select: () => requete, eq: () => requete, maybeSingle: async () => ({ data: etat.diagnostic, error: null }) }
      return requete
    },
  }),
}))

import { POST } from './route'

const CORPS = {
  v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: 'Technicien', level: 1,
  tasks: [{ id: 'emails', freq: 'jour', dur: 'd22', source: [], pain: [], format: null, audience: [], wish: [] }],
}
const appeler = (corps: unknown, code = 'k7m2xq9d') =>
  POST(new Request(`https://exemple.test/api/d/${code}/reponses`, { method: 'POST', body: typeof corps === 'string' ? corps : JSON.stringify(corps) }), {
    params: Promise.resolve({ code }),
  })

beforeEach(() => {
  etat.debit = { ip: true, code: true }
  etat.diagnostic = { id: 'diag-1', statut: 'publie', fiche: { departements: DEPTS }, config: packGenerique(DEPTS as never) }
  etat.enregistre = true
  enregistrer.mockClear()
})

describe('POST /api/d/[code]/reponses', () => {
  it('enregistre une réponse valide', async () => {
    const res = await appeler(CORPS)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(enregistrer).toHaveBeenCalledTimes(1)
    expect(enregistrer.mock.calls[0][1]).toBe('diag-1')
    expect(enregistrer.mock.calls[0][2]).toMatchObject({ total_heures: 84, departement_id: 'maint' })
  })
  it('répond 404 pour un code malformé ou inconnu', async () => {
    expect((await appeler(CORPS, 'X')).status).toBe(404)
    etat.diagnostic = null
    expect((await appeler(CORPS)).status).toBe(404)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 409 quand le questionnaire n’est pas publié', async () => {
    for (const statut of ['a_valider', 'clos', 'refuse']) {
      etat.diagnostic = { ...etat.diagnostic!, statut }
      expect((await appeler(CORPS)).status).toBe(409)
    }
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 429 au-delà des limites, sans lire la base', async () => {
    etat.debit.ip = false
    expect((await appeler(CORPS)).status).toBe(429)
    etat.debit = { ip: true, code: false }
    expect((await appeler(CORPS)).status).toBe(429)
  })
  it('répond 413 pour un corps de plus de 30 Ko et 400 pour un JSON illisible ou invalide', async () => {
    expect((await appeler({ ...CORPS, question: 'x'.repeat(31_000) })).status).toBe(413)
    expect((await appeler('{pas du json')).status).toBe(400)
    expect((await appeler({ ...CORPS, dept: 'compta' })).status).toBe(400)
    expect(enregistrer).not.toHaveBeenCalled()
  })
  it('répond 503 quand la base refuse', async () => {
    etat.enregistre = false
    expect((await appeler(CORPS)).status).toBe(503)
  })
})
```

Run: `npx vitest run "src/app/api/d/[code]/reponses/route.test.ts"` → FAIL.

- [ ] **Step 3 : implémentation**

```ts
import { NextResponse } from 'next/server'
import { lireCatalogue } from '@/lib/diagnostic-ia/catalogue'
import { estCode } from '@/lib/diagnostic-ia/code'
import { enregistrerReponse } from '@/lib/diagnostic-ia/collecte'
import type { Fiche } from '@/lib/diagnostic-ia/fiche'
import { lireReponse } from '@/lib/diagnostic-ia/reponse'
import { clientIpFrom, consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

const TAILLE_MAX = 30_000
const refus = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status })

/**
 * Réception d'une réponse au diagnostic IA. Aucun compte : le code du questionnaire suffit.
 * Le serveur valide, recalcule heures et potentiel, puis enregistre.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!estCode(code)) return refus(404, 'Questionnaire introuvable.')

  const ip = clientIpFrom(request.headers)
  if (
    !(await consumeRateLimit(`diag-reponse:ip:${ip}`, RATE_LIMITS.diagnosticReponsePerIp)) ||
    !(await consumeRateLimit(`diag-reponse:code:${code}`, RATE_LIMITS.diagnosticReponsePerCode))
  ) {
    return refus(429, 'Trop d’envois. Réessayez dans quelques minutes.')
  }

  const texte = await request.text()
  if (texte.length > TAILLE_MAX) return refus(413, 'Réponse trop volumineuse.')
  let corps: unknown
  try {
    corps = JSON.parse(texte)
  } catch {
    return refus(400, 'Réponse illisible.')
  }

  const admin = createAdminClient()
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, config').eq('code', code).maybeSingle()
  const diagnostic = data as { id: string; statut: string; fiche: Fiche; config: unknown } | null
  if (!diagnostic) return refus(404, 'Questionnaire introuvable.')
  if (diagnostic.statut !== 'publie') return refus(409, 'Ce questionnaire est fermé.')
  const catalogue = lireCatalogue(diagnostic.config)
  if (!catalogue) return refus(409, 'Ce questionnaire est fermé.')

  const lu = lireReponse(corps, catalogue, diagnostic.fiche.departements)
  if (!lu.ok) return refus(400, lu.error)
  if (!(await enregistrerReponse(admin, diagnostic.id, lu.reponse))) return refus(503, 'Enregistrement impossible pour le moment.')
  return NextResponse.json({ ok: true })
}
```

- [ ] **Step 4 : vérifier et commit**

Run: `npx vitest run "src/app/api/d/[code]/reponses/route.test.ts"` → PASS (6 tests).

```bash
git add "src/app/api/d" src/lib/security/rate-limit.ts
git commit -m "feat(api): receive diagnostic responses on a public rate-limited route

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 5 : Messages et publication

**Files:**
- Create: `src/lib/diagnostic-ia/messages.ts`, `src/lib/diagnostic-ia/messages.test.ts`
- Modify: `src/lib/diagnostic-ia/admin-actions.ts`, `src/lib/diagnostic-ia/admin-actions.test.ts`

- [ ] **Step 1 : test des messages (échoue)**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lienQuestionnaire, messageDiffusion, messagePublication, messageRelance } from './messages'

afterEach(() => vi.unstubAllEnvs())

describe('messages du diagnostic', () => {
  it('construit le lien court sans double barre', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://www.studia.academy/')
    expect(lienQuestionnaire('k7m2xq9d')).toBe('https://www.studia.academy/d/k7m2xq9d')
  })
  it('annonce la publication au gérant avec le lien', () => {
    const m = messagePublication('Brasserie du Nord', 'https://x.test/d/abc23456')
    expect(m.sujet).toBe('Votre diagnostic IA est prêt à partager')
    expect(m.texte).toContain('Brasserie du Nord')
    expect(m.texte).toContain('https://x.test/d/abc23456')
    expect(m.whatsapp).toContain('https://x.test/d/abc23456')
  })
  it('prépare le message à transférer aux équipes et la relance, sans nommer d’outil', () => {
    for (const texte of [messageDiffusion('Brasserie du Nord', 'https://x.test/d/abc23456'), messageRelance('https://x.test/d/abc23456')]) {
      expect(texte).toContain('https://x.test/d/abc23456')
      expect(texte).toContain('8 minutes')
      expect(texte.toLowerCase()).not.toMatch(/copilot|chatgpt|gemini/)
    }
    expect(messageDiffusion('Brasserie du Nord', 'l')).toContain('confidentielles')
  })
})
```

- [ ] **Step 2 : messages**

```ts
const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')

/** Lien public d'un questionnaire. @example lienQuestionnaire('k7m2xq9d') */
export const lienQuestionnaire = (code: string) => `${siteUrl()}/d/${code}`

/** Annonce au gérant : son questionnaire est publié. */
export function messagePublication(entreprise: string, lien: string): { sujet: string; texte: string; whatsapp: string } {
  const corps =
    `Le questionnaire de diagnostic de ${entreprise} est prêt.\n\n` +
    `Lien à partager à vos équipes :\n${lien}\n\n` +
    `Chaque personne répond en 8 minutes sur son téléphone, sans créer de compte, et repart avec son bilan personnel. ` +
    `Vous suivez le nombre de réponses par département depuis votre espace : ${siteUrl()}/entreprise/diagnostic`
  return {
    sujet: 'Votre diagnostic IA est prêt à partager',
    texte: `Bonjour,\n\n${corps}\n\nL'équipe Studia Academy`,
    whatsapp: `Studia Academy — ${corps}`,
  }
}

/** Message que le gérant transfère à ses équipes. */
export function messageDiffusion(entreprise: string, lien: string): string {
  return (
    `Bonjour à tous,\n\n${entreprise} prépare un atelier avec Studia Academy. Pour qu'il parte de votre travail réel, ` +
    `merci de répondre à ce court questionnaire : où part votre temps ?\n\n${lien}\n\n` +
    `8 minutes sur votre téléphone, sans compte. Vos réponses individuelles sont confidentielles : ` +
    `seules des synthèses par département sont transmises à la direction.`
  )
}

/** Relance à envoyer quelques jours après la diffusion. */
export function messageRelance(lien: string): string {
  return `Rappel : il vous reste quelques jours pour répondre au questionnaire « Où part votre temps ? ». 8 minutes sur votre téléphone :\n${lien}`
}
```

Run: `npx vitest run src/lib/diagnostic-ia/messages.test.ts` → PASS (3 tests).

- [ ] **Step 3 : tests de publication et de clôture (échouent)**

Dans `src/lib/diagnostic-ia/admin-actions.test.ts` :

1. Ajouter en tête, avec les autres mocks :

```ts
const envois = { email: vi.fn(async () => true), whatsapp: vi.fn(async () => true) }
vi.mock('@/lib/email/send', () => ({ sendEmail: (...a: unknown[]) => envois.email(...(a as [])), isEmailConfigured: () => true }))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: (...a: unknown[]) => envois.whatsapp(...(a as [])) }))
vi.mock('./code', () => ({ genererCode: () => etat.codes.shift() ?? 'zzzzzzzz' }))
```

2. Ajouter à l'objet `etat` : `codes: [] as string[]` et `erreurCode: null as { code: string } | null` ; dans le `then` du faux client, juste avant le test `maj && correspond()` :

```ts
          if (maj && 'code' in maj && etat.erreurCode) {
            const erreur = etat.erreurCode
            etat.erreurCode = null
            return ok({ data: null, error: erreur })
          }
```

3. Dans `beforeEach` : `etat.codes = ['k7m2xq9d']`, `etat.erreurCode = null`, `envois.email.mockClear()`, `envois.whatsapp.mockClear()`.

4. Étendre l'import : `cloreDiagnostic, publierDiagnostic`. Ajouter :

```ts
describe('publierDiagnostic', () => {
  beforeEach(() => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
  })
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(publierDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(etat.acces).toBe(0)
  })
  it('refuse une demande qui n’est pas en relecture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    expect(await publierDiagnostic(ID)).toEqual({ ok: false, error: 'Cette demande n’est pas en relecture.' })
  })
  it('refuse un catalogue qui garde des défauts, recalculés au moment de publier', async () => {
    etat.ligne = { ...etat.ligne!, config: { ...CATALOGUE, taches: CATALOGUE.taches.slice(0, 5) }, defauts: [] }
    expect(await publierDiagnostic(ID)).toEqual({ ok: false, error: 'Corrigez les points signalés avant de publier.' })
    expect(etat.majs).toEqual([])
  })
  it('pose le code, passe à « publie » et prévient le gérant', async () => {
    const r = await publierDiagnostic(ID)
    expect(r).toEqual({ ok: true, code: 'k7m2xq9d', notifie: { email: true, whatsapp: true } })
    expect(etat.majs[0]).toMatchObject({ statut: 'publie', code: 'k7m2xq9d', defauts: [] })
    expect(etat.majs[0].publie_le).toEqual(expect.any(String))
    expect(envois.email.mock.calls[0][0]).toMatchObject({ to: 'awa@exemple.ga' })
    expect(envois.whatsapp.mock.calls[0][0]).toBe('+24107123456')
  })
  it('tire un autre code si le premier est déjà pris', async () => {
    etat.codes = ['aaaaaaaa', 'bbbbbbbb']
    etat.erreurCode = { code: '23505' }
    expect(await publierDiagnostic(ID)).toMatchObject({ ok: true, code: 'bbbbbbbb' })
  })
  it('reste publié même si les messages échouent', async () => {
    envois.email.mockResolvedValueOnce(false)
    envois.whatsapp.mockRejectedValueOnce(new Error('panne'))
    expect(await publierDiagnostic(ID)).toEqual({ ok: true, code: 'k7m2xq9d', notifie: { email: false, whatsapp: false } })
  })
})

describe('cloreDiagnostic', () => {
  it('refuse un non-admin, clôt un questionnaire publié et rien d’autre', async () => {
    etat.admin = false
    await expect(cloreDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    etat.admin = true
    expect(await cloreDiagnostic(ID)).toEqual({ ok: false, error: 'Seul un questionnaire publié peut être clos.' })
    etat.ligne = { ...etat.ligne!, statut: 'publie' }
    expect(await cloreDiagnostic(ID)).toEqual({ ok: true })
    expect(etat.majs.at(-1)).toMatchObject({ statut: 'clos' })
  })
})
```

Si le compteur `etat.acces` ou la forme du faux client diffèrent de ce qui est décrit, adapter ces ajouts au fichier réel sans affaiblir les assertions.

Run: `npx vitest run src/lib/diagnostic-ia/admin-actions.test.ts` → les nouveaux tests échouent.

- [ ] **Step 4 : actions**

Dans `src/lib/diagnostic-ia/admin-actions.ts`, ajouter les imports :

```ts
import { sendEmail } from '@/lib/email/send'
import { sendWhatsApp } from '@/lib/whatsapp'
import { genererCode } from './code'
import { lienQuestionnaire, messagePublication } from './messages'
```

et à la fin du fichier :

```ts
const UNICITE_VIOLEE = '23505'
const ESSAIS_CODE = 5

/**
 * Publie un questionnaire relu : contrôles rejoués, code public posé, gérant prévenu.
 * WHY: les défauts sont recalculés ici et non lus en base — la colonne peut dater d'avant une correction.
 *
 * @example
 * const r = await publierDiagnostic(id)
 * if (r.ok) afficher(lienQuestionnaire(r.code))
 */
export async function publierDiagnostic(
  id: string,
): Promise<{ ok: true; code: string; notifie: { email: boolean; whatsapp: boolean } } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (ligne.statut !== 'a_valider') return { ok: false, error: 'Cette demande n’est pas en relecture.' }
  const catalogue = lireCatalogue(ligne.config)
  if (!catalogue || controlerCatalogue(catalogue, ligne.fiche.departements).length > 0) {
    return { ok: false, error: 'Corrigez les points signalés avant de publier.' }
  }

  let code: string | null = null
  for (let essai = 0; essai < ESSAIS_CODE && !code; essai++) {
    const candidat = genererCode()
    const { data, error } = await admin
      .from('company_diagnostics')
      .update({ statut: 'publie', code: candidat, defauts: [], publie_le: new Date().toISOString() })
      .eq('id', id)
      .in('statut', ['a_valider'])
      .select('id')
    if (error?.code === UNICITE_VIOLEE) continue
    if (error || (data ?? []).length === 0) {
      if (error) console.error(`[diagnostic-ia] publication impossible (${error.code})`)
      return { ok: false, error: 'Publication impossible. Rechargez la page.' }
    }
    code = candidat
  }
  if (!code) return { ok: false, error: 'Publication impossible. Réessayez.' }

  // Les messages ne doivent jamais faire échouer la publication : le gérant retrouve le lien dans son espace.
  const message = messagePublication(ligne.fiche.nom, lienQuestionnaire(code))
  const [email, whatsapp] = await Promise.all([
    sendEmail({ to: ligne.fiche.contact.email, subject: message.sujet, text: message.texte }).catch(() => false),
    sendWhatsApp(ligne.fiche.contact.telephone, message.whatsapp).catch(() => false),
  ])
  revalider(id)
  return { ok: true, code, notifie: { email, whatsapp } }
}

/** Clôt un questionnaire publié : le lien n'accepte plus de réponses. */
export async function cloreDiagnostic(id: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (!(await majSi(admin, id, ['publie'], { statut: 'clos', clos_le: new Date().toISOString() }))) {
    return { ok: false, error: 'Seul un questionnaire publié peut être clos.' }
  }
  revalider(id)
  return { ok: true }
}
```

- [ ] **Step 5 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia` → PASS.
Run: `npx tsc --noEmit` → aucune erreur.

```bash
git add src/lib/diagnostic-ia
git commit -m "feat(api): publish and close a diagnostic questionnaire

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 6 : État du questionnaire côté navigateur

**Files:**
- Create: `src/lib/diagnostic-ia/questionnaire.ts`
- Test: `src/lib/diagnostic-ia/questionnaire.test.ts`

Module pur, sans React ni `window` : il porte tout ce que l'interface calcule.

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import {
  bilan, construireEnvoi, etatInitial, lireSauvegarde, peutContinuer, tacheVide, VERSION_SAUVEGARDE, type EtatQuestionnaire,
} from './questionnaire'

const complet = (): EtatQuestionnaire => ({
  ...etatInitial('1762850000000-k3j9x2ab'),
  dept: 'maint', fonction: 'Technicien', level: 2,
  taches: [
    { ...tacheVide('maint_interventions', "Comptes rendus d'intervention", false), freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] },
    { ...tacheVide('libre-1', 'Suivi du magasin', true), freq: 'semaine', dur: 'd90', source: ['excel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['alerter'] },
  ],
  interests: ['organisation'],
})

describe('peutContinuer', () => {
  it('exige département, fonction et niveau au profil', () => {
    const e = etatInitial('cid-12345678')
    expect(peutContinuer(e, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'maint', fonction: 'Te', level: 0 }, 'profil')).toBe(true)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: '', fonction: 'Technicien', level: 0 }, 'profil')).toBe(false)
    expect(peutContinuer({ ...e, dept: 'autre', deptLibre: 'Eaux', fonction: 'Technicien', level: 0 }, 'profil')).toBe(true)
  })
  it('exige 1 à 3 tâches, puis fréquence et durée pour chacune', () => {
    const e = complet()
    expect(peutContinuer({ ...e, taches: [] }, 'taches')).toBe(false)
    expect(peutContinuer(e, 'taches')).toBe(true)
    expect(peutContinuer(e, 'detail', 0)).toBe(true)
    expect(peutContinuer({ ...e, taches: [{ ...e.taches[0], dur: null }] }, 'detail', 0)).toBe(false)
  })
})

describe('bilan', () => {
  it('calcule heures, jours, potentiel moyen, badge et classement', () => {
    const b = bilan(complet())
    expect(b.totalHeures).toBe(84 + 69)
    expect(b.jours).toBe(19)
    expect(b.taches.map((t) => t.potentiel)).toEqual([80, 67])
    expect(b.potentielMoyen).toBe(74)
    expect(b.badge.id).toBe('explorateur')
    expect(b.taches[0].label).toBe("Comptes rendus d'intervention")
  })
  it('classe par heures × potentiel décroissant', () => {
    const e = complet()
    const b = bilan({ ...e, taches: [e.taches[1], e.taches[0]] })
    expect(b.taches.map((t) => t.heures)).toEqual([84, 69])
  })
})

describe('construireEnvoi', () => {
  it('produit le corps attendu par le serveur', () => {
    const corps = construireEnvoi(complet())
    expect(corps).toMatchObject({ v: 1, cid: '1762850000000-k3j9x2ab', dept: 'maint', fonction: 'Technicien', level: 2 })
    expect(corps.tasks[0]).toMatchObject({ id: 'maint_interventions', freq: 'jour', dur: 'd22' })
    expect(corps.tasks[1]).toMatchObject({ id: 'libre', label: 'Suivi du magasin' })
    expect(Object.keys(corps)).not.toContain('etape')
  })
})

describe('lireSauvegarde', () => {
  it('relit une sauvegarde valide et rejette le reste', () => {
    const e = complet()
    expect(lireSauvegarde(JSON.stringify({ version: VERSION_SAUVEGARDE, etat: e }))).toEqual(e)
    expect(lireSauvegarde(JSON.stringify({ version: 0, etat: e }))).toBeNull()
    expect(lireSauvegarde('{cassé')).toBeNull()
    expect(lireSauvegarde(null)).toBeNull()
    expect(lireSauvegarde(JSON.stringify({ version: VERSION_SAUVEGARDE, etat: { cid: 'x' } }))).toBeNull()
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/questionnaire.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
import { badge, heuresParAn, joursDeTravail, potentiel } from './baremes'
import type { DifficulteId, DureeId, FormeId, FrequenceId, SourceId } from './referentiels'

export const VERSION_SAUVEGARDE = 1
export const TACHES_MAX = 3
export const cleSauvegarde = (code: string) => `studia-diagnostic:${code}`

export type Etape = 'accueil' | 'profil' | 'taches' | 'detail' | 'au_dela' | 'bilan'

export interface TacheSaisie {
  /** Identifiant du catalogue, ou identifiant local pour une tâche libre. */
  id: string
  label: string
  custom: boolean
  freq: FrequenceId | null
  dur: DureeId | null
  source: SourceId[]
  pain: DifficulteId[]
  format: FormeId | null
  audience: string[]
  wish: string[]
  ideal: string
}

export interface EtatQuestionnaire {
  cid: string
  etape: Etape
  /** Tâche en cours à l'écran « détail ». */
  indexTache: number
  dept: string
  deptLibre: string
  famille: string | null
  fonction: string
  level: number | null
  taches: TacheSaisie[]
  interests: string[]
  formatPref: string[]
  brakes: string[]
  question: string
  envoye: boolean
}

export const tacheVide = (id: string, label: string, custom: boolean): TacheSaisie => ({
  id, label, custom, freq: null, dur: null, source: [], pain: [], format: null, audience: [], wish: [], ideal: '',
})

export const etatInitial = (cid: string): EtatQuestionnaire => ({
  cid, etape: 'accueil', indexTache: 0, dept: '', deptLibre: '', famille: null, fonction: '', level: null,
  taches: [], interests: [], formatPref: [], brakes: [], question: '', envoye: false,
})

/** L'écran courant est-il assez rempli pour passer au suivant ? */
export function peutContinuer(e: EtatQuestionnaire, etape: Etape, indexTache = 0): boolean {
  if (etape === 'profil') {
    return Boolean(e.dept) && e.fonction.trim().length >= 2 && e.level !== null && (e.dept !== 'autre' || e.deptLibre.trim().length >= 2)
  }
  if (etape === 'taches') {
    return e.taches.length >= 1 && e.taches.length <= TACHES_MAX && e.taches.every((t) => t.label.trim().length >= 3)
  }
  if (etape === 'detail') {
    const t = e.taches[indexTache]
    return Boolean(t && t.freq && t.dur)
  }
  return true
}

export interface Bilan {
  totalHeures: number
  jours: number
  potentielMoyen: number
  badge: ReturnType<typeof badge>
  taches: { label: string; heures: number; potentiel: number }[]
}

/** Bilan personnel affiché à l'employé : mêmes barèmes que le serveur. */
export function bilan(e: EtatQuestionnaire): Bilan {
  const taches = e.taches
    .filter((t) => t.freq && t.dur)
    .map((t) => ({ label: t.label, heures: heuresParAn(t.freq!, t.dur!), potentiel: potentiel(t) ?? 0 }))
    .sort((a, b) => b.heures * b.potentiel - a.heures * a.potentiel)
  const totalHeures = taches.reduce((s, t) => s + t.heures, 0)
  return {
    totalHeures,
    jours: joursDeTravail(totalHeures),
    potentielMoyen: taches.length ? Math.round(taches.reduce((s, t) => s + t.potentiel, 0) / taches.length) : 0,
    badge: badge(e.level ?? 0, totalHeures),
    taches,
  }
}

/** Corps envoyé à `POST /api/d/<code>/reponses`. Le serveur recalcule heures et potentiel. */
export function construireEnvoi(e: EtatQuestionnaire) {
  return {
    v: 1 as const,
    cid: e.cid,
    dept: e.dept,
    deptLibre: e.deptLibre,
    famille: e.famille,
    fonction: e.fonction.trim(),
    level: e.level ?? 0,
    tasks: e.taches.map((t) => ({
      id: t.custom ? 'libre' : t.id,
      label: t.custom ? t.label.trim() : '',
      freq: t.freq, dur: t.dur, source: t.source, pain: t.pain, format: t.format, audience: t.audience, wish: t.wish, ideal: t.ideal.trim(),
    })),
    interests: e.interests,
    formatPref: e.formatPref,
    brakes: e.brakes,
    question: e.question.trim(),
  }
}

/** Relit la sauvegarde du navigateur ; null si elle est absente, illisible ou d'une autre version. */
export function lireSauvegarde(texte: string | null): EtatQuestionnaire | null {
  if (!texte) return null
  try {
    const lu = JSON.parse(texte) as { version?: number; etat?: Partial<EtatQuestionnaire> }
    const e = lu.etat
    if (lu.version !== VERSION_SAUVEGARDE || !e || typeof e.cid !== 'string' || !Array.isArray(e.taches) || typeof e.etape !== 'string') return null
    return e as EtatQuestionnaire
  } catch {
    return null
  }
}
```

Dans le test « tâche libre » de `reponse.test.ts` (tâche 2), l'identifiant `libre` n'existe pas dans le catalogue : le serveur le traite donc comme une tâche libre. Les deux modules sont cohérents.

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/questionnaire.test.ts` → PASS (6 tests).

```bash
git add src/lib/diagnostic-ia/questionnaire.ts src/lib/diagnostic-ia/questionnaire.test.ts
git commit -m "feat(builder): add the browser-side state of the diagnostic questionnaire

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 7 : Page publique et écrans du questionnaire

**Files:**
- Modify: `src/lib/diagnostic-ia/lecture.ts`
- Create: `src/app/d/[code]/page.tsx`, `src/components/diagnostic-ia/questionnaire/Questionnaire.tsx`, `Choix.tsx`, `EcranProfil.tsx`, `EcranTaches.tsx`, `EcranDetail.tsx`, `EcranAuDela.tsx`, `EcranBilan.tsx`

- [ ] **Step 1 : lecture publique**

Ajouter à `src/lib/diagnostic-ia/lecture.ts` (avec l'import `lireCatalogue` depuis `./catalogue`) :

```ts
/** Ce que le navigateur d'un employé reçoit : ni mots-clés, ni pistes, ni contact. */
export interface QuestionnairePublic {
  code: string
  entreprise: string
  accroche: string
  exemplesFonction: string[]
  interetsLibelles: Record<string, string>
  departements: { id: string; label: string }[]
  taches: { id: string; label: string; d: string[] }[]
}

/** Questionnaire d'un code public. `ferme` : le code existe mais n'accepte plus de réponses. */
export async function lireQuestionnairePublic(
  admin: Admin,
  code: string,
): Promise<{ etat: 'ouvert'; questionnaire: QuestionnairePublic } | { etat: 'ferme' | 'introuvable' }> {
  const { data } = await admin.from('company_diagnostics').select('statut, fiche, config').eq('code', code).maybeSingle()
  const ligne = data as { statut: StatutDiagnostic; fiche: Fiche; config: unknown } | null
  if (!ligne) return { etat: 'introuvable' }
  const catalogue = lireCatalogue(ligne.config)
  if (ligne.statut !== 'publie' || !catalogue) return { etat: 'ferme' }
  return {
    etat: 'ouvert',
    questionnaire: {
      code,
      entreprise: ligne.fiche.nom,
      accroche: catalogue.accroche,
      exemplesFonction: catalogue.exemples_fonction,
      interetsLibelles: catalogue.interets_libelles,
      departements: ligne.fiche.departements.map((d) => ({ id: d.id, label: d.label })),
      taches: catalogue.taches.map((t) => ({ id: t.id, label: t.label, d: t.d })),
    },
  }
}
```

- [ ] **Step 2 : page**

`src/app/d/[code]/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import { notFound } from 'next/navigation'
import { Questionnaire } from '@/components/diagnostic-ia/questionnaire/Questionnaire'
import { estCode } from '@/lib/diagnostic-ia/code'
import { lireQuestionnairePublic } from '@/lib/diagnostic-ia/lecture'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata = { title: 'Où part votre temps ? — Studia Academy', robots: { index: false, follow: false } }

/** Questionnaire de diagnostic IA d'une entreprise : aucun compte, le code suffit. */
export default async function QuestionnairePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!estCode(code)) notFound()
  const lu = await lireQuestionnairePublic(createAdminClient(), code)
  if (lu.etat === 'introuvable') notFound()
  if (lu.etat === 'ferme') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4 text-center">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-gray-900">Ce questionnaire est clos</h1>
          <p className="mt-2 text-gray-600">Merci à toutes celles et ceux qui ont répondu.</p>
        </div>
      </main>
    )
  }
  return <Questionnaire questionnaire={lu.questionnaire} />
}
```

- [ ] **Step 3 : composants du questionnaire**

Composants client, écrits pour le téléphone (largeur maximale `max-w-xl`, zones tactiles d'au moins 44 px). Palette Studia : fond `#fbf8f3`, orange `#e97e42`, bleu nuit `#141828`, texte `text-gray-900` ; boutons principaux `rounded-xl bg-[#e97e42] text-white` ; aucune icône emoji (icônes `lucide-react`). Tout le calcul passe par `src/lib/diagnostic-ia/questionnaire.ts` et `baremes.ts` : aucun barème recopié dans un composant.

**`Choix.tsx`** — `Choix<T extends string | number>({ options: { id: T; label: string }[], valeur: T[] | T | null, multiple, max?, onChange, legende })` : un `fieldset` avec `legend`, des boutons `type="button"` portant `aria-pressed`, style « pastille » (sélectionnée : `border-gray-900 bg-gray-900 text-white` ; sinon `border-[#ece4d8] bg-white`). En mode `multiple` avec `max`, un clic au-delà du maximum est ignoré et le texte « {max} maximum » s'affiche sous la légende.

**`Questionnaire.tsx`** — `Questionnaire({ questionnaire }: { questionnaire: QuestionnairePublic })` :
- État `EtatQuestionnaire | null`. Au montage (`useEffect`) : `lireSauvegarde(localStorage.getItem(cleSauvegarde(code)))` ; à défaut `etatInitial(crypto.randomUUID())`. Tant que l'état est `null`, afficher un simple « Chargement… » (évite tout écart d'hydratation).
- À chaque changement d'état : `localStorage.setItem(cleSauvegarde(code), JSON.stringify({ version: VERSION_SAUVEGARDE, etat }))`, dans un `try/catch` muet (navigation privée).
- En-tête fixe : « Studia Academy » à gauche, nom de l'entreprise à droite, et une barre de progression (`role="progressbar"`, `aria-valuenow`) sur les étapes profil → tâches → détail(s) → au-delà → bilan.
- Navigation : bouton « Retour » (sauf à l'accueil et au bilan) et bouton « Continuer », désactivé tant que `peutContinuer(etat, etape, indexTache)` est faux. L'étape `detail` se répète pour chaque tâche (`indexTache` de 0 à `taches.length - 1`). À chaque changement d'étape : `window.scrollTo(0, 0)`.
- **Accueil** : titre « Où part votre temps ? », l'accroche du questionnaire, trois repères (« 8 minutes », « 3 tâches au plus », « 1 bilan personnel »), la mention « Vos réponses individuelles sont confidentielles. Seules des synthèses par département sont transmises à la direction. », bouton « Commencer ». Si une sauvegarde existait avec une étape autre que `accueil` : bouton principal « Reprendre où j'en étais » et lien « Recommencer » (remet `etatInitial` en gardant le `cid`).
- **Envoi** : à l'arrivée sur `bilan`, si `!etat.envoye`, `fetch('/api/d/<code>/reponses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(construireEnvoi(etat)) })`. Succès (`res.ok`) → `envoye: true`. Échec réseau ou 5xx/429 → jusqu'à 3 tentatives espacées de 2 s, 5 s, 10 s, puis message « Vos réponses ne sont pas encore parties. Elles restent enregistrées sur ce téléphone. » et bouton « Réessayer ». Réponse 409 → « Ce questionnaire est clos : vos réponses n'ont pas pu être envoyées. » sans nouvelle tentative. Réponse 400 → « Une réponse n'a pas été acceptée. Revenez en arrière pour vérifier vos tâches. » sans nouvelle tentative.

**`EcranProfil.tsx`** :
- « Votre département » : `Choix` simple sur `questionnaire.departements` plus `{ id: 'autre', label: 'Autre' }`. Si « Autre » : champ texte « Lequel ? » (`deptLibre`, 60 caractères) et `Choix` simple « Votre famille de métier » sur `FAMILLES`.
- « Votre fonction (en quelques mots) » : champ texte de 80 caractères, `placeholder` = `Ex. ${questionnaire.exemplesFonction[0] ?? 'Chef de service'}`.
- « Votre rapport aux outils d'intelligence artificielle » : `Choix` simple sur `NIVEAUX_IA`.

**`EcranTaches.tsx`** :
- Titre « Qu'est-ce qui vous prend le plus de temps ? », sous-titre « Choisissez jusqu'à 3 tâches. »
- Liste des tâches visibles : `questionnaire.taches.filter((t) => t.d.includes('*') || t.d.includes(etat.dept))` ; pour « Autre », toutes les tâches universelles (`d` contient `*`) seulement.
- Chaque tâche est un bouton `aria-pressed` ; la sélection ajoute `tacheVide(id, label, false)`, la désélection retire la tâche (et ses détails). Au-delà de 3 tâches, les autres boutons sont désactivés.
- « Une autre tâche ? » : champ texte (120 caractères) et bouton « Ajouter », qui ajoute `tacheVide('libre-' + Date.now(), saisie, true)` si la saisie fait au moins 3 caractères et qu'il reste de la place. Les tâches libres ajoutées s'affichent en pastilles avec un bouton « Retirer ».
- Un compteur « {n} / 3 ».

**`EcranDetail.tsx`** — pour `etat.taches[indexTache]` :
- En-tête « Tâche {i + 1} sur {n} » et le libellé de la tâche.
- « À quelle fréquence ? » (`FREQUENCES`, simple) et « Combien de temps à chaque fois ? » (`DUREES`, simple).
- Dès que fréquence et durée sont remplies : encart `role="status"` affichant `heuresParAn` (« {h} h par an, soit environ {joursDeTravail(h)} jours de travail ») et une jauge du `potentiel` avec `libellePotentiel`, suivie d'un message qui ne nomme aucune solution : fort → « Signal fort : c'est exactement le type de tâche que nous traiterons ensemble. » ; bon → « Bonne piste : il y a du temps à regagner ici. » ; sinon → « À explorer : nous verrons ensemble ce qui peut être allégé. »
- Puis seulement, les questions suivantes : « D'où viennent les informations ? » (`SOURCES`, multiple), « Qu'est-ce qui vous coûte le plus ? » (`DIFFICULTES`, multiple), « Le résultat a-t-il toujours la même forme ? » (`FORMES`, simple), « Qui utilise le résultat ? » (`DESTINATAIRES`, multiple), « Si un assistant pouvait vous aider, vous lui confieriez d'abord… » (`SOUHAITS`, multiple, `max={2}`), « Décrivez en une phrase le résultat idéal (facultatif) » (zone de texte, 300 caractères).

**`EcranAuDela.tsx`** :
- « Quels sujets aimeriez-vous approfondir ? » : `INTERETS`, multiple ; le libellé affiché est `questionnaire.interetsLibelles[id] ?? label`.
- « Quel format vous conviendrait ? » : `FORMATS`, multiple. « Qu'est-ce qui pourrait vous freiner ? » : `FREINS`, multiple.
- « Une question ou une inquiétude ? (facultatif) » : zone de texte, 500 caractères.
- Bouton « Voir mon bilan ».

**`EcranBilan.tsx`** — à partir de `bilan(etat)` :
- Le badge (libellé), « {totalHeures} h par an », « soit environ {jours} jours de travail », « Potentiel moyen : {potentielMoyen} / 100 ».
- « Vos tâches, de la plus prometteuse à la moins prometteuse » : liste ordonnée avec libellé, heures et `libellePotentiel`.
- L'état de l'envoi (envoyé : « Vos réponses sont bien parties. Merci ! » en `role="status"` ; sinon les messages de l'étape Envoi).
- Bouton « Imprimer mon bilan » (`window.print()`), masqué à l'impression (`print:hidden`), ainsi que l'en-tête et les boutons de navigation.

- [ ] **Step 4 : vérifier**

Run: `npx tsc --noEmit` → aucune erreur.
Run: `npx eslint src/components/diagnostic-ia/questionnaire "src/app/d"` → aucune erreur.
Run: `grep -rniE "copilot|chatgpt|gemini" src/components/diagnostic-ia/questionnaire "src/app/d"` → aucune ligne.
À l'écran : sans base migrée, `/d/abcdefgh` répond 404. Pour voir les six écrans, monter provisoirement le composant avec un questionnaire d'exemple (page de travail non committée, ou test de rendu), parcourir tous les écrans à 375 px de large, puis retirer la page de travail. Dire dans le compte rendu ce qui a été vu et ce qui ne l'a pas été.

- [ ] **Step 5 : commit**

```bash
git add src/lib/diagnostic-ia/lecture.ts "src/app/d" src/components/diagnostic-ia/questionnaire
git commit -m "feat(builder): add the public diagnostic questionnaire and its six screens

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 8 : Publication côté admin et suivi côté gérant

**Files:**
- Modify: `src/components/admin/DiagnosticRelecture.tsx`, `src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx`, `src/components/diagnostic-ia/SuiviDemande.tsx`, `src/app/entreprise/diagnostic/page.tsx`
- Create: `src/components/diagnostic-ia/PartageQuestionnaire.tsx`

- [ ] **Step 1 : composant de partage (gérant et admin)**

`src/components/diagnostic-ia/PartageQuestionnaire.tsx`, composant client :
`PartageQuestionnaire({ lien, entreprise, avancement, clos }: { lien: string; entreprise: string; avancement: Avancement; clos: boolean })`.
- Le lien dans un champ en lecture seule avec un bouton « Copier le lien » (`navigator.clipboard.writeText`, libellé « Copié » pendant 2 s, dans un `try/catch`).
- Un QR code : `<QRCodeSVG value={lien} size={180} />` depuis `qrcode.react`, avec la légende « À afficher ou à imprimer ».
- « Message à transférer à vos équipes » : `messageDiffusion(entreprise, lien)` dans une zone de texte en lecture seule et un bouton « Copier le message » ; en dessous, repliée dans un `<details>`, « Message de relance » avec `messageRelance(lien)` et son bouton de copie.
- « Réponses reçues : {avancement.total} » puis un tableau accessible (`<table>` avec `<caption className="sr-only">`) : département, réponses, effectif visé, taux (`Math.min(100, Math.round(100 * reponses / effectif))` %). Si `avancement.autres > 0`, une dernière ligne « Autres services ».
- Si `clos` : bandeau « Ce questionnaire est clos : le lien n'accepte plus de réponses. » et les blocs lien, QR code et messages sont masqués.

- [ ] **Step 2 : suivi du gérant**

`SuiviDemande` reçoit une prop facultative `partage?: { lien: string; avancement: Avancement }`. Pour les statuts `publie` et `clos`, il affiche le titre « Votre questionnaire est en ligne » (ou « Votre questionnaire est clos ») et `<PartageQuestionnaire … clos={diagnostic.statut === 'clos'} />` à la place de l'écran « en préparation ». Les statuts `demande`, `generation`, `a_valider` et `refuse` gardent leur affichage actuel.

Dans `src/app/entreprise/diagnostic/page.tsx` :
- quand la dernière demande est `publie` ou `clos` et porte un `code` : calculer `lienQuestionnaire(code)` et `await lireAvancement(admin, demande.id, demande.fiche.departements)` et les passer à `SuiviDemande` ;
- une demande `clos` n'est plus « en attente » : le formulaire de nouvelle demande s'affiche sous le suivi (c'est déjà le cas si `enAttente` ne contient pas `clos` ; vérifier que `SuiviDemande` est bien rendu pour `clos`).

- [ ] **Step 3 : publication dans la fiche admin**

Dans `DiagnosticRelecture.tsx` :
- Nouvelle prop `partage?: { lien: string; avancement: Avancement }`.
- Statut `a_valider` : bouton « Publier le questionnaire », activé seulement si `defauts.length === 0` **et** si le catalogue affiché est identique à `diagnostic.config` (comparer `JSON.stringify`). Sinon, texte d'aide : « Enregistrez vos corrections avant de publier. » ou « Corrigez les points signalés avant de publier. ». Le clic appelle `publierDiagnostic(diagnostic.id)` ; si `notifie.email` ou `notifie.whatsapp` est faux, afficher après le rafraîchissement « Questionnaire publié. Le message au gérant n'est pas parti par {e-mail | WhatsApp | e-mail ni WhatsApp} : transmettez-lui le lien. » (garder ce message dans un état qui survit au `key` : le stocker dans `sessionStorage` sous `diag-notif:<id>` et le relire au montage, puis l'effacer).
- Statuts `publie` et `clos` : afficher `<PartageQuestionnaire … />` ; pour `publie`, un bouton « Clore le questionnaire » qui demande confirmation (`window.confirm('Clore ce questionnaire ? Le lien n’acceptera plus de réponses.')`) puis appelle `cloreDiagnostic`.
- Le catalogue reste visible en lecture seule pour `publie` et `clos` (c'est déjà le comportement de `modifiable`).

Dans la page admin `[id]/page.tsx` : pour `publie` et `clos`, calculer `lienQuestionnaire(d.code)` et `lireAvancement(...)` et les passer en prop `partage`.

- [ ] **Step 4 : vérifier**

Run: `npx tsc --noEmit` ; `npx eslint` sur les fichiers touchés ; `npx vitest run` → tout vert.
À l'écran : mêmes limites que la tâche 7 (pas de base migrée). Le dire dans le compte rendu.

- [ ] **Step 5 : commit**

```bash
git add src/components src/app
git commit -m "feat(builder): publish from the admin screen and share the link with teams

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 9 : Relecture, PR

- [ ] **Step 1 :** relecture indépendante du diff `feature/diagnostic-ia-entreprise..HEAD`, spécification en main ; points à faire examiner en priorité : la route publique (validation, limites, données stockées), l'absence de donnée personnelle dans `contenu`, ce que `lireQuestionnairePublic` envoie au navigateur, la course à la publication, l'accessibilité des écrans. Corriger les défauts confirmés.
- [ ] **Step 2 :** `npx tsc --noEmit && npx vitest run` propres.
- [ ] **Step 3 :** après accord de l'utilisateur, pousser `feature/diagnostic-ia-lot2` et ouvrir la PR. Tant que la PR 78 n'est pas fusionnée, la base de la PR est `feature/diagnostic-ia-entreprise` ; sinon `main`. Corps en français (Contexte / Changements / Tests effectués / Risques), terminé par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Rappeler : aucune migration nouvelle ; la migration du lot 1 doit être appliquée avant toute fusion.

---

## Relecture du plan face à la spécification

| Spécification | Tâche |
|---|---|
| § 3.1 étape 5 : lien, QR code, message prêt à transférer, taux de réponse | 5, 8 |
| § 3.3 publier, clore | 5, 8 |
| § 3.4 six écrans, reprise, envoi retenté | 6, 7 |
| § 4 états `publie`, `clos` | 5 |
| § 6.1 envoi : statut, 30 Ko, Zod, recalcul, débit, doublons, tâche libre, « Autre », incohérence | 2, 3, 4 |
| § 6.2 barèmes identiques navigateur et serveur | 2, 6 (même module `baremes.ts`) |
| § 2 anonymat : ni nom ni e-mail | 2 (champs inconnus écartés, testé), 7 (ni mots-clés ni contact envoyés au navigateur) |
| § 6.3 synthèse direction, § 7 propositions, exports, liste brute admin | lot 3 |

Écarts assumés :
- Le gérant voit, dès ce lot, le **nombre** de réponses par département (taux de réponse), y compris sous 3 répondants : c'est un compte, pas un contenu. Le seuil de 3 s'appliquera à la synthèse (lot 3).
- Pour le département « Autre », l'employé ne voit que les tâches universelles et ajoute les siennes en tâches libres ; le filtrage par famille de métier de la spécification demanderait de garder la famille de chaque tâche dans le catalogue, ce que le lot 1 ne fait pas.
- Pas de relance ni de clôture automatiques : le message de relance est fourni, l'envoi reste manuel (spécification § 12).
