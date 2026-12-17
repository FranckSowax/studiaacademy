# Espace de ressources d'une formation (lot 1) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chaque session rattachée à une entreprise peut avoir un espace de ressources (fiche, demandes à copier, exercices, documents), géré par l'admin et consultable par les participants, avec ou sans compte.

**Architecture:** Deux tables (`formation_espaces`, `formation_ressources`) et un bucket privé, accessibles par la clé service uniquement. L'admin gère l'espace depuis une nouvelle section du dossier entreprise. Les participants lisent la même vue par un lien de partage à jeton (`/ressources/[jeton]`) ou depuis leur tableau de bord (`/dashboard/ressources/[espaceId]`).

**Tech Stack:** Next.js 16 (App Router, server actions, route handlers), Supabase (Postgres + Storage), Vitest, Tailwind, lucide-react.

**Spec :** `docs/superpowers/specs/2026-12-17-suivi-post-formation-lots-1-2-design.md`

**À savoir avant de commencer**

- Les tables `company_*` ont la RLS activée **sans politique** : toute lecture ou écriture passe par `createAdminClient()` (clé service), derrière `requireAdmin()` côté admin.
- `.env.local` pointe vers un Supabase local (`127.0.0.1:54321`). Sans Docker, les pages qui lisent la base ne se vérifient pas dans l'aperçu : les tests Vitest (faux client, aucun réseau) sont la vérification principale. Les migrations sont appliquées en production par le propriétaire.
- Ce checkout n'a pas de remote `origin`. Pour partir de `main` à jour : `git fetch https://github.com/FranckSowax/studiaacademy.git main` puis `git switch -c feat/ressources-formation FETCH_HEAD`. La branche courante (`perf/videos-formations-legeres`) porte des changements non commités sans rapport : les mettre de côté avec `git stash -u` avant de changer de branche, et ne pas les inclure.
- Messages de commit en anglais, format `type(scope): description`.
- Règle métier absolue : **aucun document interne réel d'un client** dans un espace de ressources.
- Il n'existe aujourd'hui aucune action qui supprime une entreprise. Le seul chemin qui efface un espace est le détachement de sa session (Task 9), qui retire aussi les fichiers. Si une suppression d'entreprise est ajoutée un jour, elle devra appeler `supprimerFichiersDeLaSession` pour chaque session avant de supprimer.

## Fichiers

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261225120000_formation_espaces.sql` | tables, enum, bucket |
| `src/lib/entreprise/ressources-regles.ts` (+ `.test.ts`) | règles pures : validation des saisies et des fichiers, regroupement |
| `src/lib/entreprise/ressources-acces.ts` (+ `.test.ts`) | lectures serveur : espaces d'une entreprise, espace par jeton, espace d'un compte, URL signée |
| `src/lib/entreprise/ressources-enregistrement.ts` | création d'une ressource avec son fichier (appelée par la route d'envoi) |
| `src/lib/entreprise/ressources-actions.ts` (+ `.test.ts`) | actions serveur de l'admin |
| `src/lib/entreprise/ressources-participant-actions.ts` | action serveur du tableau de bord participant |
| `src/lib/entreprise/test-faux-client.ts` | faux client service partagé par les tests |
| `src/app/api/admin/entreprise/[id]/ressources/route.ts` | envoi de fichiers par l'admin (les actions serveur sont limitées à 1 Mo) |
| `src/components/entreprise/RessourcesView.tsx`, `CopierDemande.tsx` | vue participant |
| `src/app/ressources/[jeton]/page.tsx`, `.../fichier/[id]/route.ts` | accès par lien |
| `src/app/(dashboard)/dashboard/ressources/[espaceId]/page.tsx`, `.../fichier/[id]/route.ts` | accès connecté |
| `src/components/admin/EntrepriseRessources.tsx` | section admin |
| Modifiés : `src/app/(admin)/admin/entreprise/[id]/page.tsx`, `src/components/dashboard/DashboardLiveSessions.tsx`, `src/lib/entreprise/dossier-actions.ts` | intégration |

---

### Task 1 : Migration

**Files:**
- Create: `supabase/migrations/20261225120000_formation_espaces.sql`

- [ ] **Step 1 : écrire la migration**

```sql
-- ============================================================
-- Studia Academy — espaces de ressources des formations
--
-- Un espace par session rattachée à une entreprise (company_sessions) :
-- fiche, demandes à copier, exercices, documents. Les participants le
-- lisent par un lien de partage (jeton dont seule l'empreinte SHA-256 est
-- conservée) ou depuis leur tableau de bord.
-- RLS activée SANS politique : tout passe par la clé service.
-- Prérequis : 20261205120000_entreprises_admin.sql.
-- ============================================================

do $$ begin
  create type public.formation_ressource_groupe as enum ('fiche', 'demandes', 'exercices', 'documents');
exception when duplicate_object then null; end $$;

