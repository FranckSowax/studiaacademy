# Espace formateur, lot 1 : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Faire de `/professeur` l'espace des formateurs désignés : vue d'ensemble avec indicateurs, sessions et résultats, participants, ressources, notifications de session ; QCM et Kahoot retirés du menu sans rien supprimer.

**Architecture:** Un module d'accès décide côté serveur ce que le compte voit. Des règles pures calculent appartenance, indicateurs et regroupements à partir de deux tables existantes (`live_sessions_attributions`, `live_sessions_suivi`). Les notifications réutilisent la table `notifications`. Les pages sont des composants serveur ; seules la cloche et la recherche sont côté client. Aucune migration.

**Tech Stack:** Next.js 16 (App Router), Supabase, TypeScript strict, Vitest 3, Tailwind, lucide-react.

**Spécification :** `docs/superpowers/specs/2026-11-30-espace-formateur-lot1-design.md`

---

## À savoir avant de commencer

- **Dépôt** `/Users/user/Downloads/studiaacademy-main`, branche `feature/espace-formateur` (déjà créée). Pas d'`origin` : pousser par `git push https://github.com/FranckSowax/studiaacademy.git <branche>`. Ne jamais fusionner : la fusion déploie en production.
- **Commandes** : `npx vitest run <chemin>`, `npx tsc --noEmit -p .` (ignorer `.next/`), `npx eslint <chemins>`.
- **Lint** : pas d'appel impur (`Date.now()`, `new Date()` sans argument) dans le corps d'un composant ; le faire dans la page serveur asynchrone ou dans une fonction de `src/lib`. Pas de `setState` synchrone dans un effet.
- **Style** : guillemets simples, sans point-virgule ; textes et commentaires en français ; JSDoc avec `@example` sur les exports publics ; commentaires `// WHY:` pour les choix non évidents.
- **Pas de base locale** : rien ne se vérifie à l'écran sur ce poste. Le dire dans le compte rendu, ne pas démarrer de base ni de serveur.
- **Commits** : Conventional Commits en anglais, terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

**Existant à connaître**

- `src/lib/studia-live/formateur.ts` : `ficheFormateur(admin, compte)` rend `{ user_id, role, is_active }` de la fiche collaborateur du compte (fiche liée, sinon fiche de son e-mail confirmé encore libre) ; `estFicheFormateurActive(fiche)`.
- `src/lib/studia-live/etat.ts` : `estFormateurDesigne()`, `peutOuvrirStudiaLive()`.
- `src/lib/studia-live/attributions.ts` : table `live_sessions_attributions`, type `Attribution` (`live_session_id, code, titre, formation_label, date_formation, statut_live, collaborator_id, attribue_le`) ; `lireMesSessions()` (remplacée par ce lot).
- `src/lib/studia-live/attribution-regles.ts` : `repartirMesSessions(sessions, aujourdhui)`, `StatutSessionLive`.
- `src/lib/studia-live/suivi.ts` : table `live_sessions_suivi` (`live_session_id, code, titre, formation_label, date_formation, resume jsonb, donnees jsonb, synchronise_le, supprimee_live_le`) ; `TABLE_ABSENTE` (codes d'une table manquante).
- `src/lib/studia-live/pilotage.ts` : types `SessionLiveResume` (`nb_participants, reussite_moy, participation_moy, satisfaction, indice`), `DonneesSessionLive` (`session`, `formateur: { email, nom } | null`, `indicateurs: IndicateursLive`, `activites: ActiviteLive[]`, `participants: ParticipantLive[]`).
- `src/lib/studia-live/suivi-regles.ts` : mises en forme `pct`, `entier`, `noteSur(v, 5)`, `jourLong`, `jourCourt`, `RECOMMANDATION_LABELS`.
- `src/app/(professeur)/actions.ts` : `getTeacherProfile()`, `activateTeacherMode()`.
- `src/components/teacher/TeacherSidebar.tsx`, `TeacherLayoutShell.tsx` : menu et habillage actuels.
- `src/app/(dashboard)/dashboard/page.tsx` lignes 168–190 : modèle des tuiles d'indicateurs à reprendre.
- Table `notifications` : `id, user_id, type ('info'|'success'|'warning'|'error'), title, message, link, is_read, created_at`. Règle d'accès : chacun lit et modifie les siennes. L'insertion pour un autre compte se fait avec le `service_role`.
- `src/app/api/studia-live/jobs/sync/route.ts` : tâche planifiée nocturne.

## Fichiers

| Fichier | Action |
|---|---|
| `src/lib/formateur/acces-regles.ts` (+ test) | créer |
| `src/lib/formateur/acces.ts` | créer |
| `src/lib/formateur/sessions-regles.ts` (+ test) | créer |
| `src/lib/formateur/sessions.ts` | créer |
| `src/lib/formateur/notifications-regles.ts` (+ test) | créer |
| `src/lib/formateur/notifications.ts` | créer |
| `src/lib/formateur/notifications-actions.ts` | créer |
| `src/lib/studia-live/attribution-actions.ts` | modifier |
| `src/app/api/studia-live/jobs/sync/route.ts` | modifier |
| `src/components/teacher/TeacherSidebar.tsx`, `TeacherLayoutShell.tsx` | modifier |
| `src/app/(professeur)/layout.tsx` | modifier |
| `src/app/(professeur)/actions.ts` | modifier |
| `src/app/(professeur)/professeur/page.tsx` | réécrire |
| `src/app/(professeur)/professeur/{qcm,kahoot}/**/page.tsx` | redirections |
| `src/app/(professeur)/professeur/sessions/page.tsx`, `sessions/[id]/page.tsx` | créer |
| `src/app/(professeur)/professeur/participants/page.tsx` | créer |
| `src/app/(professeur)/professeur/ressources/page.tsx` | créer |
| `src/app/(professeur)/professeur/notifications/page.tsx` | créer |
| `src/components/formateur/*.tsx` | créer |
| `src/components/studia-live/CarteMesSessions.tsx`, `lireMesSessions` | retirer (remplacés) |

---

### Task 1 : Qui est le compte

**Files:**
- Create: `src/lib/formateur/acces-regles.ts`, `src/lib/formateur/acces-regles.test.ts`, `src/lib/formateur/acces.ts`

- [ ] **Step 1 : Écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import { menuFormateur, situationAcces } from './acces-regles'

describe('situation d’accès', () => {
  it('formateur désigné : espace complet', () => {
    expect(situationAcces({ formateur: true, ancienProfesseur: false })).toBe('formateur')
  })
  it('ancien mode professeur sans être formateur : outils scolaires seuls', () => {
    expect(situationAcces({ formateur: false, ancienProfesseur: true })).toBe('outils_scolaires')
  })
  it('les deux : espace complet (les outils scolaires s’ajoutent au menu)', () => {
    expect(situationAcces({ formateur: true, ancienProfesseur: true })).toBe('formateur')
  })
  it('ni l’un ni l’autre : refusé', () => {
    expect(situationAcces({ formateur: false, ancienProfesseur: false })).toBe('refuse')
  })
})

describe('menu', () => {
  const chemins = (m: ReturnType<typeof menuFormateur>) => m.principal.map((e) => e.href)

  it('formateur : cinq entrées, sans QCM ni Kahoot ni outils IA', () => {
    const menu = menuFormateur({ formateur: true, ancienProfesseur: false })
    expect(chemins(menu)).toEqual([
      '/professeur',
      '/professeur/sessions',
      '/professeur/participants',
      '/professeur/ressources',
      '/professeur/notifications',
    ])
    expect(menu.scolaire).toEqual([])
  })
  it('ancien professeur seul : pas de module formateur, ses deux outils', () => {
    const menu = menuFormateur({ formateur: false, ancienProfesseur: true })
    expect(chemins(menu)).toEqual(['/professeur'])
    expect(menu.scolaire.map((e) => e.href)).toEqual(['/professeur/correction', '/professeur/classes'])
  })
  it('jamais de QCM ni de Kahoot', () => {
    const menu = menuFormateur({ formateur: true, ancienProfesseur: true })
    const tous = [...menu.principal, ...menu.scolaire].map((e) => e.href).join(' ')
    expect(tous).not.toMatch(/qcm|kahoot|outils/)
  })
})
```

- [ ] **Step 2 : Lancer, il doit échouer**

Run: `npx vitest run src/lib/formateur/acces-regles.test.ts`
Expected: FAIL — module introuvable.

- [ ] **Step 3 : Écrire les règles**

```ts
// ============================================
// Espace formateur — qui voit quoi (règles pures, sans E/S)
// ============================================

export interface ProfilAcces {
  /** Collaborateur actif au rôle « formateur », désigné par un admin. */
  formateur: boolean
  /** A activé autrefois le mode professeur en libre-service (teacher_profiles). */
  ancienProfesseur: boolean
}

export type SituationAcces = 'formateur' | 'outils_scolaires' | 'refuse'

/**
 * Ce que le compte voit sur /professeur.
 * WHY: le mode professeur en libre-service n'est plus proposé ; il ne donne
 * plus que l'accès aux outils scolaires déjà utilisés, jamais aux modules
 * formateur.
 *
 * @example
 * situationAcces({ formateur: false, ancienProfesseur: true }) // 'outils_scolaires'
 */
export function situationAcces(profil: ProfilAcces): SituationAcces {
  if (profil.formateur) return 'formateur'
  return profil.ancienProfesseur ? 'outils_scolaires' : 'refuse'
}

export type IconeMenu = 'accueil' | 'sessions' | 'participants' | 'ressources' | 'notifications' | 'correction' | 'classes'

export interface EntreeMenu {
  href: string
  label: string
  icone: IconeMenu
}

const ACCUEIL: EntreeMenu = { href: '/professeur', label: 'Vue d’ensemble', icone: 'accueil' }

const MODULES_FORMATEUR: EntreeMenu[] = [
  { href: '/professeur/sessions', label: 'Mes sessions', icone: 'sessions' },
  { href: '/professeur/participants', label: 'Mes participants', icone: 'participants' },
  { href: '/professeur/ressources', label: 'Ressources', icone: 'ressources' },
  { href: '/professeur/notifications', label: 'Notifications', icone: 'notifications' },
]

const OUTILS_SCOLAIRES: EntreeMenu[] = [
  { href: '/professeur/correction', label: 'Correction de copies', icone: 'correction' },
  { href: '/professeur/classes', label: 'Mes classes', icone: 'classes' },
]

/** Entrées du menu latéral : modules formateur, et rubrique « Outils scolaires ». */
export function menuFormateur(profil: ProfilAcces): { principal: EntreeMenu[]; scolaire: EntreeMenu[] } {
  return {
    principal: profil.formateur ? [ACCUEIL, ...MODULES_FORMATEUR] : [ACCUEIL],
    scolaire: profil.ancienProfesseur ? OUTILS_SCOLAIRES : [],
  }
}
```

- [ ] **Step 4 : Relancer**

Run: `npx vitest run src/lib/formateur/acces-regles.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5 : Écrire `acces.ts`**

```ts
// ============================================
// Espace formateur — accès du compte connecté (serveur uniquement)
// ============================================

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { ProfilAcces } from './acces-regles'

export interface FicheDuFormateur {
  collaboratorId: string
  nom: string
  /** Adresse de la fiche, en minuscules ; relie le formateur aux sessions qu'il a animées. */
  email: string | null
}

export interface AccesFormateur extends ProfilAcces {
  userId: string
  fiche: FicheDuFormateur | null
}

/**
 * Accès du compte connecté à l'espace formateur, ou null s'il n'est pas
 * connecté. Mis en cache pour la durée de la requête : le layout et la page
 * l'appellent tous deux.
 *
 * WHY: la fiche liée au compte l'emporte ; si elle existe mais n'est pas une
 * fiche formateur active, on ne retombe PAS sur la recherche par e-mail
 * (même règle que `ficheFormateur`, src/lib/studia-live/formateur.ts).
 *
 * @example
 * const acces = await lireAccesFormateur()
 * if (!acces?.formateur) notFound()
 */
export const lireAccesFormateur = cache(async (): Promise<AccesFormateur | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const admin = createAdminClient()
  const colonnes = 'id, full_name, email, role, is_active'
  const [liee, profilProf] = await Promise.all([
    admin.from('collaborators').select(colonnes).eq('user_id', user.id).maybeSingle(),
    admin.from('teacher_profiles').select('user_id').eq('user_id', user.id).maybeSingle(),
  ])

  let ligne = liee.data
  if (!ligne && !liee.error) {
    const email = user.email?.trim().toLowerCase()
    if (email && user.email_confirmed_at) {
      const parEmail = await admin.from('collaborators').select(colonnes).eq('email', email).is('user_id', null).maybeSingle()
      ligne = parEmail.data
    }
  }
  const estFormateur = Boolean(ligne && ligne.role === 'formateur' && ligne.is_active === true)

  return {
    userId: user.id,
    formateur: estFormateur,
    ancienProfesseur: Boolean(profilProf.data),
    fiche:
      estFormateur && ligne
        ? {
            collaboratorId: ligne.id as string,
            nom: ligne.full_name as string,
            email: ((ligne.email as string | null) ?? '').trim().toLowerCase() || null,
          }
        : null,
  }
})
```

- [ ] **Step 6 : Typage et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/formateur`
Expected: aucune erreur.

```bash
git add src/lib/formateur/acces-regles.ts src/lib/formateur/acces-regles.test.ts src/lib/formateur/acces.ts
git commit -m "feat(formateur): decide what an account sees in the trainer space"
```

---

### Task 2 : Règles des sessions, indicateurs et participants

**Files:**
- Create: `src/lib/formateur/sessions-regles.ts`, `src/lib/formateur/sessions-regles.test.ts`

- [ ] **Step 1 : Écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import {
  calculerIndicateurs,
  estAnimeePar,
  moyennePonderee,
  participantsPublics,
  regrouperParticipants,
  versSessionAnimee,
  type SessionAnimee,
} from './sessions-regles'

const animee = (over: Partial<SessionAnimee> = {}): SessionAnimee => ({
  id: 's1',
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation: 'IA au travail',
  date: '2026-11-20',
  participants: 10,
  reussite: 70,
  participation: 80,
  satisfaction: 4,
  indice: 72,
  ...over,
})

describe('appartenance d’une session clôturée', () => {
  it('à celui qui l’a animée, sans tenir compte de la casse ni des espaces', () => {
    expect(estAnimeePar(' Awa@Exemple.test ', 'awa@exemple.test')).toBe(true)
  })
  it('pas à un autre, ni sans adresse de part ou d’autre', () => {
    expect(estAnimeePar('autre@exemple.test', 'awa@exemple.test')).toBe(false)
    expect(estAnimeePar(null, 'awa@exemple.test')).toBe(false)
    expect(estAnimeePar('awa@exemple.test', null)).toBe(false)
    expect(estAnimeePar('', '')).toBe(false)
  })
})

describe('lecture d’une ligne de suivi', () => {
  it('reprend le résumé de Studia Live', () => {
    expect(
      versSessionAnimee({
        live_session_id: 's1',
        code: 'NXUPU9',
        titre: 'IA pour les managers',
        formation_label: 'IA au travail',
        date_formation: '2026-11-20',
        resume: { nb_participants: 10, reussite_moy: 70, participation_moy: 80, satisfaction: 4, indice: 72 },
      }),
    ).toEqual(animee())
  })
  it('valeurs absentes ou non numériques : null', () => {
    const s = versSessionAnimee({
      live_session_id: 's2',
      code: 'X',
      titre: 'T',
      formation_label: null,
      date_formation: null,
      resume: { reussite_moy: 'abc' as unknown as number },
    })
    expect(s).toMatchObject({ participants: null, reussite: null, satisfaction: null, formation: null, date: null })
  })
})

describe('moyenne pondérée', () => {
  it('pondère par le nombre de participants', () => {
    expect(moyennePonderee([{ valeur: 100, poids: 30 }, { valeur: 40, poids: 10 }])).toBe(85)
  })
  it('ignore les valeurs manquantes ; sans poids, chaque session compte pour un', () => {
    expect(moyennePonderee([{ valeur: 80, poids: null }, { valeur: null, poids: 50 }, { valeur: 60, poids: null }])).toBe(70)
  })
  it('aucune donnée : null, jamais 0', () => {
    expect(moyennePonderee([])).toBeNull()
    expect(moyennePonderee([{ valeur: null, poids: 10 }])).toBeNull()
  })
})

describe('indicateurs', () => {
  it('compte, somme et moyennes pondérées', () => {
    const i = calculerIndicateurs(2, [
      animee({ participants: 30, reussite: 100, participation: 90, satisfaction: 5 }),
      animee({ id: 's2', participants: 10, reussite: 40, participation: 50, satisfaction: 3 }),
    ])
    expect(i).toEqual({ aVenir: 2, animees: 2, participants: 40, reussite: 85, participation: 80, satisfaction: 4.5 })
  })
  it('sans session : zéros pour les comptes, null pour les moyennes', () => {
    expect(calculerIndicateurs(0, [])).toEqual({
      aVenir: 0,
      animees: 0,
      participants: 0,
      reussite: null,
      participation: null,
      satisfaction: null,
    })
  })
})

describe('participants', () => {
  const sessions = [
    {
      titre: 'Session A',
      date: '2026-11-01',
      participants: [
        { prenom: 'Awa', email: 'awa@exemple.test', reussite: 60, participation: 80, rang: 2 },
        { prenom: 'Paul', email: null, reussite: 40, participation: 50, rang: 3 },
      ],
    },
    {
      titre: 'Session B',
      date: '2026-11-20',
      participants: [
        { prenom: 'Awa N.', email: 'AWA@exemple.test', reussite: 80, participation: 90, rang: 1 },
        { prenom: 'Paul', email: null, reussite: null, participation: null, rang: null },
      ],
    },
  ]

  it('regroupe une même personne par son adresse, sans la rendre', () => {
    const r = regrouperParticipants(sessions)
    const awa = r.find((p) => p.prenom === 'Awa N.')
    expect(awa).toMatchObject({ sessions: 2, reussite: 70, derniere: { titre: 'Session B', date: '2026-11-20' } })
    expect(JSON.stringify(r)).not.toMatch(/@/)
  })
  it('sans adresse, chaque participation compte pour une personne', () => {
    expect(regrouperParticipants(sessions).filter((p) => p.prenom === 'Paul')).toHaveLength(2)
  })
  it('trie par dernière session, la plus récente d’abord', () => {
    expect(regrouperParticipants(sessions)[0].derniere.date).toBe('2026-11-20')
  })
  it('liste d’une session : sans adresse, triée par rang', () => {
    const p = participantsPublics(sessions[0].participants)
    expect(p).toEqual([
      { prenom: 'Awa', reussite: 60, participation: 80, rang: 2 },
      { prenom: 'Paul', reussite: 40, participation: 50, rang: 3 },
    ])
    expect(JSON.stringify(p)).not.toMatch(/@|email/)
  })
})
```

- [ ] **Step 2 : Lancer, il doit échouer**

Run: `npx vitest run src/lib/formateur/sessions-regles.test.ts`
Expected: FAIL — module introuvable.

- [ ] **Step 3 : Écrire le module**

```ts
// ============================================
// Espace formateur — sessions, indicateurs, participants (règles pures)
// ============================================
// Appartenance d'une session clôturée, lecture du résumé reçu de Studia Live,
// indicateurs de la vue d'ensemble, regroupement des participants.

const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const adresse = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '')

/**
 * Une session clôturée appartient à celui qui l'a animée, d'après Studia Live.
 *
 * @example
 * estAnimeePar('Awa@Exemple.test', 'awa@exemple.test') // true
 */
export function estAnimeePar(emailAnimateur: unknown, emailFormateur: string | null): boolean {
  const a = adresse(emailAnimateur)
  return a !== '' && a === adresse(emailFormateur)
}

export interface SessionAnimee {
  id: string
  code: string
  titre: string
  formation: string | null
  date: string | null
  participants: number | null
  /** Pourcentages (0–100). */
  reussite: number | null
  participation: number | null
  /** Note sur 5. */
  satisfaction: number | null
  indice: number | null
}

/** Une ligne de `live_sessions_suivi`, ramenée à ce que l'espace affiche. */
export function versSessionAnimee(ligne: {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  resume: Record<string, unknown> | null
}): SessionAnimee {
  const r = ligne.resume ?? {}
  return {
    id: ligne.live_session_id,
    code: ligne.code,
    titre: ligne.titre,
    formation: ligne.formation_label,
    date: ligne.date_formation,
    participants: nombre(r.nb_participants),
    reussite: nombre(r.reussite_moy),
    participation: nombre(r.participation_moy),
    satisfaction: nombre(r.satisfaction),
    indice: nombre(r.indice),
  }
}

/**
 * Moyenne pondérée, arrondie à une décimale ; null sans aucune valeur.
 * WHY: une session de 30 personnes pèse plus qu'une de 5. Si aucun poids
 * n'est connu, chaque valeur compte pour un.
 */
export function moyennePonderee(valeurs: { valeur: number | null; poids: number | null }[]): number | null {
  const utiles = valeurs.filter((v): v is { valeur: number; poids: number | null } => v.valeur !== null)
  if (utiles.length === 0) return null
  const avecPoids = utiles.some((v) => (v.poids ?? 0) > 0)
  let somme = 0
  let total = 0
  for (const v of utiles) {
    const poids = avecPoids ? Math.max(v.poids ?? 0, 0) : 1
    somme += v.valeur * poids
    total += poids
  }
  return total === 0 ? null : Math.round((somme / total) * 10) / 10
}

export interface IndicateursFormateur {
  aVenir: number
  animees: number
  participants: number
  reussite: number | null
  participation: number | null
  satisfaction: number | null
}

export function calculerIndicateurs(aVenir: number, animees: SessionAnimee[]): IndicateursFormateur {
  const moyenne = (lire: (s: SessionAnimee) => number | null) =>
    moyennePonderee(animees.map((s) => ({ valeur: lire(s), poids: s.participants })))
  return {
    aVenir,
    animees: animees.length,
    participants: animees.reduce((n, s) => n + (s.participants ?? 0), 0),
    reussite: moyenne((s) => s.reussite),
    participation: moyenne((s) => s.participation),
    satisfaction: moyenne((s) => s.satisfaction),
  }
}

/** Un participant tel que le serveur le lit dans le détail d'une session. */
export interface ParticipantBrut {
  prenom: string | null
  email: string | null
  reussite: number | null
  participation: number | null
  rang: number | null
}

/** Ce que le navigateur du formateur reçoit : jamais d'adresse e-mail. */
export interface ParticipantPublic {
  prenom: string
  reussite: number | null
  participation: number | null
  rang: number | null
}

/** Participants d'une session, sans adresse, du premier au dernier rang. */
export function participantsPublics(participants: ParticipantBrut[]): ParticipantPublic[] {
  return participants
    .map((p) => ({ prenom: p.prenom?.trim() || 'Participant', reussite: p.reussite, participation: p.participation, rang: p.rang }))
    .sort((a, b) => (a.rang ?? Number.MAX_SAFE_INTEGER) - (b.rang ?? Number.MAX_SAFE_INTEGER))
}

export interface ParticipantFormateur {
  /** Clé d'affichage, sans donnée personnelle. */
  cle: string
  prenom: string
  sessions: number
  reussite: number | null
  derniere: { titre: string; date: string | null }
}

/**
 * Personnes formées au fil des sessions.
 * WHY: l'adresse e-mail sert seulement ici, côté serveur, à reconnaître une
 * même personne d'une session à l'autre ; elle n'est pas dans le résultat.
 * Sans adresse, chaque participation compte pour une personne.
 */
export function regrouperParticipants(
  sessions: { titre: string; date: string | null; participants: ParticipantBrut[] }[],
): ParticipantFormateur[] {
  const groupes = new Map<string, { prenom: string; reussites: number[]; sessions: number; derniere: { titre: string; date: string | null } }>()
  let anonymes = 0
  const chronologique = [...sessions].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  for (const s of chronologique) {
    for (const p of s.participants) {
      const email = adresse(p.email)
      const cle = email || `sans-adresse-${anonymes++}`
      const groupe = groupes.get(cle) ?? { prenom: '', reussites: [], sessions: 0, derniere: { titre: s.titre, date: s.date } }
      // Les sessions sont lues dans l'ordre : le dernier prénom et la dernière session l'emportent.
      groupe.prenom = p.prenom?.trim() || groupe.prenom || 'Participant'
      groupe.sessions += 1
      groupe.derniere = { titre: s.titre, date: s.date }
      if (p.reussite !== null) groupe.reussites.push(p.reussite)
      groupes.set(cle, groupe)
    }
  }
  return [...groupes.values()]
    .map((g, i) => ({
      cle: `p${i}`,
      prenom: g.prenom,
      sessions: g.sessions,
      reussite: g.reussites.length ? Math.round((g.reussites.reduce((a, b) => a + b, 0) / g.reussites.length) * 10) / 10 : null,
      derniere: g.derniere,
    }))
    .sort((a, b) => (b.derniere.date ?? '').localeCompare(a.derniere.date ?? ''))
}
```

- [ ] **Step 4 : Relancer**

Run: `npx vitest run src/lib/formateur/sessions-regles.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5 : Commit**

```bash
git add src/lib/formateur/sessions-regles.ts src/lib/formateur/sessions-regles.test.ts
git commit -m "feat(formateur): add pure rules for sessions, indicators and participants"
```

---

### Task 3 : Lecture des sessions

**Files:**
- Create: `src/lib/formateur/sessions.ts`

- [ ] **Step 1 : Écrire le module**

```ts
// ============================================
// Espace formateur — lecture des sessions (serveur uniquement)
// ============================================
// Sessions à venir (attributions du chantier 2) et sessions animées (suivi
// rapatrié de Studia Live). Lecture avec le service_role : l'appelant passe la
// fiche du formateur, lue par `lireAccesFormateur`.

import { createAdminClient } from '@/lib/supabase/admin'
import { repartirMesSessions, type StatutSessionLive } from '@/lib/studia-live/attribution-regles'
import type { ActiviteLive, DonneesSessionLive, IndicateursLive } from '@/lib/studia-live/pilotage'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import type { FicheDuFormateur } from './acces'
import {
  estAnimeePar,
  participantsPublics,
  regrouperParticipants,
  versSessionAnimee,
  type ParticipantBrut,
  type ParticipantFormateur,
  type ParticipantPublic,
  type SessionAnimee,
} from './sessions-regles'

/** Plafond de sessions animées lues pour un formateur. */
const MAX_ANIMEES = 300

export interface SessionAVenir {
  id: string
  code: string
  titre: string
  formation: string | null
  date: string | null
  enCours: boolean
}

/** Date du jour à Libreville, au format AAAA-MM-JJ. */
export function aujourdhuiLibreville(maintenant: Date = new Date()): string {
  return maintenant.toLocaleDateString('en-CA', { timeZone: 'Africa/Libreville' })
}

/** Sessions attribuées au formateur, non clôturées et dont la date n'est pas passée. */
export async function lireSessionsAVenir(fiche: FicheDuFormateur, aujourdhui: string): Promise<SessionAVenir[]> {
  const { data } = await createAdminClient()
    .from('live_sessions_attributions')
    .select('live_session_id, code, titre, formation_label, date_formation, statut_live')
    .eq('collaborator_id', fiche.collaboratorId)
  const lignes = (data ?? []) as {
    live_session_id: string
    code: string
    titre: string
    formation_label: string | null
    date_formation: string | null
    statut_live: StatutSessionLive
  }[]
  return repartirMesSessions(lignes, aujourdhui).aVenir.map((l) => ({
    id: l.live_session_id,
    code: l.code,
    titre: l.titre,
    formation: l.formation_label,
    date: l.date_formation,
    enCours: l.statut_live === 'en_cours',
  }))
}

interface LigneSuiviFormateur {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  resume: Record<string, unknown> | null
  donnees: DonneesSessionLive | null
}

const COLONNES = 'live_session_id, code, titre, formation_label, date_formation, resume, donnees'

/**
 * Lignes de suivi des sessions que ce formateur a animées. `indisponible`
 * est vrai si la table de suivi manque ou ne répond pas.
 *
 * WHY: le filtre porte sur l'animateur enregistré par Studia Live
 * (donnees.formateur.email), puis il est revérifié ici sans tenir compte de
 * la casse — la base peut contenir une adresse saisie avec des majuscules.
 */
async function lireLignes(fiche: FicheDuFormateur): Promise<{ lignes: LigneSuiviFormateur[]; indisponible: boolean }> {
  if (!fiche.email) return { lignes: [], indisponible: false }
  const { data, error } = await createAdminClient()
    .from('live_sessions_suivi')
    .select(COLONNES)
    .ilike('donnees->formateur->>email', fiche.email.replace(/[%_\\]/g, '\\$&'))
    .is('supprimee_live_le', null)
    .order('date_formation', { ascending: false, nullsFirst: false })
    .limit(MAX_ANIMEES)
  if (error) {
    if (!TABLE_ABSENTE.has(error.code ?? '')) console.error(`[formateur] lecture du suivi impossible: ${error.code ?? ''}`)
    return { lignes: [], indisponible: true }
  }
  const lignes = ((data ?? []) as unknown as LigneSuiviFormateur[]).filter((l) => estAnimeePar(l.donnees?.formateur?.email, fiche.email))
  return { lignes, indisponible: false }
}

const versBruts = (donnees: DonneesSessionLive | null): ParticipantBrut[] =>
  (donnees?.participants ?? []).map((p) => ({
    prenom: p.prenom,
    email: p.email,
    reussite: p.reussite_pct,
    participation: p.participation_pct,
    rang: p.rang,
  }))

/**
 * Sessions clôturées animées par le formateur, de la plus récente à la plus ancienne.
 *
 * @example
 * const { sessions, indisponible } = await lireSessionsAnimees(acces.fiche)
 */
export async function lireSessionsAnimees(fiche: FicheDuFormateur): Promise<{ sessions: SessionAnimee[]; indisponible: boolean }> {
  const { lignes, indisponible } = await lireLignes(fiche)
  return { sessions: lignes.map(versSessionAnimee), indisponible }
}

/** Personnes formées au fil de ses sessions. Aucune adresse e-mail dans le résultat. */
export async function lireParticipants(fiche: FicheDuFormateur): Promise<{ participants: ParticipantFormateur[]; indisponible: boolean }> {
  const { lignes, indisponible } = await lireLignes(fiche)
  return {
    participants: regrouperParticipants(
      lignes.map((l) => ({ titre: l.titre, date: l.date_formation, participants: versBruts(l.donnees) })),
    ),
    indisponible,
  }
}

export interface ResultatsSession {
  session: SessionAnimee
  indicateurs: IndicateursLive | null
  activites: Pick<ActiviteLive, 'id' | 'ordre' | 'type' | 'titre' | 'taux_bonne_reponse' | 'nb_reponses'>[]
  participants: ParticipantPublic[]
}

/**
 * Résultats d'une session clôturée, ou null si ce formateur ne l'a pas animée
 * (l'appelant répond alors 404, même si l'identifiant existe).
 * Ni adresses ni réponses individuelles des participants dans le résultat.
 */
export async function lireResultatsSession(fiche: FicheDuFormateur, sessionId: string): Promise<ResultatsSession | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) return null
  const { data } = await createAdminClient().from('live_sessions_suivi').select(COLONNES).eq('live_session_id', sessionId).maybeSingle()
  const ligne = data as unknown as LigneSuiviFormateur | null
  if (!ligne || !estAnimeePar(ligne.donnees?.formateur?.email, fiche.email)) return null
  return {
    session: versSessionAnimee(ligne),
    indicateurs: ligne.donnees?.indicateurs ?? null,
    activites: (ligne.donnees?.activites ?? []).map((a) => ({
      id: a.id,
      ordre: a.ordre,
      type: a.type,
      titre: a.titre,
      taux_bonne_reponse: a.taux_bonne_reponse,
      nb_reponses: a.nb_reponses,
    })),
    participants: participantsPublics(versBruts(ligne.donnees)),
  }
}
```

- [ ] **Step 2 : Typage et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/formateur`
Expected: aucune erreur. Si le client Supabase n'accepte pas le chemin JSON dans `.ilike(...)` au typage, passer la chaîne telle quelle avec un `as never` local et un commentaire ; ne pas changer le filtre. Si `TABLE_ABSENTE` n'est pas un `Set`, adapter le test d'appartenance à sa forme réelle.