create table if not exists public.formation_espaces (
  id                 uuid primary key default gen_random_uuid(),
  company_session_id uuid not null unique references public.company_sessions (id) on delete cascade,
  titre              text not null,
  introduction       text,
  publie             boolean not null default false,
  partage_empreinte  text unique,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.formation_ressources (
  id             uuid primary key default gen_random_uuid(),
  espace_id      uuid not null references public.formation_espaces (id) on delete cascade,
  groupe         public.formation_ressource_groupe not null,
  titre          text not null,
  texte          text,
  demandes       jsonb not null default '[]'::jsonb,
  fichier_chemin text,
  fichier_nom    text,
  ordre          integer not null default 0,
  created_at     timestamptz not null default now()
);

create index if not exists formation_ressources_espace_idx
  on public.formation_ressources (espace_id, groupe, ordre);

alter table public.formation_espaces enable row level security;
alter table public.formation_ressources enable row level security;
revoke all on public.formation_espaces from anon, authenticated;
revoke all on public.formation_ressources from anon, authenticated;

drop trigger if exists formation_espaces_updated_at on public.formation_espaces;
create trigger formation_espaces_updated_at
  before update on public.formation_espaces
  for each row execute function public.update_updated_at_column();

-- Bucket privé : aucun accès direct, téléchargement par URL signée courte.
insert into storage.buckets (id, name, public, file_size_limit)
values ('formation-ressources', 'formation-ressources', false, 10485760)
on conflict (id) do nothing;
```

- [ ] **Step 2 : appliquer en local si Docker tourne**

Run: `npx supabase migration up`
Expected: `Applying migration 20261225120000_formation_espaces.sql...` sans erreur. Si Docker n'est pas démarré, passer : la migration sera appliquée par le propriétaire.

- [ ] **Step 3 : commit**

```bash
git add supabase/migrations/20261225120000_formation_espaces.sql
git commit -m "feat(db): add formation resource spaces tables and private bucket"
```

---

### Task 2 : Règles pures

**Files:**
- Create: `src/lib/entreprise/ressources-regles.ts`
- Test: `src/lib/entreprise/ressources-regles.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import {
  cheminFichier, grouperRessources, lireDemandes, lireEspaceInput, lireRessourceInput, validerFichier, type Ressource,
} from './ressources-regles'

const ressource = (r: Partial<Ressource>): Ressource => ({
  id: 'r', espace_id: 'e', groupe: 'demandes', titre: 'T', texte: null, demandes: [], fichier_chemin: null, fichier_nom: null, ordre: 0, ...r,
})

describe('lireDemandes', () => {
  it('garde une demande par ligne non vide', () => {
    expect(lireDemandes(' Résume cet e-mail \n\n  Fais un tableau\r\n')).toEqual(['Résume cet e-mail', 'Fais un tableau'])
  })
  it('renvoie une liste vide pour autre chose qu’un texte', () => {
    expect(lireDemandes(null)).toEqual([])
  })
  it('plafonne à 30 demandes', () => {
    expect(lireDemandes(Array.from({ length: 40 }, (_, i) => `d${i}`).join('\n'))).toHaveLength(30)
  })
})

describe('lireEspaceInput', () => {
  it('accepte un titre et une introduction', () => {
    expect(lireEspaceInput({ titre: ' Atelier IA ', introduction: '' })).toEqual({ ok: true, valeurs: { titre: 'Atelier IA', introduction: null } })
  })
  it('refuse un titre trop court', () => {
    expect(lireEspaceInput({ titre: 'A' }).ok).toBe(false)
  })
})

describe('lireRessourceInput', () => {
  it('lit une ressource avec ses demandes', () => {
    expect(lireRessourceInput({ groupe: 'exercices', titre: 'Cas 1', texte: 'Consigne', demandes: 'a\nb' })).toEqual({
      ok: true, valeurs: { groupe: 'exercices', titre: 'Cas 1', texte: 'Consigne', demandes: ['a', 'b'] },
    })
  })
  it('refuse une rubrique inconnue', () => {
    expect(lireRessourceInput({ groupe: 'bonus', titre: 'Cas 1' }).ok).toBe(false)
  })
  it('refuse un titre vide', () => {
    expect(lireRessourceInput({ groupe: 'fiche', titre: ' ' }).ok).toBe(false)
  })
})

describe('validerFichier', () => {
  it('accepte un pdf de moins de 10 Mo', () => {
    expect(validerFichier({ name: 'Fiche Copilot.PDF', size: 1000 })).toEqual({ ok: true, extension: 'pdf' })
  })
  it('refuse un type non prévu', () => {
    expect(validerFichier({ name: 'macro.exe', size: 10 }).ok).toBe(false)
  })
  it('refuse un fichier vide ou de plus de 10 Mo', () => {
    expect(validerFichier({ name: 'a.pdf', size: 0 }).ok).toBe(false)
    expect(validerFichier({ name: 'a.pdf', size: 10 * 1024 * 1024 + 1 }).ok).toBe(false)
  })
})

describe('cheminFichier', () => {
  it('range le fichier sous son espace, nommé par la ressource', () => {
    expect(cheminFichier('esp', 'res', 'csv')).toBe('esp/res.csv')
  })
})

describe('grouperRessources', () => {
  it('suit l’ordre des rubriques puis l’ordre saisi, sans rubrique vide', () => {
    const groupes = grouperRessources([
      ressource({ id: 'b', groupe: 'documents', ordre: 2 }),
      ressource({ id: 'a', groupe: 'documents', ordre: 1 }),
      ressource({ id: 'f', groupe: 'fiche' }),
    ])
    expect(groupes.map((g) => g.groupe)).toEqual(['fiche', 'documents'])
    expect(groupes[1].ressources.map((r) => r.id)).toEqual(['a', 'b'])
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/ressources-regles.test.ts`
Expected: FAIL, « Failed to resolve import "./ressources-regles" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
/**
 * Règles pures des espaces de ressources : lecture des saisies de l'admin,
 * contrôle des fichiers, regroupement pour l'affichage. Aucun accès réseau.
 */

export const GROUPES = ['fiche', 'demandes', 'exercices', 'documents'] as const
export type GroupeRessource = (typeof GROUPES)[number]

export const LIBELLE_GROUPE: Record<GroupeRessource, string> = {
  fiche: 'La fiche à garder',
  demandes: 'Demandes prêtes à l’emploi',
  exercices: 'Exercices',
  documents: 'Documents d’exercice',
}

export const FICHIER_MAX_OCTETS = 10 * 1024 * 1024
export const DEMANDES_MAX = 30
const EXTENSIONS = new Set(['pdf', 'txt', 'csv', 'xlsx', 'docx'])

export interface Ressource {
  id: string
  espace_id: string
  groupe: GroupeRessource
  titre: string
  texte: string | null
  demandes: string[]
  fichier_chemin: string | null
  fichier_nom: string | null
  ordre: number
}

export interface Espace {
  id: string
  company_session_id: string
  titre: string
  introduction: string | null
  publie: boolean
  /** Un lien de partage existe (le jeton lui-même n'est jamais relu). */
  partage_actif: boolean
}

type Echec = { ok: false; error: string }
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const champs = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export const estGroupe = (v: unknown): v is GroupeRessource => GROUPES.includes(v as GroupeRessource)

/** Une demande par ligne non vide, 30 au plus, 1 000 caractères chacune. */
export function lireDemandes(saisie: unknown): string[] {
  if (typeof saisie !== 'string') return []
  return saisie
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, 1000))
    .filter(Boolean)
    .slice(0, DEMANDES_MAX)
}

export function lireEspaceInput(saisie: unknown): { ok: true; valeurs: { titre: string; introduction: string | null } } | Echec {
  const s = champs(saisie)
  const titre = texte(s.titre, 160)
  if (titre.length < 3) return { ok: false, error: 'Donnez un titre d’au moins 3 caractères.' }
  return { ok: true, valeurs: { titre, introduction: texte(s.introduction, 600) || null } }
}

export interface RessourceValeurs {
  groupe: GroupeRessource
  titre: string
  texte: string | null
  demandes: string[]
}

export function lireRessourceInput(saisie: unknown): { ok: true; valeurs: RessourceValeurs } | Echec {
  const s = champs(saisie)
  if (!estGroupe(s.groupe)) return { ok: false, error: 'Rubrique inconnue.' }
  const titre = texte(s.titre, 160)
  if (!titre) return { ok: false, error: 'Donnez un titre à la ressource.' }
  return { ok: true, valeurs: { groupe: s.groupe, titre, texte: texte(s.texte, 2000) || null, demandes: lireDemandes(s.demandes) } }
}

/** Contrôle la taille et l'extension d'un fichier envoyé par l'admin. */
export function validerFichier(fichier: { name: string; size: number }): { ok: true; extension: string } | Echec {
  const extension = fichier.name.split('.').pop()?.toLowerCase() ?? ''
  if (!EXTENSIONS.has(extension)) return { ok: false, error: 'Type de fichier refusé. Acceptés : pdf, txt, csv, xlsx, docx.' }
  if (fichier.size <= 0) return { ok: false, error: 'Ce fichier est vide.' }
  if (fichier.size > FICHIER_MAX_OCTETS) return { ok: false, error: 'Fichier trop lourd : 10 Mo au plus.' }
  return { ok: true, extension }
}

/** Chemin dans le bucket : jamais le nom d'origine, pour éviter tout caractère piégé. */
export const cheminFichier = (espaceId: string, ressourceId: string, extension: string) => `${espaceId}/${ressourceId}.${extension}`

/** Ressources par rubrique, dans l'ordre d'affichage ; les rubriques vides sont omises. */
export function grouperRessources(ressources: Ressource[]): { groupe: GroupeRessource; libelle: string; ressources: Ressource[] }[] {
  return GROUPES.map((groupe) => ({
    groupe,
    libelle: LIBELLE_GROUPE[groupe],
    ressources: ressources.filter((r) => r.groupe === groupe).sort((a, b) => a.ordre - b.ordre),
  })).filter((g) => g.ressources.length > 0)
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/ressources-regles.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/ressources-regles.ts src/lib/entreprise/ressources-regles.test.ts
git commit -m "feat(entreprise): add pure rules for formation resource spaces"
```

---

### Task 3 : Faux client de test et lectures serveur

**Files:**
- Create: `src/lib/entreprise/test-faux-client.ts`
- Create: `src/lib/entreprise/ressources-acces.ts`
- Test: `src/lib/entreprise/ressources-acces.test.ts`

- [ ] **Step 1 : écrire le faux client partagé**

Il garde les tables en mémoire et applique réellement insertions, mises à jour et suppressions, pour que les tests vérifient un état et non une suite d'appels. Il ne trie pas : le code de production trie lui-même en JavaScript.

```ts
/**
 * Faux client Supabase « service » pour les tests : tables en mémoire,
 * filtres eq/in, stockage simulé. Aucun réseau.
 */

type Ligne = Record<string, unknown>

export const base = {
  tables: {} as Record<string, Ligne[]>,
  /** Chemins envoyés dans le stockage. */
  fichiers: [] as string[],
  /** Chemins supprimés du stockage. */
  supprimes: [] as string[],
  /** Nombre de clients service créés : 0 prouve qu'aucune donnée n'a été lue. */
  clients: 0,
}

let compteur = 0
const idSuivant = () => `00000000-0000-4000-8000-${String(++compteur).padStart(12, '0')}`

export function reinitialiser(tables: Record<string, Ligne[]>) {
  base.tables = tables
  base.fichiers = []
  base.supprimes = []
  base.clients = 0
  compteur = 0
}

export function fauxClientService() {
  base.clients++
  return {
    storage: {
      from: () => ({
        upload: async (chemin: string) => {
          base.fichiers.push(chemin)
          return { error: null }
        },
        remove: async (chemins: string[]) => {
          base.supprimes.push(...chemins)
          return { error: null }
        },
        createSignedUrl: async (chemin: string) => ({ data: { signedUrl: `https://stockage.test/${chemin}` }, error: null }),
      }),
    },
    from(table: string) {
      const filtres: ((l: Ligne) => boolean)[] = []
      const filtrer = (test: (l: Ligne) => boolean) => (filtres.push(test), requete)
      let type: 'select' | 'insert' | 'update' | 'delete' = 'select'
      let valeurs: Ligne | Ligne[] | null = null
      const correspond = (l: Ligne) => filtres.every((test) => test(l))
      const executer = (): { data: Ligne[]; error: null } => {
        const lignes = (base.tables[table] ??= [])
        if (type === 'insert') {
          const ajoutees = (Array.isArray(valeurs) ? valeurs : [valeurs as Ligne]).map((v) => ({ id: idSuivant(), ...v }))
          lignes.push(...ajoutees)
          return { data: ajoutees, error: null }
        }
        const visees = lignes.filter(correspond)
        if (type === 'update') visees.forEach((l) => Object.assign(l, valeurs))
        if (type === 'delete') base.tables[table] = lignes.filter((l) => !correspond(l))
        return { data: visees, error: null }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- chaîne fluide d'un faux client de test
      const requete: any = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => filtrer((l) => l[c] === v),
        in: (c: string, v: unknown[]) => filtrer((l) => v.includes(l[c])),
        lt: (c: string, v: string) => filtrer((l) => String(l[c]) < v),
        is: (c: string, v: null) => filtrer((l) => (l[c] ?? null) === v),
        not: () => requete,
        insert: (v: Ligne | Ligne[]) => ((type = 'insert'), (valeurs = v), requete),
        upsert: (v: Ligne | Ligne[]) => ((type = 'insert'), (valeurs = v), requete),
        update: (v: Ligne) => ((type = 'update'), (valeurs = v), requete),
        delete: () => ((type = 'delete'), requete),
        single: async () => ({ data: executer().data[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: executer().data[0] ?? null, error: null }),
        then: (suite: (r: { data: Ligne[]; error: null }) => unknown) => suite(executer()),
      }
      return requete
    },
  }
}
```

- [ ] **Step 2 : écrire le test des lectures**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const acces = await import('./ressources-acces')

const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RESSOURCE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const PARTICIPANT = '11111111-1111-4111-8111-111111111111'
const AUTRE = '22222222-2222-4222-8222-222222222222'
const JETON = genererJeton()

const admin = () => fauxClientService() as unknown as Parameters<typeof acces.lireEspacePartage>[0]

beforeEach(() => {
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: LIVE }],
    live_sessions_suivi: [{ live_session_id: LIVE, code: 'NXUPU9' }],
    live_participations: [{ id: 'lp1', user_id: PARTICIPANT, session_code: 'NXUPU9' }],
    formation_espaces: [
      { id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: empreinteJeton(JETON) },
    ],
    formation_ressources: [
      { id: RESSOURCE, espace_id: ESPACE, groupe: 'documents', titre: 'Stock', texte: null, demandes: [], fichier_chemin: `${ESPACE}/${RESSOURCE}.csv`, fichier_nom: 'stock.csv', ordre: 1 },
    ],
  })
})

describe('lireEspacePartage', () => {
  it('renvoie l’espace publié et ses ressources pour le bon jeton', async () => {
    const espace = await acces.lireEspacePartage(admin(), JETON)
    expect(espace).toMatchObject({ id: ESPACE, titre: 'Atelier IA' })
    expect(espace?.ressources.map((r) => r.id)).toEqual([RESSOURCE])
  })
  it('ne renvoie rien pour un jeton inconnu ou mal formé', async () => {
    expect(await acces.lireEspacePartage(admin(), genererJeton())).toBeNull()
    expect(await acces.lireEspacePartage(admin(), 'court')).toBeNull()
  })
  it('ne renvoie rien si l’espace est dépublié', async () => {
    base.tables.formation_espaces[0].publie = false
    expect(await acces.lireEspacePartage(admin(), JETON)).toBeNull()
  })
})

describe('lireEspaceDuCompte', () => {
  it('ouvre l’espace à un participant de la session', async () => {
    expect(await acces.lireEspaceDuCompte(admin(), ESPACE, PARTICIPANT)).toMatchObject({ id: ESPACE })
  })
  it('le refuse à un compte qui n’a pas suivi la session', async () => {
    expect(await acces.lireEspaceDuCompte(admin(), ESPACE, AUTRE)).toBeNull()
  })
})

describe('lireEspacesDuCompte', () => {
  it('donne l’espace publié de chaque session suivie, par code', async () => {
    expect(await acces.lireEspacesDuCompte(admin(), PARTICIPANT)).toEqual({ NXUPU9: ESPACE })
  })
})

describe('urlFichier', () => {
  it('signe l’URL d’un fichier de l’espace', async () => {
    expect(await acces.urlFichier(admin(), ESPACE, RESSOURCE)).toBe(`https://stockage.test/${ESPACE}/${RESSOURCE}.csv`)
  })
  it('refuse une ressource d’un autre espace', async () => {
    expect(await acces.urlFichier(admin(), '99999999-9999-4999-8999-999999999999', RESSOURCE)).toBeNull()
  })
})