```bash
git add src/lib/formateur/sessions.ts
git commit -m "feat(formateur): read upcoming and delivered sessions for a trainer"
```

---

### Task 4 : Notifications

**Files:**
- Create: `src/lib/formateur/notifications-regles.ts`, `notifications-regles.test.ts`, `notifications.ts`, `notifications-actions.ts`
- Modify: `src/lib/studia-live/attribution-actions.ts`, `src/app/api/studia-live/jobs/sync/route.ts`

- [ ] **Step 1 : Écrire le test des règles**

```ts
import { describe, expect, it } from 'vitest'
import { demainDe, notificationAttribuee, notificationRappel, notificationResultats, notificationRetiree } from './notifications-regles'

const S = '11111111-1111-4111-8111-111111111111'

describe('contenu des notifications', () => {
  it('session attribuée', () => {
    expect(notificationAttribuee({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })).toEqual({
      type: 'info',
      title: 'Une session vous est attribuée',
      message: 'IA managers — 4 décembre 2026 (code NXUPU9)',
      link: '/professeur/sessions',
    })
  })
  it('session retirée', () => {
    expect(notificationRetiree({ id: S, titre: 'IA managers', date: null, code: 'NXUPU9' })).toMatchObject({
      type: 'warning',
      title: 'Une session vous a été retirée',
      message: 'IA managers — date à préciser (code NXUPU9)',
    })
  })
  it('rappel et résultats : un lien propre à la session, pour ne jamais les créer deux fois', () => {
    const rappel = notificationRappel({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })
    const resultats = notificationResultats({ id: S, titre: 'IA managers', date: '2026-12-04', code: 'NXUPU9' })
    expect(rappel.link).toBe(`/professeur/sessions?rappel=${S}`)
    expect(resultats.link).toBe(`/professeur/sessions/${S}`)
    expect(rappel.title).toBe('Rappel : session demain')
    expect(resultats.type).toBe('success')
  })
})

describe('veille d’une session', () => {
  it('rend le lendemain d’une date AAAA-MM-JJ, y compris en fin de mois et d’année', () => {
    expect(demainDe('2026-12-03')).toBe('2026-12-04')
    expect(demainDe('2026-11-30')).toBe('2026-12-01')
    expect(demainDe('2026-12-31')).toBe('2027-01-01')
  })
})
```

- [ ] **Step 2 : Lancer, il doit échouer**

Run: `npx vitest run src/lib/formateur/notifications-regles.test.ts`
Expected: FAIL — module introuvable.

- [ ] **Step 3 : Écrire les règles**

```ts
// ============================================
// Notifications du formateur — contenu (règles pures)
// ============================================

export interface ContenuNotification {
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string
  link: string
}

export interface SessionNotifiee {
  id: string
  titre: string
  date: string | null
  code: string
}

const jour = (iso: string | null) =>
  iso
    ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : 'date à préciser'

const resume = (s: SessionNotifiee) => `${s.titre} — ${jour(s.date)} (code ${s.code})`

export function notificationAttribuee(s: SessionNotifiee): ContenuNotification {
  return { type: 'info', title: 'Une session vous est attribuée', message: resume(s), link: '/professeur/sessions' }
}

export function notificationRetiree(s: SessionNotifiee): ContenuNotification {
  return { type: 'warning', title: 'Une session vous a été retirée', message: resume(s), link: '/professeur/sessions' }
}

/**
 * WHY: le lien porte l'identifiant de la session ; avec le titre, il sert de
 * clé pour ne pas créer deux fois le même rappel si la tâche tourne deux fois.
 */
export function notificationRappel(s: SessionNotifiee): ContenuNotification {
  return { type: 'info', title: 'Rappel : session demain', message: resume(s), link: `/professeur/sessions?rappel=${s.id}` }
}

export function notificationResultats(s: SessionNotifiee): ContenuNotification {
  return { type: 'success', title: 'Résultats disponibles', message: resume(s), link: `/professeur/sessions/${s.id}` }
}

/**
 * Lendemain d'une date AAAA-MM-JJ.
 *
 * @example
 * demainDe('2026-12-31') // '2027-01-01'
 */
export function demainDe(aujourdhui: string): string {
  const d = new Date(`${aujourdhui}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
```

- [ ] **Step 4 : Relancer**

Run: `npx vitest run src/lib/formateur/notifications-regles.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5 : Écrire `notifications.ts`**

```ts
// ============================================
// Notifications du formateur — création et lecture (serveur uniquement)
// ============================================
// Table `notifications` existante. La création pour un autre compte passe par
// le service_role ; la lecture et le marquage par le compte lui-même (RLS).

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { TABLE_ABSENTE } from '@/lib/studia-live/suivi'
import { estAnimeePar } from './sessions-regles'
import { aujourdhuiLibreville } from './sessions'
import {
  demainDe,
  notificationRappel,
  notificationResultats,
  type ContenuNotification,
} from './notifications-regles'

type Admin = ReturnType<typeof createAdminClient>

/** Fenêtre des sessions clôturées pour lesquelles on annonce des résultats. */
const RESULTATS_JOURS = 14

/**
 * Compte du collaborateur, ou null s'il ne s'est jamais connecté.
 * WHY: une notification appartient à un utilisateur ; une fiche sans compte
 * n'en reçoit pas (l'e-mail d'attribution lui parvient toujours).
 */
async function compteDe(admin: Admin, collaboratorId: string): Promise<string | null> {
  const { data } = await admin.from('collaborators').select('user_id').eq('id', collaboratorId).maybeSingle()
  return (data?.user_id as string | null) ?? null
}

/**
 * Crée une notification pour un compte. `unique` : ne rien créer s'il en
 * existe déjà une de même titre et de même lien pour ce compte.
 * Ne lève jamais : l'échec d'une notification ne doit pas faire échouer
 * l'action qui la déclenche. Retourne true si une notification a été créée.
 */
export async function creerNotification(
  admin: Admin,
  userId: string,
  contenu: ContenuNotification,
  options: { unique?: boolean } = {},
): Promise<boolean> {
  try {
    if (options.unique) {
      const { data } = await admin
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('title', contenu.title)
        .eq('link', contenu.link)
        .limit(1)
      if (data && data.length > 0) return false
    }
    const { error } = await admin.from('notifications').insert({ user_id: userId, ...contenu })
    if (error) console.error(`[notifications] création impossible: ${error.code ?? ''}`)
    return !error
  } catch {
    console.error('[notifications] création impossible')
    return false
  }
}

/** Notifie un collaborateur, s'il a un compte. */
export async function notifierCollaborateur(admin: Admin, collaboratorId: string, contenu: ContenuNotification): Promise<boolean> {
  const userId = await compteDe(admin, collaboratorId)
  return userId ? creerNotification(admin, userId, contenu) : false
}

export interface BilanNotifications {
  rappels: number
  resultats: number
}

/**
 * Notifications envoyées par la tâche nocturne : rappel la veille d'une
 * session attribuée, et résultats disponibles pour une session clôturée
 * récemment. Chacune n'est créée qu'une fois.
 *
 * @example
 * const bilan = await notifierFormateurs(createAdminClient())
 */
export async function notifierFormateurs(admin: Admin, maintenant: Date = new Date()): Promise<BilanNotifications> {
  const bilan: BilanNotifications = { rappels: 0, resultats: 0 }
  const aujourdhui = aujourdhuiLibreville(maintenant)

  // 1. Rappels : sessions attribuées dont la date est demain, pas encore clôturées.
  const { data: demain } = await admin
    .from('live_sessions_attributions')
    .select('live_session_id, code, titre, date_formation, collaborator_id')
    .eq('date_formation', demainDe(aujourdhui))
    .neq('statut_live', 'cloturee')
  for (const a of demain ?? []) {
    const userId = await compteDe(admin, a.collaborator_id as string)
    if (!userId) continue
    const contenu = notificationRappel({
      id: a.live_session_id as string,
      titre: a.titre as string,
      date: a.date_formation as string | null,
      code: a.code as string,
    })
    if (await creerNotification(admin, userId, contenu, { unique: true })) bilan.rappels += 1
  }

  // 2. Résultats : sessions clôturées récentes dont le détail est rapatrié.
  const depuis = new Date(maintenant.getTime() - RESULTATS_JOURS * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const suivi = await admin
    .from('live_sessions_suivi')
    .select('live_session_id, code, titre, date_formation, donnees')
    .gte('date_formation', depuis)
    .not('donnees', 'is', null)
  if (suivi.error) {
    if (!TABLE_ABSENTE.has(suivi.error.code ?? '')) console.error(`[notifications] lecture du suivi impossible: ${suivi.error.code ?? ''}`)
    return bilan
  }
  const { data: formateurs } = await admin
    .from('collaborators')
    .select('user_id, email')
    .eq('role', 'formateur')
    .eq('is_active', true)
    .not('user_id', 'is', null)
  for (const s of suivi.data ?? []) {
    const animateur = (s.donnees as { formateur?: { email?: string | null } | null } | null)?.formateur?.email
    const formateur = (formateurs ?? []).find((f) => estAnimeePar(animateur, (f.email as string | null) ?? null))
    if (!formateur?.user_id) continue
    const contenu = notificationResultats({
      id: s.live_session_id as string,
      titre: s.titre as string,
      date: s.date_formation as string | null,
      code: s.code as string,
    })
    if (await creerNotification(admin, formateur.user_id as string, contenu, { unique: true })) bilan.resultats += 1
  }
  return bilan
}

export interface NotificationFormateur {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

/** Les 50 dernières notifications du compte connecté, et le nombre de non lues. */
export async function lireMesNotifications(): Promise<{ notifications: NotificationFormateur[]; nonLues: number }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { notifications: [], nonLues: 0 }
  const [liste, compte] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, type, title, message, link, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false),
  ])
  return { notifications: (liste.data ?? []) as NotificationFormateur[], nonLues: compte.count ?? 0 }
}
```