describe('espaceDeLEntreprise', () => {
  it('ne renvoie l’espace que pour l’entreprise de sa session', async () => {
    expect(await acces.espaceDeLEntreprise(admin(), ENTREPRISE, ESPACE)).toMatchObject({ id: ESPACE })
    expect(await acces.espaceDeLEntreprise(admin(), AUTRE, ESPACE)).toBeNull()
  })
})
```

- [ ] **Step 3 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/ressources-acces.test.ts`
Expected: FAIL, « Failed to resolve import "./ressources-acces" ».

- [ ] **Step 4 : écrire l'implémentation**

```ts
import type { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton } from './bilan-jeton'
import { estUuid } from './dossier-regles'
import { estGroupe, type Espace, type Ressource } from './ressources-regles'

/**
 * Lectures des espaces de ressources. Serveur uniquement, avec la clé de
 * service. Les fonctions appelées par les pages des participants ne
 * renvoient jamais qu'un espace PUBLIÉ, désigné par un jeton valide ou par
 * une participation du compte à la session.
 */

type Admin = ReturnType<typeof createAdminClient>
type Ligne = Record<string, unknown>

export const BUCKET_RESSOURCES = 'formation-ressources'
export const MIGRATION_RESSOURCES = 'Appliquez la migration 20261225120000_formation_espaces.sql pour gérer les ressources.'
const URL_SIGNEE_SECONDES = 300

const COLONNES_ESPACE = 'id, company_session_id, titre, introduction, publie, partage_empreinte'
const COLONNES_RESSOURCE = 'id, espace_id, groupe, titre, texte, demandes, fichier_chemin, fichier_nom, ordre'

const chaine = (v: unknown) => (typeof v === 'string' ? v : null)

function versEspace(l: Ligne): Espace {
  return {
    id: String(l.id),
    company_session_id: String(l.company_session_id),
    titre: String(l.titre ?? ''),
    introduction: chaine(l.introduction),
    publie: l.publie === true,
    partage_actif: typeof l.partage_empreinte === 'string' && l.partage_empreinte.length > 0,
  }
}

function versRessource(l: Ligne): Ressource | null {
  if (!estGroupe(l.groupe)) return null
  return {
    id: String(l.id),
    espace_id: String(l.espace_id),
    groupe: l.groupe,
    titre: String(l.titre ?? ''),
    texte: chaine(l.texte),
    demandes: Array.isArray(l.demandes) ? l.demandes.filter((d): d is string => typeof d === 'string') : [],
    fichier_chemin: chaine(l.fichier_chemin),
    fichier_nom: chaine(l.fichier_nom),
    ordre: typeof l.ordre === 'number' ? l.ordre : 0,
  }
}

/** Ressources d'un ou plusieurs espaces, triées par ordre. */
export async function lireRessources(admin: Admin, espaceIds: string[]): Promise<Ressource[]> {
  if (espaceIds.length === 0) return []
  const { data } = await admin.from('formation_ressources').select(COLONNES_RESSOURCE).in('espace_id', espaceIds).limit(2000)
  return ((data ?? []) as Ligne[])
    .map(versRessource)
    .filter((r): r is Ressource => r !== null)
    .sort((a, b) => a.ordre - b.ordre)
}

export interface EspaceAdmin extends Espace {
  ressources: Ressource[]
}

/** Espaces des sessions d'une entreprise, pour la section admin. */
export async function lireEspacesEntreprise(admin: Admin, companyId: string): Promise<{ espaces: EspaceAdmin[]; erreur: string | null }> {
  const liens = await admin.from('company_sessions').select('id').eq('company_id', companyId)
  const ids = ((liens.data ?? []) as { id: string }[]).map((l) => l.id)
  if (ids.length === 0) return { espaces: [], erreur: null }
  const espaces = await admin.from('formation_espaces').select(COLONNES_ESPACE).in('company_session_id', ids)
  if (espaces.error) {
    console.error(`[ressources] espaces illisibles (${espaces.error.code})`)
    return { espaces: [], erreur: MIGRATION_RESSOURCES }
  }
  const liste = ((espaces.data ?? []) as Ligne[]).map(versEspace)
  const ressources = await lireRessources(admin, liste.map((e) => e.id))
  return { erreur: null, espaces: liste.map((e) => ({ ...e, ressources: ressources.filter((r) => r.espace_id === e.id) })) }
}

/** L'espace, s'il appartient bien à une session de cette entreprise ; sinon null. */
export async function espaceDeLEntreprise(admin: Admin, entrepriseId: string, espaceId: string): Promise<Espace | null> {
  if (!estUuid(entrepriseId) || !estUuid(espaceId)) return null
  const espace = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).maybeSingle()
  if (!espace.data) return null
  const e = versEspace(espace.data as Ligne)
  const lien = await admin.from('company_sessions').select('id').eq('id', e.company_session_id).eq('company_id', entrepriseId).maybeSingle()
  return lien.data ? e : null
}

/** Ce que voit un participant : jamais le lien de partage ni l'entreprise. */
export interface EspacePublic {
  id: string
  titre: string
  introduction: string | null
  ressources: Ressource[]
}

async function publier(admin: Admin, ligne: Ligne | null): Promise<EspacePublic | null> {
  if (!ligne || ligne.publie !== true) return null
  const e = versEspace(ligne)
  return { id: e.id, titre: e.titre, introduction: e.introduction, ressources: await lireRessources(admin, [e.id]) }
}

/** Espace publié désigné par son jeton de partage, ou null. */
export async function lireEspacePartage(admin: Admin, jeton: unknown): Promise<EspacePublic | null> {
  const empreinte = empreinteJeton(jeton)
  if (!empreinte) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('partage_empreinte', empreinte).eq('publie', true).maybeSingle()
  return publier(admin, data as Ligne | null)
}

/** Code Studia Live de la session d'un espace, ou null (événement en présentiel). */
async function codeDeLEspace(admin: Admin, companySessionId: string): Promise<string | null> {
  const lien = await admin.from('company_sessions').select('live_session_id').eq('id', companySessionId).maybeSingle()
  const liveId = (lien.data as { live_session_id: string | null } | null)?.live_session_id
  if (!liveId) return null
  const session = await admin.from('live_sessions_suivi').select('code').eq('live_session_id', liveId).maybeSingle()
  return (session.data as { code: string } | null)?.code ?? null
}

/** Espace publié, ouvert à un compte qui a participé à la session ; sinon null. */
export async function lireEspaceDuCompte(admin: Admin, espaceId: string, userId: string): Promise<EspacePublic | null> {
  if (!estUuid(espaceId) || !estUuid(userId)) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).eq('publie', true).maybeSingle()
  if (!data) return null
  const code = await codeDeLEspace(admin, String((data as Ligne).company_session_id))
  if (!code) return null
  const participation = await admin.from('live_participations').select('id').eq('user_id', userId).eq('session_code', code).limit(1)
  if (((participation.data ?? []) as Ligne[]).length === 0) return null
  return publier(admin, data as Ligne)
}

/** Pour le tableau de bord : identifiant de l'espace publié de chaque session suivie, par code de session. */
export async function lireEspacesDuCompte(admin: Admin, userId: string): Promise<Record<string, string>> {
  const participations = await admin.from('live_participations').select('session_code').eq('user_id', userId)
  const codes = [...new Set(((participations.data ?? []) as { session_code: string }[]).map((p) => p.session_code))]
  if (codes.length === 0) return {}
  const sessions = await admin.from('live_sessions_suivi').select('live_session_id, code').in('code', codes)
  const codeParLive = new Map(((sessions.data ?? []) as { live_session_id: string; code: string }[]).map((s) => [s.live_session_id, s.code]))
  if (codeParLive.size === 0) return {}
  const liens = await admin.from('company_sessions').select('id, live_session_id').in('live_session_id', [...codeParLive.keys()])
  const codeParLien = new Map(
    ((liens.data ?? []) as { id: string; live_session_id: string }[]).map((l) => [l.id, codeParLive.get(l.live_session_id) ?? '']),
  )
  if (codeParLien.size === 0) return {}
  const espaces = await admin.from('formation_espaces').select('id, company_session_id').in('company_session_id', [...codeParLien.keys()]).eq('publie', true)
  const parCode: Record<string, string> = {}
  for (const e of (espaces.data ?? []) as { id: string; company_session_id: string }[]) {
    const code = codeParLien.get(e.company_session_id)
    if (code) parCode[code] = e.id
  }
  return parCode
}

/** URL signée (5 minutes) du fichier d'une ressource de CET espace, ou null. */
export async function urlFichier(admin: Admin, espaceId: string, ressourceId: string): Promise<string | null> {
  if (!estUuid(espaceId) || !estUuid(ressourceId)) return null
  const { data } = await admin.from('formation_ressources').select('fichier_chemin, fichier_nom').eq('id', ressourceId).eq('espace_id', espaceId).maybeSingle()
  const r = data as { fichier_chemin: string | null; fichier_nom: string | null } | null
  if (!r?.fichier_chemin) return null
  const signe = await admin.storage.from(BUCKET_RESSOURCES).createSignedUrl(r.fichier_chemin, URL_SIGNEE_SECONDES, { download: r.fichier_nom ?? true })
  return signe.data?.signedUrl ?? null
}

/** Supprime du stockage les fichiers de l'espace d'une session (avant de détacher la session). */
export async function supprimerFichiersDeLaSession(admin: Admin, companySessionId: string): Promise<void> {
  const espace = await admin.from('formation_espaces').select('id').eq('company_session_id', companySessionId).maybeSingle()
  const id = (espace.data as { id: string } | null)?.id
  if (!id) return
  const chemins = (await lireRessources(admin, [id])).map((r) => r.fichier_chemin).filter((c): c is string => !!c)
  if (chemins.length > 0) await admin.storage.from(BUCKET_RESSOURCES).remove(chemins)
}
```