- [ ] **Step 6 : Écrire les actions de marquage**

`src/lib/formateur/notifications-actions.ts` :

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Marque une notification du compte connecté comme lue.
 * WHY: client du compte, pas service_role — la règle d'accès de la table
 * garantit qu'on ne touche que les siennes ; le filtre user_id le redit.
 */
export async function marquerNotificationLue(id: string): Promise<void> {
  if (!UUID.test(id)) return
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id)
  revalidatePath('/professeur', 'layout')
}

/** Marque toutes les notifications du compte connecté comme lues. */
export async function marquerToutesLues(): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return
  await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false)
  revalidatePath('/professeur', 'layout')
}
```

- [ ] **Step 7 : Notifier à l'attribution**

Dans `src/lib/studia-live/attribution-actions.ts`, lire l'action `attribuerSession`. Juste après l'enregistrement local réussi de l'attribution (appel à `enregistrerAttribution`), et avant les e-mails :

a) Avant d'appeler `enregistrerAttribution`, lire l'ancienne attribution locale de cette session pour connaître l'ancien formateur :

```ts
  const { data: precedente } = await admin
    .from('live_sessions_attributions')
    .select('collaborator_id')
    .eq('live_session_id', sessionId)
    .maybeSingle()
  const ancienCollaborateur = (precedente?.collaborator_id as string | undefined) ?? null
```

b) Après un enregistrement réussi :

```ts
    const notifiee = { id: session.id, titre: session.titre, date: session.date_formation, code: session.code }
    await notifierCollaborateur(admin, collaboratorId, notificationAttribuee(notifiee))
    if (ancienCollaborateur && ancienCollaborateur !== collaboratorId) {
      await notifierCollaborateur(admin, ancienCollaborateur, notificationRetiree(notifiee))
    }
```

c) Imports :

```ts
import { notifierCollaborateur } from '@/lib/formateur/notifications'
import { notificationAttribuee, notificationRetiree } from '@/lib/formateur/notifications-regles'
```

Les noms de variables (`admin`, `session`, `collaboratorId`, `sessionId`) sont ceux de l'action existante ; les reprendre tels qu'ils y sont. Une réattribution au même formateur ne crée qu'une notification « attribuée » ; c'est voulu.

- [ ] **Step 8 : Notifier pendant la tâche nocturne**

Dans `src/app/api/studia-live/jobs/sync/route.ts`, remplacer les deux dernières lignes de `POST` (synchronisation et réponse) par :

```ts
  const admin = createAdminClient()
  const r = await synchroniserSessionsLive(admin)
  // WHY: les rappels de la veille ne dépendent pas de Studia Live — ils partent
  // même si la synchronisation a échoué.
  const notifications = await notifierFormateurs(admin)
  return r.ok
    ? NextResponse.json({ ...r.bilan, notifications })
    : NextResponse.json({ error: r.message, notifications }, { status: 502 })
```

et ajouter `import { notifierFormateurs } from '@/lib/formateur/notifications'`. Le contrôle « Liaison Studia Live non configurée » qui précède reste inchangé.

- [ ] **Step 9 : Vérifier et commit**

Run: `npx vitest run src/lib/formateur src/lib/studia-live 2>&1 | tail -4 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/formateur src/lib/studia-live src/app/api/studia-live`
Expected: tous les tests passent, aucune erreur.

```bash
git add src/lib/formateur/notifications-regles.ts src/lib/formateur/notifications-regles.test.ts src/lib/formateur/notifications.ts src/lib/formateur/notifications-actions.ts src/lib/studia-live/attribution-actions.ts src/app/api/studia-live/jobs/sync/route.ts
git commit -m "feat(formateur): notify trainers about assignments, reminders and results"
```

---

### Task 5 : Menu, habillage, accès, retrait de QCM et Kahoot

**Files:**
- Modify: `src/components/teacher/TeacherSidebar.tsx`, `src/components/teacher/TeacherLayoutShell.tsx`, `src/app/(professeur)/layout.tsx`, `src/app/(professeur)/actions.ts`
- Modify: toutes les `page.tsx` sous `src/app/(professeur)/professeur/qcm/` et `src/app/(professeur)/professeur/kahoot/`

- [ ] **Step 1 : Le layout calcule l'accès et le passe à l'habillage**

`src/app/(professeur)/layout.tsx` devient :

```tsx
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { TeacherLayoutShell } from '@/components/teacher/TeacherLayoutShell'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { menuFormateur } from '@/lib/formateur/acces-regles'
import { lireMesNotifications } from '@/lib/formateur/notifications'

export default async function ProfesseurLayout({ children }: { children: React.ReactNode }) {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')

  const menu = menuFormateur(acces)
  // Le compteur n'est lu que pour un formateur : lui seul a l'entrée Notifications.
  const nonLues = acces.formateur ? (await lireMesNotifications()).nonLues : 0

  return (
    <TeacherLayoutShell menu={menu} nonLues={nonLues}>
      {children}
    </TeacherLayoutShell>
  )
}
```

- [ ] **Step 2 : L'habillage transmet le menu**

Dans `src/components/teacher/TeacherLayoutShell.tsx` : la signature devient

```tsx
export function TeacherLayoutShell({
  children,
  menu,
  nonLues,
}: {
  children: React.ReactNode
  menu: { principal: EntreeMenu[]; scolaire: EntreeMenu[] }
  nonLues: number
}) {
```

avec `import type { EntreeMenu } from '@/lib/formateur/acces-regles'`, et les deux `<TeacherSidebar … />` reçoivent `menu={menu} nonLues={nonLues}` en plus de leurs propriétés actuelles. Rien d'autre ne change.

- [ ] **Step 3 : Le menu latéral**

Dans `src/components/teacher/TeacherSidebar.tsx` :

a) Supprimer la constante `menuItems` et les imports d'icônes devenus inutiles (`ListChecks`, `Trophy`, `Sparkles`). Importer `Bell`, `CalendarDays`, `Library` de `lucide-react` (garder `LayoutDashboard`, `FileCheck`, `Users`, `GraduationCap`, `ArrowLeft`) et `import type { EntreeMenu, IconeMenu } from '@/lib/formateur/acces-regles'`.

b) Ajouter la table des icônes sous les imports :

```tsx
const ICONES: Record<IconeMenu, typeof LayoutDashboard> = {
  accueil: LayoutDashboard,
  sessions: CalendarDays,
  participants: Users,
  ressources: Library,
  notifications: Bell,
  correction: FileCheck,
  classes: GraduationCap,
}
```

c) Propriétés :

```tsx
interface TeacherSidebarProps {
  className?: string
  onNavigate?: () => void
  menu: { principal: EntreeMenu[]; scolaire: EntreeMenu[] }
  /** Notifications non lues, affichées sur l'entrée Notifications. */
  nonLues: number
}
```

d) Remplacer le `<ul>` du menu par deux listes rendues par une même fonction locale `ligne(entree)` qui reprend exactement le `<Link>` actuel (classes, indicateur actif), avec `const Icone = ICONES[entree.icone]` et, pour l'entrée `notifications` quand `nonLues > 0`, une pastille à droite :

```tsx
{entree.icone === 'notifications' && nonLues > 0 && (
  <span className="ml-auto rounded-full bg-[#e97e42] px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${nonLues} non lues`}>
    {nonLues > 99 ? '99+' : nonLues}
  </span>
)}
```

La première liste rend `menu.principal`. Si `menu.scolaire.length > 0`, afficher au-dessous un intertitre `<p className="mt-6 mb-2 px-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Outils scolaires</p>` puis la seconde liste.

e) Le badge sous le logo passe de « Espace Professeur » à « Espace formateur ». Le bouton « Ouvrir Studia Live » et le lien « Espace étudiant » restent.

- [ ] **Step 4 : Fermer l'activation du mode professeur**

Dans `src/app/(professeur)/actions.ts`, au début de `activateTeacherMode`, juste après le contrôle `if (!user)` :

```ts
  // WHY: le mode professeur en libre-service n'est plus proposé. Un profil
  // existant peut encore être mis à jour ; aucun nouveau n'est créé.
  const { data: existant } = await supabase.from('teacher_profiles').select('user_id').eq('user_id', user.id).maybeSingle()
  if (!existant) return { success: false, error: 'L’espace professeur est réservé aux formateurs de Studia Academy.' }
```

- [ ] **Step 5 : Rediriger les pages QCM et Kahoot**

Lister les pages : `find "src/app/(professeur)/professeur/qcm" "src/app/(professeur)/professeur/kahoot" -name page.tsx`.

Remplacer le contenu de chacune par :

```tsx
import { redirect } from 'next/navigation'

// WHY: QCM et Kahoot sont retirés de l'espace formateur. Le code, les données
// et les pages publiques des élèves restent ; seule la gestion est fermée.
export default function PageRetiree() {
  redirect('/professeur')
}
```

Ne toucher à rien d'autre : ni `src/app/devoir`, ni `src/app/kahoot`, ni `src/app/live`, ni `src/app/api/qcm`, ni `src/app/api/professeur/kahoot`, ni les composants `src/components/teacher/*Qcm*`, `*Kahoot*`, ni `src/components/live`.

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/"` — si des composants deviennent inutilisés, c'est attendu (ils sont conservés). Si le lint signale des exports inutilisés comme erreurs, le noter dans le compte rendu sans les supprimer.

- [ ] **Step 6 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/teacher "src/app/(professeur)"`
Expected: aucune erreur dans les fichiers touchés. `src/app/(professeur)/professeur/page.tsx` peut encore référencer QCM et Kahoot : il est réécrit à la tâche 6.

```bash
git add src/components/teacher/TeacherSidebar.tsx src/components/teacher/TeacherLayoutShell.tsx "src/app/(professeur)/layout.tsx" "src/app/(professeur)/actions.ts" "src/app/(professeur)/professeur/qcm" "src/app/(professeur)/professeur/kahoot"
git commit -m "feat(formateur): new trainer menu, close self-service teacher mode, retire QCM and Kahoot pages"
```

---

### Task 6 : Vue d'ensemble

**Files:**
- Create: `src/components/formateur/TuilesIndicateurs.tsx`, `src/components/formateur/ListeSessions.tsx`
- Rewrite: `src/app/(professeur)/professeur/page.tsx`
- Delete: `src/components/studia-live/CarteMesSessions.tsx` ; retirer `lireMesSessions` de `src/lib/studia-live/attributions.ts`

- [ ] **Step 1 : Tuiles d'indicateurs**

`src/components/formateur/TuilesIndicateurs.tsx` — composant serveur, reprend la grille et les classes des tuiles de l'espace étudiant (`src/app/(dashboard)/dashboard/page.tsx:168-190`) :

```tsx
import Link from 'next/link'
import { CalendarDays, CheckCircle, Smile, Target, Users, Zap } from 'lucide-react'
import { entier, noteSur, pct } from '@/lib/studia-live/suivi-regles'
import type { IndicateursFormateur } from '@/lib/formateur/sessions-regles'

/**
 * Rangée des six indicateurs du formateur. Une moyenne sans donnée affiche « — ».
 *
 * @example
 * <TuilesIndicateurs indicateurs={calculerIndicateurs(aVenir.length, animees)} />
 */
export function TuilesIndicateurs({ indicateurs }: { indicateurs: IndicateursFormateur }) {
  const tuiles = [
    { libelle: 'Sessions à venir', valeur: entier(indicateurs.aVenir), detail: 'qui vous sont attribuées', icone: CalendarDays, couleur: '#e97e42', href: '/professeur/sessions' },
    { libelle: 'Sessions animées', valeur: entier(indicateurs.animees), detail: 'clôturées', icone: CheckCircle, couleur: '#16a34a', href: '/professeur/sessions' },
    { libelle: 'Participants formés', valeur: entier(indicateurs.participants), detail: 'sur vos sessions', icone: Users, couleur: '#2563eb', href: '/professeur/participants' },
    { libelle: 'Satisfaction', valeur: noteSur(indicateurs.satisfaction, 5), detail: 'moyenne des participants', icone: Smile, couleur: '#db2777', href: '/professeur/sessions' },
    { libelle: 'Réussite', valeur: pct(indicateurs.reussite), detail: 'moyenne aux activités', icone: Target, couleur: '#7c3aed', href: '/professeur/sessions' },
    { libelle: 'Participation', valeur: pct(indicateurs.participation), detail: 'moyenne aux activités', icone: Zap, couleur: '#ca8a04', href: '/professeur/sessions' },
  ]
  return (
    <section aria-label="Vos indicateurs" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
      {tuiles.map((t) => (
        <Link
          key={t.libelle}
          href={t.href}
          className="group rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-3 transition-all hover:shadow-md hover:shadow-[#e97e42]/10 sm:rounded-3xl sm:p-4"
        >
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:h-10 sm:w-10" style={{ backgroundColor: `${t.couleur}1a` }}>
            <t.icone className="h-5 w-5" style={{ color: t.couleur }} />
          </div>
          <p className="text-xl font-bold tabular-nums text-gray-900 group-hover:text-[#a84d16] sm:text-2xl">{t.valeur}</p>
          <p className="text-xs font-medium text-gray-700 sm:text-sm">{t.libelle}</p>
          <p className="mt-1 text-[11px] text-gray-500 sm:text-xs">{t.detail}</p>
        </Link>
      ))}
    </section>
  )
}
```

Vérifier que `entier(0)` rend bien « 0 » (et non « — ») dans `suivi-regles.ts` ; si `entier` traite 0 comme absent, afficher les trois compteurs avec `String(valeur)` à la place.

- [ ] **Step 2 : Listes de sessions**

`src/components/formateur/ListeSessions.tsx` — deux composants serveur :

```tsx
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { entier, jourLong, pct } from '@/lib/studia-live/suivi-regles'
import type { SessionAVenir } from '@/lib/formateur/sessions'
import type { SessionAnimee } from '@/lib/formateur/sessions-regles'

const VIDE = 'rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500'