- [ ] **Step 5 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/ressources-acces.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 6 : commit**

```bash
git add src/lib/entreprise/test-faux-client.ts src/lib/entreprise/ressources-acces.ts src/lib/entreprise/ressources-acces.test.ts
git commit -m "feat(entreprise): add server reads for formation resource spaces"
```

---

### Task 4 : Actions serveur de l'admin

**Files:**
- Create: `src/lib/entreprise/ressources-actions.ts`
- Test: `src/lib/entreprise/ressources-actions.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const AUTRE_ENTREPRISE = '4a1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6072'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const R1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
const R2 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'

const etat = { user: null as { id: string } | null, role: null as string | null }

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: etat.user } }) },
    rpc: async () => ({ data: etat.role, error: null }),
  }),
}))
vi.mock('next/navigation', () => ({
  redirect: (vers: string) => {
    throw new Error(`REDIRECTION:${vers}`)
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const actions = await import('./ressources-actions')

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: false, partage_empreinte: null }],
    formation_ressources: [
      { id: R1, espace_id: ESPACE, groupe: 'documents', titre: 'A', texte: null, demandes: [], fichier_chemin: `${ESPACE}/${R1}.csv`, fichier_nom: 'a.csv', ordre: 1 },
      { id: R2, espace_id: ESPACE, groupe: 'documents', titre: 'B', texte: null, demandes: [], fichier_chemin: null, fichier_nom: null, ordre: 2 },
    ],
  })
  etat.user = { id: ADMIN }
  etat.role = 'admin'
})
afterEach(() => vi.restoreAllMocks())

describe('refus par rôle', () => {
  const ENTREES: [string, () => Promise<unknown>][] = [
    ['creerEspace', () => actions.creerEspace(ENTREPRISE, LIEN, { titre: 'Atelier' })],
    ['modifierEspace', () => actions.modifierEspace(ENTREPRISE, ESPACE, { titre: 'Atelier' })],
    ['publierEspace', () => actions.publierEspace(ENTREPRISE, ESPACE, true)],
    ['supprimerRessource', () => actions.supprimerRessource(ENTREPRISE, ESPACE, R1)],
    ['deplacerRessource', () => actions.deplacerRessource(ENTREPRISE, ESPACE, R2, 'haut')],
    ['genererLienPartage', () => actions.genererLienPartage(ENTREPRISE, ESPACE)],
    ['revoquerLienPartage', () => actions.revoquerLienPartage(ENTREPRISE, ESPACE)],
  ]
  it.each(ENTREES)('%s est refusé à un compte sans rôle d’équipe, avant toute lecture', async (_nom, appeler) => {
    etat.role = null
    await expect(appeler()).rejects.toThrow('REDIRECTION:/dashboard')
    expect(base.clients).toBe(0)
  })
})

describe('espace', () => {
  it('crée l’espace d’une session de l’entreprise, non publié', async () => {
    base.tables.formation_espaces = []
    const r = await actions.creerEspace(ENTREPRISE, LIEN, { titre: ' Atelier IA ' })
    expect(r.ok).toBe(true)
    expect(base.tables.formation_espaces[0]).toMatchObject({ company_session_id: LIEN, titre: 'Atelier IA', introduction: null })
  })
  it('refuse la session d’une autre entreprise', async () => {
    base.tables.formation_espaces = []
    expect((await actions.creerEspace(AUTRE_ENTREPRISE, LIEN, { titre: 'Atelier IA' })).ok).toBe(false)
    expect(base.tables.formation_espaces).toEqual([])
  })
  it('refuse d’agir sur l’espace d’une autre entreprise', async () => {
    expect((await actions.publierEspace(AUTRE_ENTREPRISE, ESPACE, true)).ok).toBe(false)
    expect(base.tables.formation_espaces[0].publie).toBe(false)
  })
  it('publie puis dépublie', async () => {
    expect((await actions.publierEspace(ENTREPRISE, ESPACE, true)).ok).toBe(true)
    expect(base.tables.formation_espaces[0].publie).toBe(true)
    await actions.publierEspace(ENTREPRISE, ESPACE, false)
    expect(base.tables.formation_espaces[0].publie).toBe(false)
  })
})

describe('lien de partage', () => {
  it('ne conserve que l’empreinte du jeton renvoyé', async () => {
    const r = await actions.genererLienPartage(ENTREPRISE, ESPACE)
    if (!r.ok) throw new Error('génération refusée')
    expect(r.jeton).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(base.tables.formation_espaces[0].partage_empreinte).toBe(empreinteJeton(r.jeton))
    expect(JSON.stringify(base.tables)).not.toContain(r.jeton)
  })
  it('la révocation efface l’empreinte', async () => {
    await actions.genererLienPartage(ENTREPRISE, ESPACE)
    await actions.revoquerLienPartage(ENTREPRISE, ESPACE)
    expect(base.tables.formation_espaces[0].partage_empreinte).toBeNull()
  })
})

describe('ressources', () => {
  it('supprime la ressource et son fichier', async () => {
    expect((await actions.supprimerRessource(ENTREPRISE, ESPACE, R1)).ok).toBe(true)
    expect(base.tables.formation_ressources.map((r) => r.id)).toEqual([R2])
    expect(base.supprimes).toEqual([`${ESPACE}/${R1}.csv`])
  })
  it('monte une ressource en échangeant son ordre avec la précédente', async () => {
    expect((await actions.deplacerRessource(ENTREPRISE, ESPACE, R2, 'haut')).ok).toBe(true)
    const ordre = Object.fromEntries(base.tables.formation_ressources.map((r) => [r.id, r.ordre]))
    expect(ordre).toEqual({ [R1]: 2, [R2]: 1 })
  })
  it('ne fait rien pour la première ressource que l’on monte', async () => {
    expect((await actions.deplacerRessource(ENTREPRISE, ESPACE, R1, 'haut')).ok).toBe(true)
    expect(base.tables.formation_ressources.find((r) => r.id === R1)?.ordre).toBe(1)
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/ressources-actions.test.ts`
Expected: FAIL, « Failed to resolve import "./ressources-actions" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { estUuid } from './dossier-regles'
import { BUCKET_RESSOURCES, espaceDeLEntreprise, lireRessources, MIGRATION_RESSOURCES } from './ressources-acces'
import { lireEspaceInput } from './ressources-regles'

/**
 * Actions de l'admin sur les espaces de ressources d'un dossier entreprise.
 * Chaque action commence par requireAdmin(), puis vérifie que l'espace
 * appartient bien à une session de l'entreprise désignée.
 * L'envoi de fichiers passe par la route /api/admin/entreprise/[id]/ressources.
 */

type Echec = { ok: false; error: string }
const INTROUVABLE: Echec = { ok: false, error: 'Espace introuvable pour cette entreprise.' }
const ABSENT = new Set(['42P01', '42703', 'PGRST204', 'PGRST205'])
const echecBase = (code: string | undefined): Echec => ({
  ok: false,
  error: code && ABSENT.has(code) ? MIGRATION_RESSOURCES : 'Enregistrement impossible. Réessayez dans un instant.',
})
const revalider = (entrepriseId: string) => revalidatePath(`/admin/entreprise/${entrepriseId}`)

/** Crée l'espace (non publié) d'une session rattachée à l'entreprise. */
export async function creerEspace(entrepriseId: string, lienId: string, saisie: unknown): Promise<{ ok: true; id: string } | Echec> {
  await requireAdmin()
  if (!estUuid(entrepriseId) || !estUuid(lienId)) return INTROUVABLE
  const lu = lireEspaceInput(saisie)
  if (!lu.ok) return lu
  const admin = createAdminClient()
  const lien = await admin.from('company_sessions').select('id').eq('id', lienId).eq('company_id', entrepriseId).maybeSingle()
  if (!lien.data) return { ok: false, error: 'Cette session n’est pas rattachée à l’entreprise.' }
  const { data, error } = await admin.from('formation_espaces').insert({ company_session_id: lienId, ...lu.valeurs }).select('id').single()
  if (error || !data) {
    console.error(`[ressources] création impossible (${error?.code})`)
    return error?.code === '23505' ? { ok: false, error: 'Cette session a déjà un espace.' } : echecBase(error?.code)
  }
  revalider(entrepriseId)
  return { ok: true, id: (data as { id: string }).id }
}