/** Sessions à venir : date, titre, formation, code à donner aux participants. */
export function SessionsAVenir({ sessions, vide }: { sessions: SessionAVenir[]; vide: string }) {
  if (sessions.length === 0) return <p className={VIDE}>{vide}</p>
  return (
    <ul className="divide-y divide-[#f0ebe3] rounded-2xl border border-[#f0ebe3] bg-white">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-gray-900">{s.titre}</span>
            <span className="block text-xs text-gray-500">
              {s.date ? jourLong(s.date) : 'Date à préciser'}
              {s.formation ? ` · ${s.formation}` : ''}
            </span>
          </span>
          <span className="rounded-full bg-[#fff7ed] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#a84d16]">
            {s.enCours ? 'En cours · ' : ''}
            {s.code}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Sessions clôturées : chacune mène à sa page de résultats. */
export function SessionsAnimees({ sessions, vide }: { sessions: SessionAnimee[]; vide: string }) {
  if (sessions.length === 0) return <p className={VIDE}>{vide}</p>
  return (
    <ul className="divide-y divide-[#f0ebe3] rounded-2xl border border-[#f0ebe3] bg-white">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link href={`/professeur/sessions/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#fbf8f3]">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-gray-900">{s.titre}</span>
              <span className="block text-xs text-gray-500">
                {s.date ? jourLong(s.date) : 'Date inconnue'} · {entier(s.participants)} participants · réussite {pct(s.reussite)}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
```

- [ ] **Step 3 : Réécrire l'accueil**

`src/app/(professeur)/professeur/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, FileCheck, GraduationCap, Users } from 'lucide-react'
import { SessionsAnimees, SessionsAVenir } from '@/components/formateur/ListeSessions'
import { TuilesIndicateurs } from '@/components/formateur/TuilesIndicateurs'
import { CarteStudiaLive } from '@/components/studia-live/CarteStudiaLive'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { situationAcces } from '@/lib/formateur/acces-regles'
import { aujourdhuiLibreville, lireSessionsAnimees, lireSessionsAVenir } from '@/lib/formateur/sessions'
import { calculerIndicateurs } from '@/lib/formateur/sessions-regles'
import { peutOuvrirStudiaLive } from '@/lib/studia-live/etat'
import { jourLong } from '@/lib/studia-live/suivi-regles'

const APERCU = 5

/** Accueil de l'espace formateur : ce que le compte voit dépend de sa situation. */
export default async function ProfesseurHome() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  const situation = situationAcces(acces)

  if (situation === 'refuse') return <EspaceReserve />
  if (situation === 'outils_scolaires' || !acces.fiche) return <OutilsScolaires />

  const [aVenir, { sessions: animees, indisponible }, liveDisponible] = await Promise.all([
    lireSessionsAVenir(acces.fiche, aujourdhuiLibreville()),
    lireSessionsAnimees(acces.fiche),
    peutOuvrirStudiaLive(),
  ])
  const prochaine = aVenir[0] ?? null

  return (
    <div className="max-w-6xl space-y-6">
      <section className="rounded-3xl border border-[#f0ebe3] bg-gradient-to-br from-[#fff7ed] to-white p-6">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-medium text-[#a84d16]">
          <GraduationCap className="h-3.5 w-3.5" />
          Formateur Studia Academy
        </div>
        <h1 className="font-heading text-2xl font-bold text-gray-900 sm:text-3xl">Bonjour {acces.fiche.nom.split(/\s+/)[0]}</h1>
        {prochaine ? (
          <p className="mt-2 text-gray-600">
            Votre prochaine session : <strong className="text-gray-900">{prochaine.titre}</strong>
            {prochaine.date ? `, ${jourLong(prochaine.date)}` : ''} — code <span className="font-mono font-semibold">{prochaine.code}</span>
          </p>
        ) : (
          <p className="mt-2 text-gray-600">Aucune session prévue pour le moment.</p>
        )}
        <div className="mt-4">
          <CarteStudiaLive disponible={liveDisponible} />
        </div>
      </section>

      <TuilesIndicateurs indicateurs={calculerIndicateurs(aVenir.length, animees)} />

      {!acces.fiche.email && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Votre fiche n’a pas d’adresse e-mail : vos sessions animées ne peuvent pas vous être rattachées. Demandez à
          l’administration de la compléter.
        </p>
      )}
      {indisponible && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Les résultats de vos sessions arrivent ici après leur première synchronisation avec Studia Live.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-gray-900">
              <CalendarDays className="h-5 w-5 text-[#e97e42]" />
              Prochaines sessions
            </h2>
            <Link href="/professeur/sessions" className="text-sm font-medium text-[#a84d16] hover:underline">
              Tout voir
            </Link>
          </div>
          <SessionsAVenir sessions={aVenir.slice(0, APERCU)} vide="Aucune session ne vous est attribuée pour le moment." />
        </section>
        <section>
          <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">Dernières sessions</h2>
          <SessionsAnimees sessions={animees.slice(0, APERCU)} vide="Vos sessions clôturées apparaîtront ici avec leurs résultats." />
        </section>
      </div>
    </div>
  )
}

/** Compte qui n'est ni formateur désigné ni ancien professeur. */
function EspaceReserve() {
  return (
    <div className="mx-auto max-w-md rounded-3xl border border-[#f0ebe3] bg-[#fbf8f3] p-8 text-center">
      <GraduationCap className="mx-auto h-10 w-10 text-[#e97e42]" />
      <h1 className="mt-3 font-heading text-xl font-bold text-gray-900">Espace réservé aux formateurs de Studia Academy</h1>
      <p className="mt-2 text-sm text-gray-600">
        Cet espace est ouvert aux formateurs désignés par l’administration. Si vous animez des sessions pour Studia
        Academy, contactez l’équipe pour y être ajouté.
      </p>
      <Link href="/dashboard" className="mt-5 inline-flex rounded-xl bg-[#e97e42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d56f37]">
        Retour à mon tableau de bord
      </Link>
    </div>
  )
}

/** Ancien mode professeur : seuls ses outils scolaires restent. */
function OutilsScolaires() {
  const outils = [
    { href: '/professeur/correction', icone: FileCheck, titre: 'Correction de copies', texte: 'Vos corrections et vos barèmes.' },
    { href: '/professeur/classes', icone: Users, titre: 'Mes classes', texte: 'Vos classes et vos élèves.' },
  ]
  return (
    <div className="max-w-3xl">
      <h1 className="font-heading text-2xl font-bold text-gray-900">Outils scolaires</h1>
      <p className="mt-1 text-sm text-gray-500">Vos outils de professeur restent disponibles.</p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {outils.map((o) => (
          <Link key={o.href} href={o.href} className="rounded-2xl border border-[#f0ebe3] bg-white p-6 transition-all hover:shadow-lg">
            <o.icone className="h-6 w-6 text-[#e97e42]" />
            <h2 className="mt-3 font-semibold text-gray-900">{o.titre}</h2>
            <p className="mt-1 text-sm text-gray-500">{o.texte}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
```

Avant de réécrire, lire la page actuelle : si elle contient autre chose que l'accueil formateur, l'assistant d'activation et les quatre compteurs (par exemple un paramètre `?outils=activer`), ne pas le reprendre — ce parcours est fermé. Le composant `ActivateTeacher` n'est plus utilisé ; ne pas le supprimer.

- [ ] **Step 4 : Retirer la carte provisoire du chantier 2**

- Supprimer `src/components/studia-live/CarteMesSessions.tsx` (`git rm`).
- Dans `src/lib/studia-live/attributions.ts`, supprimer la fonction `lireMesSessions` et les imports qu'elle seule utilisait (`createClient` s'il ne sert plus).
- Garder `repartirMesSessions` dans `attribution-regles.ts` : `src/lib/formateur/sessions.ts` l'utilise.

Run: `grep -rn "lireMesSessions\|CarteMesSessions" src` → aucune ligne.

- [ ] **Step 5 : Vérifier et commit**

Run: `npx vitest run 2>&1 | tail -4 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/formateur "src/app/(professeur)" src/lib/studia-live`
Expected: tout passe.

```bash
git add src/components/formateur "src/app/(professeur)/professeur/page.tsx" src/lib/studia-live/attributions.ts
git rm -q src/components/studia-live/CarteMesSessions.tsx
git commit -m "feat(formateur): trainer overview with indicators and sessions"
```

---

### Task 7 : Mes sessions et résultats d'une session

**Files:**
- Create: `src/app/(professeur)/professeur/sessions/page.tsx`, `src/app/(professeur)/professeur/sessions/[id]/page.tsx`

Chaque page commence par le même contrôle d'accès :

```tsx
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')
```

- [ ] **Step 1 : Liste**

`src/app/(professeur)/professeur/sessions/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SessionsAnimees, SessionsAVenir } from '@/components/formateur/ListeSessions'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { aujourdhuiLibreville, lireSessionsAnimees, lireSessionsAVenir } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Mes sessions | Studia Academy' }

/** Sessions du formateur : à venir (les plus proches d'abord), puis passées. */
export default async function MesSessionsPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const [aVenir, { sessions: animees }] = await Promise.all([
    lireSessionsAVenir(acces.fiche, aujourdhuiLibreville()),
    lireSessionsAnimees(acces.fiche),
  ])

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Mes sessions</h1>
        <p className="mt-1 text-sm text-gray-500">Les sessions se préparent et se lancent dans Studia Live ; leurs résultats arrivent ici après la clôture.</p>
      </div>
      <section>
        <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">À venir ({aVenir.length})</h2>
        <SessionsAVenir sessions={aVenir} vide="Aucune session ne vous est attribuée pour le moment." />
      </section>
      <section>
        <h2 className="mb-2 font-heading text-lg font-bold text-gray-900">Passées ({animees.length})</h2>
        <SessionsAnimees sessions={animees} vide="Vos sessions clôturées apparaîtront ici avec leurs résultats." />
      </section>
    </div>
  )
}
```

- [ ] **Step 2 : Résultats d'une session**

`src/app/(professeur)/professeur/sessions/[id]/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireResultatsSession } from '@/lib/formateur/sessions'
import { RECOMMANDATION_LABELS, entier, jourLong, noteSur, pct } from '@/lib/studia-live/suivi-regles'

export const metadata: Metadata = { title: 'Résultats de la session | Studia Academy' }

const CARTE = 'rounded-2xl border border-[#f0ebe3] bg-white p-5'
const TH = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-500'
const TD = 'px-3 py-2 text-sm text-gray-700'

/**
 * Résultats d'une session clôturée. 404 si le formateur ne l'a pas animée,
 * même si l'identifiant existe.
 */
export default async function ResultatsSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { id } = await params
  const resultats = await lireResultatsSession(acces.fiche, id)
  if (!resultats) notFound()
  const { session, indicateurs, activites, participants } = resultats

  const chiffres = [
    { libelle: 'Participants', valeur: entier(session.participants) },
    { libelle: 'Réussite', valeur: pct(session.reussite) },
    { libelle: 'Participation', valeur: pct(session.participation) },
    { libelle: 'Satisfaction', valeur: noteSur(session.satisfaction, 5) },
  ]
  const effectifs = indicateurs?.effectifs
  const recommandations = indicateurs?.recommandations ?? []

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/professeur/sessions" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
          Mes sessions
        </Link>
        <h1 className="mt-2 font-heading text-2xl font-bold text-gray-900">{session.titre}</h1>
        <p className="text-sm text-gray-500">
          {session.date ? jourLong(session.date) : 'Date inconnue'}
          {session.formation ? ` · ${session.formation}` : ''} · code {session.code}
        </p>
      </div>

      <section aria-label="Résultats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {chiffres.map((c) => (
          <div key={c.libelle} className="rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-4">
            <p className="text-xl font-bold tabular-nums text-gray-900">{c.valeur}</p>
            <p className="text-xs text-gray-600">{c.libelle}</p>
          </div>
        ))}
      </section>

      {effectifs && (
        <p className="text-sm text-gray-600">
          {entier(effectifs.inscrits)} inscrits · {entier(effectifs.actifs)} actifs · {entier(effectifs.evalues)} évalués
          {indicateurs?.satisfaction?.note_finale_moy != null ? ` · note finale moyenne ${noteSur(indicateurs.satisfaction.note_finale_moy, 20)}` : ''}
        </p>
      )}

      {indicateurs?.synthese && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Synthèse</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-gray-700">{indicateurs.synthese}</p>
        </section>
      )}

      {recommandations.length > 0 && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Recommandations</h2>
          {(['priorite', 'conseil', 'atout'] as const).map((type) => {
            const lignes = recommandations.filter((r) => r.type === type)
            if (lignes.length === 0) return null
            return (
              <div key={type} className="mt-3">
                <h3 className="text-sm font-semibold text-gray-700">{RECOMMANDATION_LABELS[type]}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">
                  {lignes.map((r, i) => (
                    <li key={i}>
                      {r.axe ? <strong>{r.axe} : </strong> : null}
                      {r.texte}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </section>
      )}

      {activites.length > 0 && (
        <section className={CARTE}>
          <h2 className="font-heading text-lg font-bold text-gray-900">Activités jouées</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Activité</th>
                  <th className={TH}>Réponses</th>
                  <th className={TH}>Bonnes réponses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe3]">
                {activites.map((a) => (
                  <tr key={a.id}>
                    <td className={TD}>{a.titre}</td>
                    <td className={TD}>{entier(a.nb_reponses)}</td>
                    <td className={TD}>{pct(a.taux_bonne_reponse)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={CARTE}>
        <h2 className="font-heading text-lg font-bold text-gray-900">Participants ({participants.length})</h2>
        {participants.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Aucun participant enregistré.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Rang</th>
                  <th className={TH}>Prénom</th>
                  <th className={TH}>Réussite</th>
                  <th className={TH}>Participation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0ebe3]">
                {participants.map((p, i) => (
                  <tr key={i}>
                    <td className={TD}>{entier(p.rang)}</td>
                    <td className={`${TD} font-medium text-gray-900`}>{p.prenom}</td>
                    <td className={TD}>{pct(p.reussite)}</td>
                    <td className={TD}>{pct(p.participation)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
```

Vérifier l'échelle de `note_finale_moy` dans la page admin de détail (`src/app/(admin)/admin/studia-live/[id]/page.tsx` ou son composant) et utiliser la même (`noteSur(v, 20)` ou autre) ; si elle n'y est pas affichée, retirer ce fragment plutôt que deviner.

- [ ] **Step 3 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint "src/app/(professeur)/professeur/sessions"`
Expected: aucune erreur.

```bash
git add "src/app/(professeur)/professeur/sessions"
git commit -m "feat(formateur): sessions list and results page"
```

---

### Task 8 : Mes participants et Ressources

**Files:**
- Create: `src/components/formateur/TableParticipants.tsx`, `src/app/(professeur)/professeur/participants/page.tsx`, `src/app/(professeur)/professeur/ressources/page.tsx`

- [ ] **Step 1 : Table des participants (client, pour la recherche)**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { jourCourt, pct } from '@/lib/studia-live/suivi-regles'
import type { ParticipantFormateur } from '@/lib/formateur/sessions-regles'

/**
 * Personnes formées par le formateur, avec recherche par prénom.
 * Ne reçoit jamais d'adresse e-mail : le regroupement est fait côté serveur.
 *
 * @example
 * <TableParticipants participants={participants} />
 */
export function TableParticipants({ participants }: { participants: ParticipantFormateur[] }) {
  const [recherche, setRecherche] = useState('')
  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return q ? participants.filter((p) => p.prenom.toLowerCase().includes(q)) : participants
  }, [participants, recherche])

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input aria-label="Rechercher un participant" placeholder="Prénom" value={recherche} onChange={(e) => setRecherche(e.target.value)} className="pl-9" />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[#f0ebe3] bg-white">
        {visibles.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">Aucun participant ne correspond.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#f0ebe3]">
                {['Prénom', 'Sessions suivies', 'Réussite moyenne', 'Dernière session'].map((t) => (
                  <th key={t} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ebe3]">
              {visibles.map((p) => (
                <tr key={p.cle}>
                  <td className="px-4 py-2.5 text-sm font-medium text-gray-900">{p.prenom}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">{p.sessions}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">{pct(p.reussite)}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">
                    {p.derniere.titre}
                    {p.derniere.date ? <span className="text-gray-400"> · {jourCourt(p.derniere.date)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
```

`suivi-regles.ts` est importé par un composant client : vérifier qu'il n'importe rien de réservé au serveur (pas de `next/headers`, pas de client admin). S'il en importe, copier `pct` et `jourCourt` dans un petit fichier `src/lib/formateur/format.ts` et l'utiliser ici.

- [ ] **Step 2 : Page Mes participants**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { TableParticipants } from '@/components/formateur/TableParticipants'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireParticipants } from '@/lib/formateur/sessions'

export const metadata: Metadata = { title: 'Mes participants | Studia Academy' }

/** Personnes formées au fil des sessions du formateur. */
export default async function MesParticipantsPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur || !acces.fiche) redirect('/professeur')

  const { participants } = await lireParticipants(acces.fiche)

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Mes participants</h1>
        <p className="mt-1 text-sm text-gray-500">
          {participants.length} {participants.length > 1 ? 'personnes formées' : 'personne formée'} sur vos sessions clôturées.
        </p>
      </div>
      {participants.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500">
          Vos participants apparaîtront ici après la clôture de votre première session.
        </p>
      ) : (
        <TableParticipants participants={participants} />
      )}
    </div>
  )
}
```

- [ ] **Step 3 : Page Ressources**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { BookOpen } from 'lucide-react'
import { CarteStudiaLive } from '@/components/studia-live/CarteStudiaLive'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { peutOuvrirStudiaLive } from '@/lib/studia-live/etat'

export const metadata: Metadata = { title: 'Ressources | Studia Academy' }

const ETAPES = [
  { titre: 'Préparer', texte: 'La session se prépare dans Studia Live : contenu, activités, déroulé.' },
  { titre: 'Animer', texte: 'Le jour dit, lancez-la depuis Studia Live et donnez le code aux participants.' },
  { titre: 'Suivre', texte: 'Après la clôture, les résultats arrivent dans « Mes sessions », au plus tard le lendemain.' },
]

/** Ressources du formateur : Studia Live, le catalogue, le déroulé d'une session. */
export default async function RessourcesPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur) redirect('/professeur')

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="font-heading text-2xl font-bold text-gray-900">Ressources</h1>
      <CarteStudiaLive disponible={await peutOuvrirStudiaLive()} />
      <section className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
        <h2 className="font-heading text-lg font-bold text-gray-900">Le déroulé d’une session</h2>
        <ol className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {ETAPES.map((e, i) => (
            <li key={e.titre} className="rounded-xl bg-[#fbf8f3] p-4">
              <p className="text-xs font-semibold text-[#a84d16]">Étape {i + 1}</p>
              <p className="mt-1 font-semibold text-gray-900">{e.titre}</p>
              <p className="mt-1 text-sm text-gray-600">{e.texte}</p>
            </li>
          ))}
        </ol>
      </section>
      <Link href="/formations/en-ligne" className="flex items-center gap-3 rounded-2xl border border-[#f0ebe3] bg-white p-6 transition-all hover:shadow-lg">
        <BookOpen className="h-6 w-6 text-[#e97e42]" />
        <span>
          <span className="block font-semibold text-gray-900">Catalogue des formations</span>
          <span className="block text-sm text-gray-500">Les formations en ligne proposées aux apprenants de Studia Academy.</span>
        </span>
      </Link>
    </div>
  )
}
```

- [ ] **Step 4 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/formateur "src/app/(professeur)/professeur/participants" "src/app/(professeur)/professeur/ressources"`
Expected: aucune erreur.

```bash
git add src/components/formateur/TableParticipants.tsx "src/app/(professeur)/professeur/participants" "src/app/(professeur)/professeur/ressources"
git commit -m "feat(formateur): participants and resources pages"
```

---

### Task 9 : Page Notifications

**Files:**
- Create: `src/components/formateur/ListeNotifications.tsx`, `src/app/(professeur)/professeur/notifications/page.tsx`

- [ ] **Step 1 : Liste (client)**

```tsx
'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Bell, CheckCircle, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { marquerNotificationLue, marquerToutesLues } from '@/lib/formateur/notifications-actions'
import type { NotificationFormateur } from '@/lib/formateur/notifications'

const ICONES = { info: Info, success: CheckCircle, warning: AlertTriangle, error: AlertTriangle } as const
const COULEURS = { info: 'text-blue-600', success: 'text-green-600', warning: 'text-amber-600', error: 'text-red-600' } as const

const quand = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })

/**
 * Notifications du formateur. Ouvrir une notification la marque comme lue.
 *
 * @example
 * <ListeNotifications notifications={notifications} nonLues={3} />
 */
export function ListeNotifications({ notifications, nonLues }: { notifications: NotificationFormateur[]; nonLues: number }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()

  const ouvrir = (n: NotificationFormateur) =>
    demarrer(async () => {
      if (!n.is_read) await marquerNotificationLue(n.id)
      // Seuls les liens internes à l'espace sont suivis.
      if (n.link?.startsWith('/professeur')) router.push(n.link)
      else router.refresh()
    })

  if (notifications.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#f0ebe3] p-8 text-center">
        <Bell className="mx-auto h-8 w-8 text-gray-300" />
        <p className="mt-2 text-sm text-gray-500">Aucune notification pour le moment.</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {nonLues > 0 && (
        <Button size="sm" variant="outline" disabled={enCours} onClick={() => demarrer(async () => { await marquerToutesLues(); router.refresh() })}>
          Tout marquer comme lu
        </Button>
      )}
      <ul className="divide-y divide-[#f0ebe3] overflow-hidden rounded-2xl border border-[#f0ebe3] bg-white">
        {notifications.map((n) => {
          const Icone = ICONES[n.type] ?? Info
          return (
            <li key={n.id}>
              <button
                type="button"
                disabled={enCours}
                onClick={() => ouvrir(n)}
                className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#fbf8f3]', !n.is_read && 'bg-[#fff7ed]')}
              >
                <Icone className={cn('mt-0.5 h-5 w-5 shrink-0', COULEURS[n.type] ?? 'text-blue-600')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900">
                    {n.title}
                    {!n.is_read && <span className="ml-2 rounded-full bg-[#e97e42] px-1.5 py-0.5 text-[10px] font-semibold text-white">Nouveau</span>}
                  </span>
                  {n.message && <span className="block text-sm text-gray-600">{n.message}</span>}
                  <span className="block text-xs text-gray-400">{quand(n.created_at)}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
```

- [ ] **Step 2 : Page**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ListeNotifications } from '@/components/formateur/ListeNotifications'
import { lireAccesFormateur } from '@/lib/formateur/acces'
import { lireMesNotifications } from '@/lib/formateur/notifications'

export const metadata: Metadata = { title: 'Notifications | Studia Academy' }

/** Notifications du formateur : sessions attribuées, rappels, résultats. */
export default async function NotificationsFormateurPage() {
  const acces = await lireAccesFormateur()
  if (!acces) redirect('/login')
  if (!acces.formateur) redirect('/professeur')

  const { notifications, nonLues } = await lireMesNotifications()

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-gray-900">Notifications</h1>
        <p className="mt-1 text-sm text-gray-500">{nonLues > 0 ? `${nonLues} non ${nonLues > 1 ? 'lues' : 'lue'}` : 'Tout est lu.'}</p>
      </div>
      <ListeNotifications notifications={notifications} nonLues={nonLues} />
    </div>
  )
}
```

Cette page montre toutes les notifications du compte, y compris celles reçues en tant qu'élève : la table est commune. C'est voulu ; un lien qui ne commence pas par `/professeur` n'est pas suivi ici.

- [ ] **Step 3 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/formateur/ListeNotifications.tsx "src/app/(professeur)/professeur/notifications"`
Expected: aucune erreur.

```bash
git add src/components/formateur/ListeNotifications.tsx "src/app/(professeur)/professeur/notifications"
git commit -m "feat(formateur): notifications page"
```

---

### Task 10 : Vérification d'ensemble et PR

- [ ] **Step 1 : Suite complète**

Run: `npx vitest run 2>&1 | tail -5 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/formateur src/components/formateur src/components/teacher "src/app/(professeur)" src/lib/studia-live src/app/api/studia-live 2>&1 | grep -E "error|✖"`
Expected: tous les tests passent ; aucune erreur dans les fichiers de ce lot (des erreurs antérieures dans `professeur/correction/page.tsx` existent déjà : ne pas y toucher).

- [ ] **Step 2 : Contrôles ciblés**

Run: `grep -rn "email" src/components/formateur "src/app/(professeur)/professeur/sessions" "src/app/(professeur)/professeur/participants"`
Expected: aucune adresse de participant passée à un composant (seules mentions tolérées : le message « votre fiche n'a pas d'adresse e-mail »).

Run: `grep -rnE "qcm|kahoot" -i src/components/teacher/TeacherSidebar.tsx "src/app/(professeur)/professeur/page.tsx"`
Expected: aucune ligne.

Run: `ls src/app/devoir src/app/kahoot src/app/live src/app/api/qcm 2>/dev/null | head`
Expected: ces dossiers existent toujours.

- [ ] **Step 3 : Relire la spécification**

Pour chaque section de `docs/superpowers/specs/2026-11-30-espace-formateur-lot1-design.md`, pointer le fichier qui la réalise.

- [ ] **Step 4 : Pousser et ouvrir la PR**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feature/espace-formateur
gh pr create --repo FranckSowax/studiaacademy --base main --head feature/espace-formateur --title "feat(formateur): espace formateur, lot 1"
```

Description en français : Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Dans « Risques » : aucune migration ; le mode professeur en libre-service est fermé (les comptes existants gardent leurs outils scolaires) ; les pages de gestion QCM et Kahoot redirigent ; ce qui n'a pas été vérifié à l'écran. **Ne pas fusionner.**

---

## Couverture de la spécification

| Exigence | Tâche |
|---|---|
| Quatre situations d'accès, décidées côté serveur | 1, 5, 6 |
| Mode professeur en libre-service fermé | 5, 6 |
| QCM et Kahoot retirés du menu et de l'accueil, pages redirigées, rien de supprimé | 5, 6, 10 |
| Menu : cinq entrées, rubrique « Outils scolaires », compteur de non lues | 1, 5 |
| Habillage sur le modèle de l'espace étudiant | 5, 6 |
| Sessions à venir (attributions) | 3 |
| Session clôturée à celui qui l'a animée ; détail absent ignoré ; fiche sans e-mail | 2, 3, 6 |
| Six indicateurs, moyennes pondérées, « — » sans donnée | 2, 6 |
| Mes sessions et page de résultats, 404 pour une session d'un autre | 3, 7 |
| Mes participants, regroupés par adresse sans la montrer | 2, 3, 8 |
| Ressources | 8 |
| Notifications : attribuée, retirée, rappel, résultats ; sans doublon ; seulement avec un compte | 4 |
| Page Notifications, tout marquer comme lu | 4, 9 |
| Adresses et réponses des participants jamais envoyées au navigateur | 2, 3, 10 |
| Aucune migration | — |