export async function modifierEspace(entrepriseId: string, espaceId: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const lu = lireEspaceInput(saisie)
  if (!lu.ok) return lu
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update(lu.valeurs).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/** Publie ou dépublie : un espace dépublié n'est plus lisible par aucun lien. */
export async function publierEspace(entrepriseId: string, espaceId: string, publie: boolean): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update({ publie: publie === true }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/**
 * Génère un nouveau lien de partage et invalide le précédent. Le jeton en
 * clair n'est renvoyé qu'ici : seule son empreinte est conservée.
 */
export async function genererLienPartage(entrepriseId: string, espaceId: string): Promise<{ ok: true; jeton: string } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const jeton = genererJeton()
  const { error } = await admin.from('formation_espaces').update({ partage_empreinte: empreinteJeton(jeton) }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true, jeton }
}

export async function revoquerLienPartage(entrepriseId: string, espaceId: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const { error } = await admin.from('formation_espaces').update({ partage_empreinte: null }).eq('id', espaceId)
  if (error) return echecBase(error.code)
  revalider(entrepriseId)
  return { ok: true }
}

/** Supprime une ressource et son fichier. */
export async function supprimerRessource(entrepriseId: string, espaceId: string, ressourceId: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!estUuid(ressourceId) || !(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const cible = (await lireRessources(admin, [espaceId])).find((r) => r.id === ressourceId)
  if (!cible) return { ok: false, error: 'Cette ressource n’existe plus.' }
  const { error } = await admin.from('formation_ressources').delete().eq('id', ressourceId).eq('espace_id', espaceId)
  if (error) return echecBase(error.code)
  if (cible.fichier_chemin) await admin.storage.from(BUCKET_RESSOURCES).remove([cible.fichier_chemin])
  revalider(entrepriseId)
  return { ok: true }
}

/** Monte ou descend une ressource dans sa rubrique, en échangeant son ordre avec sa voisine. */
export async function deplacerRessource(
  entrepriseId: string,
  espaceId: string,
  ressourceId: string,
  sens: 'haut' | 'bas',
): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const admin = createAdminClient()
  if (!estUuid(ressourceId) || !(await espaceDeLEntreprise(admin, entrepriseId, espaceId))) return INTROUVABLE
  const toutes = await lireRessources(admin, [espaceId])
  const cible = toutes.find((r) => r.id === ressourceId)
  if (!cible) return { ok: false, error: 'Cette ressource n’existe plus.' }
  const rubrique = toutes.filter((r) => r.groupe === cible.groupe)
  const voisine = rubrique[rubrique.indexOf(cible) + (sens === 'haut' ? -1 : 1)]
  if (!voisine) return { ok: true }
  // Deux ressources de même ordre (anciennes données) : la voisine prend la place d'à côté.
  const ordreVoisine = voisine.ordre === cible.ordre ? cible.ordre + (sens === 'haut' ? 1 : -1) : cible.ordre
  const a = await admin.from('formation_ressources').update({ ordre: voisine.ordre }).eq('id', cible.id)
  const b = await admin.from('formation_ressources').update({ ordre: ordreVoisine }).eq('id', voisine.id)
  if (a.error || b.error) return echecBase(a.error?.code ?? b.error?.code)
  revalider(entrepriseId)
  return { ok: true }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/ressources-actions.test.ts`
Expected: PASS, 16 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/ressources-actions.ts src/lib/entreprise/ressources-actions.test.ts
git commit -m "feat(entreprise): add admin actions for formation resource spaces"
```

---

### Task 5 : Envoi de fichiers par l'admin

Les actions serveur de Next sont limitées à 1 Mo par défaut ; les fichiers vont jusqu'à 10 Mo. L'envoi passe donc par une route.

**Files:**
- Create: `src/lib/entreprise/ressources-enregistrement.ts`
- Test: `src/lib/entreprise/ressources-enregistrement.test.ts`
- Create: `src/app/api/admin/entreprise/[id]/ressources/route.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const { enregistrerRessource } = await import('./ressources-enregistrement')

const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const admin = () => fauxClientService() as unknown as Parameters<typeof enregistrerRessource>[0]
const fichier = (nom: string, contenu = 'a;b') => new File([contenu], nom, { type: 'text/csv' })

beforeEach(() => {
  reinitialiser({
    formation_ressources: [{ id: 'r0', espace_id: ESPACE, groupe: 'documents', titre: 'Ancien', demandes: [], ordre: 4 }],
  })
})

describe('enregistrerRessource', () => {
  it('range la ressource à la fin de sa rubrique et envoie le fichier sous un nom neutre', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'documents', titre: 'Stock' }, fichier('État du stock.csv'))
    if (!r.ok) throw new Error(r.error)
    const creee = base.tables.formation_ressources.find((l) => l.id === r.id)
    expect(creee).toMatchObject({ titre: 'Stock', ordre: 5, fichier_nom: 'État du stock.csv', fichier_chemin: `${ESPACE}/${r.id}.csv` })
    expect(base.fichiers).toEqual([`${ESPACE}/${r.id}.csv`])
  })
  it('refuse un fichier d’un type non prévu sans rien créer', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'documents', titre: 'Macro' }, fichier('macro.exe'))
    expect(r.ok).toBe(false)
    expect(base.tables.formation_ressources).toHaveLength(1)
    expect(base.fichiers).toEqual([])
  })
  it('refuse une ressource sans texte, sans demande et sans fichier', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'exercices', titre: 'Vide' }, null)
    expect(r).toEqual({ ok: false, error: 'Ajoutez un texte, des demandes ou un fichier.' })
  })
  it('accepte des demandes seules', async () => {
    const r = await enregistrerRessource(admin(), ESPACE, { groupe: 'demandes', titre: 'Les 10', demandes: 'a\nb' }, null)
    expect(r.ok).toBe(true)
    expect(base.tables.formation_ressources.at(-1)).toMatchObject({ demandes: ['a', 'b'], ordre: 1 })
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/ressources-enregistrement.test.ts`
Expected: FAIL, « Failed to resolve import "./ressources-enregistrement" ».

- [ ] **Step 3 : écrire l'enregistrement**

```ts
import type { createAdminClient } from '@/lib/supabase/admin'
import { BUCKET_RESSOURCES, lireRessources } from './ressources-acces'
import { cheminFichier, lireRessourceInput, validerFichier } from './ressources-regles'

/**
 * Crée une ressource et, s'il y en a un, envoie son fichier dans le bucket
 * privé. Serveur uniquement : l'appelant a déjà vérifié le rôle admin et
 * l'appartenance de l'espace à l'entreprise.
 */

type Admin = ReturnType<typeof createAdminClient>
type Echec = { ok: false; error: string }

export async function enregistrerRessource(
  admin: Admin,
  espaceId: string,
  saisie: unknown,
  fichier: File | null,
): Promise<{ ok: true; id: string } | Echec> {
  const lu = lireRessourceInput(saisie)
  if (!lu.ok) return lu
  const controle = fichier ? validerFichier(fichier) : null
  if (controle && !controle.ok) return controle
  if (!fichier && !lu.valeurs.texte && lu.valeurs.demandes.length === 0) {
    return { ok: false, error: 'Ajoutez un texte, des demandes ou un fichier.' }
  }

  const rubrique = (await lireRessources(admin, [espaceId])).filter((r) => r.groupe === lu.valeurs.groupe)
  const ordre = rubrique.reduce((max, r) => Math.max(max, r.ordre), 0) + 1
  const { data, error } = await admin.from('formation_ressources').insert({ espace_id: espaceId, ...lu.valeurs, ordre }).select('id').single()
  if (error || !data) {
    console.error(`[ressources] ressource non créée (${error?.code})`)
    return { ok: false, error: 'Enregistrement impossible. Réessayez dans un instant.' }
  }
  const id = (data as { id: string }).id
  if (!fichier || !controle?.ok) return { ok: true, id }

  const chemin = cheminFichier(espaceId, id, controle.extension)
  const envoi = await admin.storage
    .from(BUCKET_RESSOURCES)
    .upload(chemin, Buffer.from(await fichier.arrayBuffer()), { contentType: fichier.type || 'application/octet-stream', upsert: false })
  if (envoi.error) {
    // Pas de ressource sans son fichier : on retire la ligne qui vient d'être créée.
    await admin.from('formation_ressources').delete().eq('id', id)
    console.error('[ressources] envoi du fichier impossible')
    return { ok: false, error: 'Le fichier n’a pas pu être enregistré. Réessayez.' }
  }
  await admin.from('formation_ressources').update({ fichier_chemin: chemin, fichier_nom: fichier.name.slice(0, 160) }).eq('id', id)
  return { ok: true, id }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/ressources-enregistrement.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5 : écrire la route d'envoi**

Un seul fichier : la ressource prend le titre saisi. Plusieurs fichiers : une ressource par fichier, titrée par le nom du fichier sans extension, dans la rubrique choisie.

```ts
import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { espaceDeLEntreprise } from '@/lib/entreprise/ressources-acces'
import { enregistrerRessource } from '@/lib/entreprise/ressources-enregistrement'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const FICHIERS_MAX = 12
const sansExtension = (nom: string) => nom.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()

/**
 * POST /api/admin/entreprise/[id]/ressources — ajoute une ou plusieurs
 * ressources à un espace (formulaire multipart). Admin uniquement.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  // Un formulaire d'un autre site ne doit pas pouvoir écrire ici.
  const origine = request.headers.get('origin')
  if (origine && new URL(origine).host !== request.headers.get('host')) {
    return NextResponse.json({ ok: false, error: 'Origine refusée.' }, { status: 403 })
  }

  const form = await request.formData()
  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, id, String(form.get('espace_id') ?? ''))
  if (!espace) return NextResponse.json({ ok: false, error: 'Espace introuvable pour cette entreprise.' }, { status: 404 })

  const fichiers = form.getAll('fichiers').filter((f): f is File => f instanceof File && f.size > 0)
  if (fichiers.length > FICHIERS_MAX) {
    return NextResponse.json({ ok: false, error: `Envoyez ${FICHIERS_MAX} fichiers au plus à la fois.` }, { status: 400 })
  }
  const saisie = { groupe: form.get('groupe'), titre: form.get('titre'), texte: form.get('texte'), demandes: form.get('demandes') }

  let ajoutees = 0
  const erreurs: string[] = []
  if (fichiers.length <= 1) {
    const r = await enregistrerRessource(admin, espace.id, saisie, fichiers[0] ?? null)
    if (r.ok) ajoutees = 1
    else erreurs.push(r.error)
  } else {
    for (const fichier of fichiers) {
      const r = await enregistrerRessource(admin, espace.id, { groupe: saisie.groupe, titre: sansExtension(fichier.name) }, fichier)
      if (r.ok) ajoutees++
      else erreurs.push(`${fichier.name} : ${r.error}`)
    }
  }
  if (ajoutees > 0) revalidatePath(`/admin/entreprise/${id}`)
  return NextResponse.json({ ok: erreurs.length === 0, ajoutees, error: erreurs.join(' ') || undefined }, { status: ajoutees > 0 ? 200 : 400 })
}
```

- [ ] **Step 6 : vérifier les types**

Run: `npx tsc --noEmit`
Expected: aucune erreur.

- [ ] **Step 7 : commit**

```bash
git add src/lib/entreprise/ressources-enregistrement.ts src/lib/entreprise/ressources-enregistrement.test.ts "src/app/api/admin/entreprise/[id]/ressources/route.ts"
git commit -m "feat(entreprise): add file upload route for formation resources"
```

---

### Task 6 : Page du participant par lien

**Files:**
- Create: `src/components/entreprise/CopierDemande.tsx`
- Create: `src/components/entreprise/RessourcesView.tsx`
- Create: `src/app/ressources/[jeton]/page.tsx`
- Create: `src/app/ressources/[jeton]/fichier/[id]/route.ts`

- [ ] **Step 1 : bouton « Copier »**

```tsx
'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Une demande prête à l'emploi, avec son bouton de copie. */
export function CopierDemande({ texte }: { texte: string }) {
  const [copie, setCopie] = useState(false)
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte)
      setCopie(true)
      setTimeout(() => setCopie(false), 2000)
    } catch {
      // Presse-papiers refusé (navigateur ancien) : le texte reste sélectionnable.
    }
  }
  return (
    <div className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="min-w-0 flex-1 select-all whitespace-pre-wrap text-[15px] text-gray-800">{texte}</p>
      <button
        type="button"
        onClick={copier}
        className="inline-flex min-h-[44px] flex-shrink-0 items-center gap-1.5 rounded-lg bg-[#e97e42] px-3 text-sm font-semibold text-white hover:opacity-90"
      >
        {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        <span aria-live="polite">{copie ? 'Copié' : 'Copier'}</span>
      </button>
    </div>
  )
}
```

- [ ] **Step 2 : vue des ressources (composant serveur)**

`baseFichier` est le préfixe du lien de téléchargement : `/ressources/<jeton>/fichier` ou `/dashboard/ressources/<espaceId>/fichier`.

```tsx
import type { ReactNode } from 'react'
import { Download } from 'lucide-react'
import { CopierDemande } from '@/components/entreprise/CopierDemande'
import type { EspacePublic } from '@/lib/entreprise/ressources-acces'
import { grouperRessources } from '@/lib/entreprise/ressources-regles'

/**
 * Espace de ressources d'une formation, vu par un participant : la fiche,
 * les demandes à copier, les exercices et les documents. Lecture seule.
 */
export function RessourcesView({ espace, baseFichier, entete }: { espace: EspacePublic; baseFichier: string; entete?: ReactNode }) {
  const groupes = grouperRessources(espace.ressources)
  return (
    <main className="min-h-screen bg-slate-50 sm:py-8">
      <article className="mx-auto max-w-2xl space-y-7 bg-white px-6 py-7 sm:rounded-3xl sm:border sm:px-9">
        <header>
          <p className="text-sm font-semibold text-[#a84d16]">Studia Academy · vos ressources</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{espace.titre}</h1>
          {espace.introduction && <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-gray-700">{espace.introduction}</p>}
        </header>

        {entete}

        {groupes.length === 0 && <p className="text-sm text-gray-600">Les ressources arrivent bientôt.</p>}

        {groupes.map((g) => (
          <section key={g.groupe} aria-labelledby={`groupe-${g.groupe}`}>
            <h2 id={`groupe-${g.groupe}`} className="mb-3 text-lg font-bold text-gray-900">{g.libelle}</h2>
            <ul className="space-y-4">
              {g.ressources.map((r) => (
                <li key={r.id} className="space-y-2">
                  <h3 className="font-semibold text-gray-900">{r.titre}</h3>
                  {r.texte && <p className="whitespace-pre-wrap text-[15px] text-gray-700">{r.texte}</p>}
                  {r.demandes.map((d) => (
                    <CopierDemande key={d} texte={d} />
                  ))}
                  {r.fichier_chemin && (
                    <a
                      href={`${baseFichier}/${r.id}`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-800 hover:border-[#e97e42]"
                    >
                      <Download className="h-4 w-4" />
                      {r.fichier_nom ?? 'Télécharger'}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <footer className="border-t pt-5 text-xs text-gray-500">
          Cette page est réservée aux participants de la formation. Vos réponses sont lues par l’équipe Studia Academy. Votre
          entreprise ne reçoit que des chiffres d’ensemble, jamais votre nom.
        </footer>
      </article>
    </main>
  )
}
```

- [ ] **Step 3 : page publique**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { lireEspacePartage } from '@/lib/entreprise/ressources-acces'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

// Page réservée aux participants, par lien : jamais indexée.
export const metadata: Metadata = {
  title: 'Vos ressources de formation — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

// Les participants d'une même entreprise partagent souvent une adresse IP.
const LECTURES_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }

function Indisponible({ titre, detail }: { titre: string; detail: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md rounded-2xl border bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
        <h1 className="mt-3 text-xl font-bold text-gray-900">{titre}</h1>
        <p className="mt-2 text-sm text-gray-600">{detail}</p>
      </div>
    </main>
  )
}

/** Espace de ressources d'une formation, ouvert par son lien de partage. */
export default async function RessourcesPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  if (!(await consumeRateLimit(`ressources:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return <Indisponible titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const espace = await lireEspacePartage(createAdminClient(), jeton)
  if (!espace) {
    return <Indisponible titre="Ce lien n’est plus valable" detail="Demandez le lien à jour à la personne qui vous l’a transmis." />
  }
  return <RessourcesView espace={espace} baseFichier={`/ressources/${jeton}/fichier`} />
}
```

- [ ] **Step 4 : route de téléchargement**

```ts
import { NextResponse } from 'next/server'
import { lireEspacePartage, urlFichier } from '@/lib/entreprise/ressources-acces'
import { clientIpFrom, consumeRateLimit, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const TELECHARGEMENTS_PAR_IP: RateLimitRule = { limit: 600, windowSeconds: 3600 }

/**
 * GET /ressources/[jeton]/fichier/[id] — vérifie le jeton, puis redirige
 * vers une URL signée de 5 minutes. Le bucket n'est jamais exposé.
 */
export async function GET(request: Request, { params }: { params: Promise<{ jeton: string; id: string }> }) {
  const { jeton, id } = await params
  if (!(await consumeRateLimit(`ressources-fichier:${clientIpFrom(request.headers)}`, TELECHARGEMENTS_PAR_IP))) {
    return new NextResponse('Trop de demandes. Réessayez dans quelques minutes.', { status: 429 })
  }
  const admin = createAdminClient()
  const espace = await lireEspacePartage(admin, jeton)
  const url = espace ? await urlFichier(admin, espace.id, id) : null
  if (!url) return new NextResponse('Fichier indisponible.', { status: 404 })
  return NextResponse.redirect(url, { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
}
```

- [ ] **Step 5 : vérifier types et lint**

Run: `npx tsc --noEmit && npx eslint src/app/ressources src/components/entreprise/RessourcesView.tsx src/components/entreprise/CopierDemande.tsx`
Expected: aucune erreur.

- [ ] **Step 6 : commit**

```bash
git add src/components/entreprise/CopierDemande.tsx src/components/entreprise/RessourcesView.tsx src/app/ressources
git commit -m "feat(entreprise): add participant resources page opened by share link"
```

---

### Task 7 : Section admin du dossier entreprise

**Files:**
- Create: `src/components/admin/EntrepriseRessources.tsx`
- Modify: `src/app/(admin)/admin/entreprise/[id]/page.tsx`

- [ ] **Step 1 : écrire le composant**

```tsx
'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Copy, ExternalLink, Link2, Link2Off, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SessionEntreprise } from '@/lib/entreprise/dossier-regles'
import type { EspaceAdmin } from '@/lib/entreprise/ressources-acces'
import {
  creerEspace, deplacerRessource, genererLienPartage, modifierEspace, publierEspace, revoquerLienPartage, supprimerRessource,
} from '@/lib/entreprise/ressources-actions'
import { GROUPES, grouperRessources, LIBELLE_GROUPE } from '@/lib/entreprise/ressources-regles'

type Info = { ok: boolean; texte: string } | null

/** Section « Ressources et suivi » : un espace de ressources par session rattachée. */
export function EntrepriseRessources({
  entrepriseId, sessions, espaces, erreur,
}: {
  entrepriseId: string
  sessions: SessionEntreprise[]
  espaces: EspaceAdmin[]
  erreur: string | null
}) {
  return (
    <section className="rounded-2xl border bg-white">
      <div className="border-b p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Ressources et suivi</h2>
        <p className="text-xs text-muted-foreground">
          Ce que les participants retrouvent après la formation : fiche, demandes à copier, exercices, documents.
        </p>
      </div>
      {erreur && <p className="p-4 text-sm text-red-700">{erreur}</p>}
      {!erreur && sessions.length === 0 && <p className="p-4 text-sm text-gray-600">Rattachez d’abord une session à l’entreprise.</p>}
      <div className="divide-y">
        {sessions.map((s) => (
          <EspaceDeSession
            key={s.lien_id}
            entrepriseId={entrepriseId}
            session={s}
            espace={espaces.find((e) => e.company_session_id === s.lien_id) ?? null}
          />
        ))}
      </div>
    </section>
  )
}

function EspaceDeSession({ entrepriseId, session, espace }: { entrepriseId: string; session: SessionEntreprise; espace: EspaceAdmin | null }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [info, setInfo] = useState<Info>(null)
  const [lien, setLien] = useState<string | null>(null)
  const [titre, setTitre] = useState(espace?.titre ?? session.titre)
  const [introduction, setIntroduction] = useState(espace?.introduction ?? '')
  const [envoi, setEnvoi] = useState(false)

  const lancer = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, succes: string) =>
    demarrer(async () => {
      const r = await action()
      setInfo(r.ok ? { ok: true, texte: succes } : { ok: false, texte: r.error })
      if (r.ok) router.refresh()
    })

  if (!espace) {
    return (
      <div className="flex flex-wrap items-center gap-3 p-4">
        <p className="min-w-0 flex-1 text-sm text-gray-800">{session.titre}</p>
        <Button size="sm" disabled={enCours} onClick={() => lancer(() => creerEspace(entrepriseId, session.lien_id, { titre: session.titre }), 'Espace créé.')}>
          <Plus className="mr-2 h-4 w-4" />
          Créer l’espace de ressources
        </Button>
        {info && !info.ok && <p className="w-full text-sm text-red-700">{info.texte}</p>}
      </div>
    )
  }

  const creerLien = () =>
    demarrer(async () => {
      const r = await genererLienPartage(entrepriseId, espace.id)
      if (!r.ok) return setInfo({ ok: false, texte: r.error })
      setLien(`${window.location.origin}/ressources/${r.jeton}`)
      setInfo({ ok: true, texte: 'Nouveau lien généré. Copiez-le maintenant : il ne sera plus affiché. L’ancien lien ne fonctionne plus.' })
      router.refresh()
    })

  const ajouter = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formulaire = e.currentTarget
    setEnvoi(true)
    setInfo(null)
    try {
      const donnees = new FormData(formulaire)
      donnees.set('espace_id', espace.id)
      const reponse = await fetch(`/api/admin/entreprise/${entrepriseId}/ressources`, { method: 'POST', body: donnees })
      const r = (await reponse.json()) as { ok: boolean; ajoutees?: number; error?: string }
      const n = r.ajoutees ?? 0
      setInfo({ ok: r.ok, texte: [n > 0 ? `${n} ressource${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.` : '', r.error ?? ''].filter(Boolean).join(' ') })
      if (n > 0) {
        formulaire.reset()
        router.refresh()
      }
    } catch {
      setInfo({ ok: false, texte: 'Envoi impossible. Vérifiez la connexion et réessayez.' })
    } finally {
      setEnvoi(false)
    }
  }

  const occupe = enCours || envoi
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 font-semibold text-gray-900">{session.titre}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${espace.publie ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
          {espace.publie ? 'Publié' : 'Non publié'}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={occupe}
          onClick={() => lancer(() => publierEspace(entrepriseId, espace.id, !espace.publie), espace.publie ? 'Espace dépublié : les liens ne s’ouvrent plus.' : 'Espace publié.')}
        >
          {espace.publie ? 'Dépublier' : 'Publier'}
        </Button>
      </div>

      {info && (
        <div role="status" className={`rounded-xl border p-3 text-sm ${info.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {info.texte}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <div className="space-y-2">
          <Input aria-label="Titre de l’espace" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={160} />
          <textarea
            aria-label="Introduction"
            value={introduction}
            onChange={(e) => setIntroduction(e.target.value)}
            maxLength={600}
            rows={2}
            placeholder="Deux ou trois lignes en tête de page (facultatif)"
            className="w-full rounded-md border px-3 py-2 text-sm"
          />
        </div>
        <Button size="sm" variant="outline" disabled={occupe} onClick={() => lancer(() => modifierEspace(entrepriseId, espace.id, { titre, introduction }), 'Titre et introduction enregistrés.')}>
          Enregistrer
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 p-3 text-sm">
        <Link2 className="h-4 w-4 text-gray-500" />
        <span className="min-w-0 flex-1 text-gray-700">
          {lien ? <span className="break-all font-mono text-xs">{lien}</span> : espace.partage_actif ? 'Un lien de partage est actif.' : 'Aucun lien de partage.'}
        </span>
        {lien && (
          <>
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(lien)}>
              <Copy className="mr-2 h-4 w-4" />
              Copier
            </Button>
            <a href={lien} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-[#a84d16]">
              <ExternalLink className="h-4 w-4" />
              Aperçu
            </a>
          </>
        )}
        <Button size="sm" variant="outline" disabled={occupe} onClick={creerLien}>
          {espace.partage_actif ? 'Remplacer le lien' : 'Générer un lien'}
        </Button>
        {espace.partage_actif && (
          <Button size="sm" variant="outline" disabled={occupe} onClick={() => { setLien(null); lancer(() => revoquerLienPartage(entrepriseId, espace.id), 'Lien de partage révoqué.') }}>
            <Link2Off className="mr-2 h-4 w-4" />
            Révoquer
          </Button>
        )}
      </div>

      {grouperRessources(espace.ressources).map((g) => (
        <div key={g.groupe}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{g.libelle} ({g.ressources.length})</h3>
          <ul className="divide-y rounded-xl border">
            {g.ressources.map((r, i) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-gray-800">
                  {r.titre}
                  <span className="ml-2 text-xs text-gray-500">
                    {[r.demandes.length > 0 && `${r.demandes.length} demande${r.demandes.length > 1 ? 's' : ''}`, r.fichier_nom].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Button size="icon" variant="ghost" aria-label={`Monter ${r.titre}`} disabled={occupe || i === 0} onClick={() => lancer(() => deplacerRessource(entrepriseId, espace.id, r.id, 'haut'), 'Ordre modifié.')}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" aria-label={`Descendre ${r.titre}`} disabled={occupe || i === g.ressources.length - 1} onClick={() => lancer(() => deplacerRessource(entrepriseId, espace.id, r.id, 'bas'), 'Ordre modifié.')}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Supprimer ${r.titre}`}
                  disabled={occupe}
                  onClick={() => {
                    if (window.confirm(`Supprimer « ${r.titre} » ?`)) lancer(() => supprimerRessource(entrepriseId, espace.id, r.id), 'Ressource supprimée.')
                  }}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <form onSubmit={ajouter} className="space-y-2 rounded-xl border border-dashed p-3">
        <p className="text-sm font-semibold text-gray-900">Ajouter une ressource</p>
        <p className="rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-900">
          N’ajoutez jamais un document interne réel du client : uniquement des supports de formation et des documents fictifs.
        </p>
        <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
          <select name="groupe" aria-label="Rubrique" defaultValue="demandes" className="rounded-md border px-3 py-2 text-sm">
            {GROUPES.map((g) => (
              <option key={g} value={g}>{LIBELLE_GROUPE[g]}</option>
            ))}
          </select>
          <Input name="titre" aria-label="Titre" placeholder="Titre (inutile si vous envoyez plusieurs fichiers)" maxLength={160} />
        </div>
        <textarea name="texte" aria-label="Texte" rows={2} maxLength={2000} placeholder="Consigne ou note (facultatif)" className="w-full rounded-md border px-3 py-2 text-sm" />
        <textarea name="demandes" aria-label="Demandes" rows={3} placeholder="Demandes à copier, une par ligne (facultatif)" className="w-full rounded-md border px-3 py-2 text-sm" />
        <input name="fichiers" type="file" multiple accept=".pdf,.txt,.csv,.xlsx,.docx" aria-label="Fichiers" className="block w-full text-sm" />
        <p className="text-xs text-gray-500">pdf, txt, csv, xlsx ou docx, 10 Mo au plus. Plusieurs fichiers : une ressource par fichier, titrée par son nom.</p>
        <Button type="submit" size="sm" disabled={occupe}>
          {envoi ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          Ajouter
        </Button>
      </form>
    </div>
  )
}
```

- [ ] **Step 2 : brancher la section dans la page du dossier**

Dans `src/app/(admin)/admin/entreprise/[id]/page.tsx` :

Ajouter aux imports :

```tsx
import { EntrepriseRessources } from '@/components/admin/EntrepriseRessources'
import { lireEspacesEntreprise } from '@/lib/entreprise/ressources-acces'
```

Ajouter `lireEspacesEntreprise(admin, id)` comme dernier élément du `Promise.all` existant, et `ressources` comme dernier nom du tableau déstructuré :

```tsx
  const [dossier, disponibles, responsables, propositions, formations, bilans, devis, synthese, ressources] = await Promise.all([
    // ... les appels existants, inchangés ...
    lireEspacesEntreprise(admin, id),
  ])
```

Insérer la section juste après `<EntrepriseSessions ... />` :

```tsx
      <EntrepriseSessions entrepriseId={id} sessions={sessions} disponibles={disponibles} />
      <EntrepriseRessources entrepriseId={id} sessions={sessions} espaces={ressources.espaces} erreur={ressources.erreur} />
```

- [ ] **Step 3 : vérifier que le test existant du dossier passe toujours**

Run: `npx vitest run src/lib/entreprise/dossier-actions.test.ts && npx tsc --noEmit`
Expected: PASS (ce test rend la page du dossier ; son faux client renvoie une liste vide pour `formation_espaces`), aucune erreur de type.

- [ ] **Step 4 : commit**

```bash
git add src/components/admin/EntrepriseRessources.tsx "src/app/(admin)/admin/entreprise/[id]/page.tsx"
git commit -m "feat(admin): add resources section to the company file"
```

---

### Task 8 : Accès depuis le tableau de bord du participant

**Files:**
- Create: `src/lib/entreprise/ressources-participant-actions.ts`
- Create: `src/app/(dashboard)/dashboard/ressources/[espaceId]/page.tsx`
- Create: `src/app/(dashboard)/dashboard/ressources/[espaceId]/fichier/[id]/route.ts`
- Modify: `src/components/dashboard/DashboardLiveSessions.tsx`

- [ ] **Step 1 : action serveur « mes espaces »**

```ts
'use server'

import { lireEspacesDuCompte } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

/**
 * Espaces de ressources publiés des sessions suivies par le compte
 * connecté, par code de session. Ne renvoie que des identifiants d'espace.
 */
export async function lireMesEspaces(): Promise<Record<string, string>> {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return {}
  return lireEspacesDuCompte(createAdminClient(), data.user.id)
}
```

- [ ] **Step 2 : page connectée**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { RessourcesView } from '@/components/entreprise/RessourcesView'
import { lireEspaceDuCompte } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Mes ressources de formation — Studia Academy', robots: { index: false, follow: false } }

/** Espace de ressources d'une session suivie par le compte connecté. */
export default async function MesRessourcesPage({ params }: { params: Promise<{ espaceId: string }> }) {
  const { espaceId } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/login')
  const espace = await lireEspaceDuCompte(createAdminClient(), espaceId, data.user.id)
  if (!espace) notFound()
  return <RessourcesView espace={espace} baseFichier={`/dashboard/ressources/${espaceId}/fichier`} />
}
```

- [ ] **Step 3 : téléchargement connecté**

```ts
import { NextResponse } from 'next/server'
import { lireEspaceDuCompte, urlFichier } from '@/lib/entreprise/ressources-acces'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /dashboard/ressources/[espaceId]/fichier/[id] — réservé aux participants de la session. */
export async function GET(_request: Request, { params }: { params: Promise<{ espaceId: string; id: string }> }) {
  const { espaceId, id } = await params
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return new NextResponse('Connexion requise.', { status: 401 })
  const admin = createAdminClient()
  const espace = await lireEspaceDuCompte(admin, espaceId, data.user.id)
  const url = espace ? await urlFichier(admin, espace.id, id) : null
  if (!url) return new NextResponse('Fichier indisponible.', { status: 404 })
  return NextResponse.redirect(url, { headers: { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } })
}
```

- [ ] **Step 4 : bouton « Mes ressources » sur la carte de session**

Dans `src/components/dashboard/DashboardLiveSessions.tsx` :

Remplacer la ligne d'import des icônes et ajouter les deux imports :

```tsx
import Link from 'next/link'
import { FolderOpen, Presentation, PlayCircle } from 'lucide-react'
import { lireMesEspaces } from '@/lib/entreprise/ressources-participant-actions'
```

Ajouter `session_code: string` à l'interface `LiveParticipation`, et `session_code` dans la liste du `.select(...)` :

```tsx
        .select('id, session_titre, session_code, formation_label, date_formation, score, rang, nb_participants, lien_finale')
```

Ajouter l'état des espaces sous `const [items, setItems] = ...` :

```tsx
  const [espaces, setEspaces] = useState<Record<string, string>>({})
```

Dans l'effet, juste après `if (actif) setItems(...)` :

```tsx
      // Les espaces ne sont lisibles que côté serveur (tables sans politique RLS).
      const mesEspaces = await lireMesEspaces().catch(() => ({}))
      if (actif) setEspaces(mesEspaces)
```

Dans la carte, juste avant le bloc `{p.lien_finale && (` :

```tsx
            {espaces[p.session_code] && (
              <Link
                href={`/dashboard/ressources/${espaces[p.session_code]}`}
                className="inline-flex items-center gap-1 rounded-lg border border-[#e97e42] px-3 py-1.5 text-sm font-semibold text-[#a84d16] hover:bg-[#fff7ed]"
              >
                <FolderOpen className="h-4 w-4" /> Mes ressources
              </Link>
            )}
```

- [ ] **Step 5 : vérifier types et lint**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/dashboard/ressources" src/components/dashboard/DashboardLiveSessions.tsx src/lib/entreprise/ressources-participant-actions.ts`
Expected: aucune erreur.

- [ ] **Step 6 : commit**

```bash
git add src/lib/entreprise/ressources-participant-actions.ts "src/app/(dashboard)/dashboard/ressources" src/components/dashboard/DashboardLiveSessions.tsx
git commit -m "feat(dashboard): open formation resources from the participant dashboard"
```

---

### Task 9 : Détacher une session supprime les fichiers de son espace

La suppression en cascade efface les lignes, pas les fichiers du bucket.

**Files:**
- Modify: `src/lib/entreprise/dossier-actions.ts` (fonction `detacherSession`)
- Modify: `src/lib/entreprise/ressources-actions.test.ts`
- Modify: `src/components/admin/EntrepriseDossier.tsx` (dialogue de détachement)

- [ ] **Step 1 : ajouter le test**

À la fin de `src/lib/entreprise/ressources-actions.test.ts` :

```ts
describe('détachement de la session', () => {
  it('supprime les fichiers de l’espace avant de détacher', async () => {
    const dossier = await import('./dossier-actions')
    base.tables.live_sessions_suivi = []
    base.tables.company_members = []
    const r = await dossier.detacherSession(ENTREPRISE, LIEN)
    expect(r.ok).toBe(true)
    expect(base.supprimes).toEqual([`${ESPACE}/${R1}.csv`])
    expect(base.tables.company_sessions).toEqual([])
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/ressources-actions.test.ts -t "détachement"`
Expected: FAIL, `expected [] to deeply equal [ '…/….csv' ]`.

- [ ] **Step 3 : appeler le nettoyage dans `detacherSession`**

Dans `src/lib/entreprise/dossier-actions.ts`, ajouter l'import :

```ts
import { supprimerFichiersDeLaSession } from './ressources-acces'
```

Dans `detacherSession`, remplacer :

```ts
  const admin = createAdminClient()
  const { data, error } = await admin.from('company_sessions').delete().eq('id', lienId).eq('company_id', id).select('id')
```

par :

```ts
  const admin = createAdminClient()
  const lien = await admin.from('company_sessions').select('id').eq('id', lienId).eq('company_id', id).maybeSingle()
  // La cascade efface l'espace et ses ressources, pas leurs fichiers : on les retire d'abord.
  if (lien.data) await supprimerFichiersDeLaSession(admin, lienId)
  const { data, error } = await admin.from('company_sessions').delete().eq('id', lienId).eq('company_id', id).select('id')
```

- [ ] **Step 4 : prévenir dans le dialogue de détachement**

Dans `src/components/admin/EntrepriseDossier.tsx`, le dialogue de confirmation est celui piloté par l'état `aDetacher`. Dans son `<DialogDescription>`, ajouter à la fin du texte existant :

```tsx
{' '}Si un espace de ressources existe pour cette session, il sera supprimé avec ses fichiers.
```

- [ ] **Step 5 : vérifier que tout passe**

Run: `npx vitest run src/lib/entreprise`
Expected: PASS pour tous les fichiers du dossier, y compris `dossier-actions.test.ts`.

- [ ] **Step 6 : commit**

```bash
git add src/lib/entreprise/dossier-actions.ts src/lib/entreprise/ressources-actions.test.ts src/components/admin/EntrepriseDossier.tsx
git commit -m "fix(entreprise): remove resource files when a session is detached"
```

---

### Task 10 : Vérification d'ensemble et mise en service SOBRAGA

- [ ] **Step 1 : suite complète**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: tous les tests passent, aucune erreur de type ni de lint.

- [ ] **Step 2 : vérification dans l'aperçu local (si Docker et Supabase local tournent)**

Démarrer l'aperçu, ouvrir un dossier entreprise de test avec une session rattachée, puis vérifier dans l'ordre :

1. « Créer l'espace de ressources » fait apparaître le formulaire.
2. Ajouter une ressource « demandes » avec deux lignes : elle apparaît avec « 2 demandes ».
3. Envoyer trois fichiers csv d'un coup dans « documents » : trois ressources apparaissent.
4. Envoyer un `.exe` : message « Type de fichier refusé », rien n'est ajouté.
5. « Générer un lien » puis ouvrir le lien : page « Ce lien n'est plus valable » tant que l'espace n'est pas publié.
6. « Publier », recharger le lien : la page affiche les rubriques ; « Copier » copie la demande ; un document se télécharge.
7. « Révoquer » : le lien affiche de nouveau « Ce lien n'est plus valable ».

Sans Docker, noter dans le compte rendu que cette vérification n'a pas été faite.

- [ ] **Step 3 : pousser et ouvrir la demande de fusion**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feat/ressources-formation
```

Ouvrir la demande de fusion vers `main`. Dans sa description, rappeler au propriétaire d'appliquer `20261225120000_formation_espaces.sql` en production **avant** la fusion.

- [ ] **Step 4 : mise en service SOBRAGA (après fusion, dans l'admin de production)**

1. Ouvrir le dossier SOBRAGA et vérifier que la session `NXUPU9` y est rattachée ; sinon la rattacher.
2. Créer l'espace. Titre : « Atelier d'initiation à l'IA · 20 novembre 2026 ».
3. Charger, à partir du dossier `1_ressources_formation_sobraga/` uniquement :
   - rubrique « fiche » : `fiche_copilot_chat_sobraga.pdf`, titre « Copilot Chat : les 2 notions à retenir » ;
   - rubrique « demandes » : titre « Les 10 demandes prêtes à l'emploi », les 10 lignes de la liste `reflexe` ;
   - rubrique « exercices » : « Premiers pas », « Exercice 1 · étape 1 », « Exercice 1 · étape 2 », puis les six cas `t12`, `t3`, `t4`, `t5`, `t6`, `t78` — pour chacun, le titre du cas, son introduction suivie de sa note dans « texte », ses demandes une par ligne ;
   - rubrique « documents » : les neuf documents fictifs `01` à `09` (txt et csv, plus les xlsx).
4. Publier, générer le lien de partage, l'ouvrir pour contrôle, puis le transmettre à Scott pour la direction.
