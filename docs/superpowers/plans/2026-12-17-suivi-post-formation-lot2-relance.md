# Relance de rattrapage après formation (lot 2) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'admin envoie une relance par e-mail aux participants d'une session ; chacun répond « fait », « pas encore » ou « j'ai besoin d'aide » sur sa page de ressources, et l'admin voit les réponses dans le dossier de l'entreprise.

**Architecture:** Trois tables (`formation_relances`, `formation_relance_destinataires`, `formation_desinscriptions`). Chaque destinataire reçoit un jeton personnel dont seule l'empreinte est stockée ; ce jeton ouvre la page `/ressources/[jeton]` du lot 1, augmentée d'un bloc de réponse. L'envoi est une action serveur admin ; la réponse et la désinscription sont des actions publiques protégées par le jeton et un limiteur d'appels.

**Tech Stack:** Next.js 16, Supabase, Resend (`sendEmail`), Vitest.

**Spec :** `docs/superpowers/specs/2026-12-17-suivi-post-formation-lots-1-2-design.md`

**Prérequis :** le lot 1 est fusionné (`docs/superpowers/plans/2026-12-17-suivi-post-formation-lot1-ressources.md`). Ce plan réutilise `ressources-acces.ts`, `RessourcesView` (prop `entete`), `EntrepriseRessources` et le faux client `test-faux-client.ts`.

**À savoir avant de commencer**

- Mêmes règles que le lot 1 : clé service derrière `requireAdmin()`, tests Vitest sans réseau, migrations appliquées en production par le propriétaire, branche créée depuis `main` à jour (`git fetch https://github.com/FranckSowax/studiaacademy.git main && git switch -c feat/relance-formation FETCH_HEAD`).
- **Aucune adresse e-mail ni contenu de réponse dans les journaux serveur** : seuls des compteurs et des codes d'erreur.
- **Écart assumé avec la spec** : la question fixe de l'e-mail est « Avez-vous refait votre tâche ? », sans « avec Copilot Chat », pour servir à toute formation. La mention de Copilot Chat est dans le message modifiable de l'admin.
- L'adresse publique du site, dans une action serveur, vient de `NEXT_PUBLIC_SITE_URL` ; à défaut `https://www.studia.academy` (le domaine nu a un certificat en erreur).

## Fichiers

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261226120000_formation_relances.sql` | tables et enum |
| `src/lib/entreprise/relance-regles.ts` (+ test) | règles pures : destinataires, limites d'envoi, lecture des saisies, résumé |
| `src/lib/entreprise/relance-email.ts` (+ test) | composition de l'e-mail |
| `src/lib/entreprise/relance-acces.ts` (+ test) | lectures serveur : contexte d'envoi, suivi admin, destinataire par jeton, purge |
| `src/lib/entreprise/relance-actions.ts` (+ test) | action admin `envoyerRelance` |
| `src/lib/entreprise/relance-public-actions.ts` (+ test) | actions sans compte : répondre, se désinscrire |
| `src/components/entreprise/ReponseRelance.tsx`, `Desinscription.tsx` | bloc de réponse et bouton de désinscription |
| `src/app/ressources/[jeton]/desinscription/page.tsx` | page de désinscription |
| `src/components/admin/EntrepriseRelance.tsx` | envoi et réponses, dans la section admin |
| Modifiés : `ressources-acces.ts`, `src/app/ressources/[jeton]/page.tsx`, `.../fichier/[id]/route.ts`, `EntrepriseRessources.tsx`, page du dossier, `src/app/api/studia-live/jobs/sync/route.ts` | intégration |

---

### Task 1 : Migration

**Files:**
- Create: `supabase/migrations/20261226120000_formation_relances.sql`

- [ ] **Step 1 : écrire la migration**

```sql
-- ============================================================
-- Studia Academy — relances après formation
--
-- Une relance = un e-mail envoyé aux participants d'un espace de
-- ressources. Chaque destinataire a un jeton personnel (empreinte
-- SHA-256 seulement) qui ouvre ses ressources et enregistre sa réponse.
-- RLS activée SANS politique : tout passe par la clé service.
-- Prérequis : 20261225120000_formation_espaces.sql.
-- ============================================================

do $$ begin
  create type public.formation_relance_reponse as enum ('fait', 'pas_encore', 'aide');
exception when duplicate_object then null; end $$;

create table if not exists public.formation_relances (
  id         uuid primary key default gen_random_uuid(),
  espace_id  uuid not null references public.formation_espaces (id) on delete cascade,
  objet      text not null,
  message    text not null,
  par        uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists formation_relances_espace_idx
  on public.formation_relances (espace_id, created_at desc);
create index if not exists formation_relances_par_idx
  on public.formation_relances (par);

create table if not exists public.formation_relance_destinataires (
  id                uuid primary key default gen_random_uuid(),
  relance_id        uuid not null references public.formation_relances (id) on delete cascade,
  participant_cle   text not null,
  prenom            text,
  email             text not null,
  jeton_empreinte   text not null unique,
  envoye            boolean not null default false,
  reponse           public.formation_relance_reponse,
  repondu_le        timestamptz,
  tache             text,
  temps_avant_min   integer,
  temps_apres_min   integer,
  question_clinique text,
  created_at        timestamptz not null default now()
);

create index if not exists formation_relance_destinataires_relance_idx
  on public.formation_relance_destinataires (relance_id);
create index if not exists formation_relance_destinataires_created_idx
  on public.formation_relance_destinataires (created_at);

-- Une adresse présente ici ne reçoit plus aucune relance.
create table if not exists public.formation_desinscriptions (
  email      text primary key,
  created_at timestamptz not null default now()
);

alter table public.formation_relances enable row level security;
alter table public.formation_relance_destinataires enable row level security;
alter table public.formation_desinscriptions enable row level security;
revoke all on public.formation_relances from anon, authenticated;
revoke all on public.formation_relance_destinataires from anon, authenticated;
revoke all on public.formation_desinscriptions from anon, authenticated;
```

- [ ] **Step 2 : appliquer en local si Docker tourne**

Run: `npx supabase migration up`
Expected: migration appliquée sans erreur. Sans Docker, passer.

- [ ] **Step 3 : commit**

```bash
git add supabase/migrations/20261226120000_formation_relances.sql
git commit -m "feat(db): add post-training follow-up tables"
```

---

### Task 2 : Règles pures

**Files:**
- Create: `src/lib/entreprise/relance-regles.ts`
- Test: `src/lib/entreprise/relance-regles.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import type { ParticipantEntreprise } from './dossier-regles'
import {
  calculerDestinataires, lienValide, lireRelanceInput, lireReponseInput, mediane, peutEnvoyer, resumerReponses,
} from './relance-regles'

const JOUR = 86_400_000
const T0 = Date.parse('2026-12-17T10:00:00Z')
const p = (cle: string, email: string | null, prenom = 'Awa'): ParticipantEntreprise => ({ cle, prenom, email, academy_user_id: null, sessions: [] })
const AUCUN = { desinscrits: new Set<string>(), equipe: new Set<string>(), ontRepondu: new Set<string>() }

describe('calculerDestinataires', () => {
  it('garde les participants avec e-mail et compte les autres', () => {
    const r = calculerDestinataires([p('a', 'Awa@Sobraga.ga'), p('b', null)], AUCUN)
    expect(r.destinataires).toEqual([{ cle: 'a', prenom: 'Awa', email: 'awa@sobraga.ga' }])
    expect(r.sans_email).toBe(1)
  })
  it('écarte les désinscrits, les comptes d’équipe et ceux qui ont déjà répondu', () => {
    const r = calculerDestinataires([p('a', 'a@x.ga'), p('b', 'b@x.ga'), p('c', 'c@x.ga'), p('d', 'd@x.ga')], {
      desinscrits: new Set(['a@x.ga']), equipe: new Set(['b@x.ga']), ontRepondu: new Set(['c@x.ga']),
    })
    expect(r.destinataires.map((d) => d.email)).toEqual(['d@x.ga'])
    expect(r).toMatchObject({ desinscrits: 1, equipe: 1, deja_repondu: 1 })
  })
  it('n’écrit qu’une fois à la même adresse', () => {
    expect(calculerDestinataires([p('a', 'a@x.ga'), p('b', 'A@x.ga')], AUCUN).destinataires).toHaveLength(1)
  })
})

describe('peutEnvoyer', () => {
  it('autorise le premier envoi', () => {
    expect(peutEnvoyer([], T0)).toEqual({ ok: true })
  })
  it('refuse un second envoi avant 7 jours', () => {
    expect(peutEnvoyer([new Date(T0 - 6 * JOUR).toISOString()], T0).ok).toBe(false)
  })
  it('autorise le second envoi après 7 jours', () => {
    expect(peutEnvoyer([new Date(T0 - 7 * JOUR).toISOString()], T0)).toEqual({ ok: true })
  })
  it('refuse un troisième envoi', () => {
    const dates = [new Date(T0 - 30 * JOUR).toISOString(), new Date(T0 - 10 * JOUR).toISOString()]
    expect(peutEnvoyer(dates, T0)).toEqual({ ok: false, error: 'Deux relances au plus par formation.' })
  })
})

describe('lireRelanceInput', () => {
  it('accepte un objet et un message', () => {
    const r = lireRelanceInput({ objet: ' Vos ressources ', message: 'Bonjour, voici vos ressources de formation.' })
    expect(r).toEqual({ ok: true, valeurs: { objet: 'Vos ressources', message: 'Bonjour, voici vos ressources de formation.' } })
  })
  it('refuse un objet sur plusieurs lignes ou un message trop court', () => {
    expect(lireRelanceInput({ objet: 'a\nBcc: x', message: 'Bonjour, voici vos ressources.' }).ok).toBe(false)
    expect(lireRelanceInput({ objet: 'Vos ressources', message: 'court' }).ok).toBe(false)
  })
})

describe('lireReponseInput', () => {
  it('garde les temps seulement pour « fait »', () => {
    expect(lireReponseInput({ reponse: 'fait', tache: ' Compte rendu ', temps_avant_min: '45', temps_apres_min: 5 })).toEqual({
      ok: true, valeurs: { reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: null },
    })
    const r = lireReponseInput({ reponse: 'pas_encore', temps_avant_min: 45 })
    expect(r.ok && r.valeurs.temps_avant_min).toBeNull()
  })
  it('ignore un temps absurde', () => {
    const r = lireReponseInput({ reponse: 'fait', temps_avant_min: -3, temps_apres_min: 99999 })
    expect(r.ok && [r.valeurs.temps_avant_min, r.valeurs.temps_apres_min]).toEqual([null, null])
  })
  it('refuse une réponse inconnue', () => {
    expect(lireReponseInput({ reponse: 'peut-etre' }).ok).toBe(false)
  })
})

describe('lienValide', () => {
  it('vaut 60 jours après l’envoi', () => {
    expect(lienValide(new Date(T0 - 59 * JOUR).toISOString(), T0)).toBe(true)
    expect(lienValide(new Date(T0 - 61 * JOUR).toISOString(), T0)).toBe(false)
  })
})

describe('mediane et résumé', () => {
  it('calcule la médiane', () => {
    expect(mediane([])).toBeNull()
    expect(mediane([5, 1, 3])).toBe(3)
    expect(mediane([4, 2])).toBe(3)
  })
  it('résume les réponses', () => {
    const r = resumerReponses([
      { envoye: true, reponse: 'fait', temps_avant_min: 40, temps_apres_min: 5 },
      { envoye: true, reponse: 'fait', temps_avant_min: 60, temps_apres_min: 7 },
      { envoye: true, reponse: 'aide', temps_avant_min: null, temps_apres_min: null },
      { envoye: true, reponse: null, temps_avant_min: null, temps_apres_min: null },
      { envoye: false, reponse: null, temps_avant_min: null, temps_apres_min: null },
    ])
    expect(r).toEqual({ envoyes: 4, repondus: 3, fait: 2, pas_encore: 0, aide: 1, mediane_avant: 50, mediane_apres: 6 })
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/relance-regles.test.ts`
Expected: FAIL, « Failed to resolve import "./relance-regles" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
import type { ParticipantEntreprise } from './dossier-regles'

/**
 * Règles pures des relances après formation : qui reçoit l'e-mail, quand
 * un envoi est permis, lecture des saisies, résumé des réponses.
 */

export const REPONSES = ['fait', 'pas_encore', 'aide'] as const
export type ReponseRelance = (typeof REPONSES)[number]
export const LIBELLE_REPONSE: Record<ReponseRelance, string> = {
  fait: 'C’est fait',
  pas_encore: 'Pas encore',
  aide: 'J’ai besoin d’aide',
}

export const ENVOIS_MAX = 2
export const DELAI_ENTRE_ENVOIS_JOURS = 7
export const DESTINATAIRES_MAX = 100
export const LIEN_VALIDE_JOURS = 60
const JOUR = 86_400_000

type Echec = { ok: false; error: string }
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const champs = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export const estReponse = (v: unknown): v is ReponseRelance => REPONSES.includes(v as ReponseRelance)

export interface DestinataireCalcule {
  cle: string
  prenom: string | null
  email: string
}

export interface Decompte {
  destinataires: DestinataireCalcule[]
  sans_email: number
  desinscrits: number
  equipe: number
  deja_repondu: number
}

/**
 * Destinataires d'une relance parmi les participants (déjà dédoublonnés) :
 * une adresse valide, non désinscrite, hors comptes d'équipe, et qui n'a
 * pas déjà répondu à une relance de cette formation.
 */
export function calculerDestinataires(
  participants: ParticipantEntreprise[],
  exclus: { desinscrits: Set<string>; equipe: Set<string>; ontRepondu: Set<string> },
): Decompte {
  const r: Decompte = { destinataires: [], sans_email: 0, desinscrits: 0, equipe: 0, deja_repondu: 0 }
  const vus = new Set<string>()
  for (const p of participants) {
    const email = p.email?.trim().toLowerCase()
    if (!email) r.sans_email++
    else if (vus.has(email)) continue
    else if (exclus.desinscrits.has(email)) r.desinscrits++
    else if (exclus.equipe.has(email)) r.equipe++
    else if (exclus.ontRepondu.has(email)) r.deja_repondu++
    else r.destinataires.push({ cle: p.cle, prenom: p.prenom, email })
    if (email) vus.add(email)
  }
  return r
}

/** Deux envois au plus par formation, espacés d'au moins 7 jours. */
export function peutEnvoyer(datesEnvois: string[], maintenant: number): { ok: true } | Echec {
  if (datesEnvois.length >= ENVOIS_MAX) return { ok: false, error: 'Deux relances au plus par formation.' }
  const dernier = Math.max(0, ...datesEnvois.map((d) => Date.parse(d)).filter((t) => !Number.isNaN(t)))
  if (dernier > 0 && maintenant - dernier < DELAI_ENTRE_ENVOIS_JOURS * JOUR) {
    return { ok: false, error: `Attendez ${DELAI_ENTRE_ENVOIS_JOURS} jours entre deux relances.` }
  }
  return { ok: true }
}

export function lireRelanceInput(saisie: unknown): { ok: true; valeurs: { objet: string; message: string } } | Echec {
  const s = champs(saisie)
  const objet = texte(s.objet, 150)
  // Un objet sur plusieurs lignes permettrait d'injecter des en-têtes d'e-mail.
  if (objet.length < 5 || /[\r\n]/.test(objet)) return { ok: false, error: 'Donnez un objet d’une ligne, de 5 caractères au moins.' }
  const message = texte(s.message, 2000)
  if (message.length < 20) return { ok: false, error: 'Écrivez un message d’au moins 20 caractères.' }
  return { ok: true, valeurs: { objet, message } }
}

export interface ReponseValeurs {
  reponse: ReponseRelance
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

/** Minutes entières entre 1 et 6 000 (100 heures), sinon null. */
function minutes(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 6000 ? n : null
}

export function lireReponseInput(saisie: unknown): { ok: true; valeurs: ReponseValeurs } | Echec {
  const s = champs(saisie)
  if (!estReponse(s.reponse)) return { ok: false, error: 'Choisissez une réponse.' }
  const fait = s.reponse === 'fait'
  return {
    ok: true,
    valeurs: {
      reponse: s.reponse,
      tache: texte(s.tache, 300) || null,
      temps_avant_min: fait ? minutes(s.temps_avant_min) : null,
      temps_apres_min: fait ? minutes(s.temps_apres_min) : null,
      question_clinique: texte(s.question_clinique, 500) || null,
    },
  }
}

/** Le lien personnel vaut 60 jours après l'envoi. */
export function lienValide(envoyeLe: string, maintenant: number): boolean {
  const t = Date.parse(envoyeLe)
  return !Number.isNaN(t) && maintenant - t <= LIEN_VALIDE_JOURS * JOUR
}

export function mediane(valeurs: number[]): number | null {
  if (valeurs.length === 0) return null
  const tri = [...valeurs].sort((a, b) => a - b)
  const milieu = Math.floor(tri.length / 2)
  return tri.length % 2 === 1 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2
}

export interface LigneReponse {
  envoye: boolean
  reponse: ReponseRelance | null
  temps_avant_min: number | null
  temps_apres_min: number | null
}

export interface ResumeReponses {
  envoyes: number
  repondus: number
  fait: number
  pas_encore: number
  aide: number
  mediane_avant: number | null
  mediane_apres: number | null
}

export function resumerReponses(lignes: LigneReponse[]): ResumeReponses {
  const nombres = (cle: 'temps_avant_min' | 'temps_apres_min') => lignes.map((l) => l[cle]).filter((n): n is number => typeof n === 'number')
  const compte = (r: ReponseRelance) => lignes.filter((l) => l.reponse === r).length
  return {
    envoyes: lignes.filter((l) => l.envoye).length,
    repondus: lignes.filter((l) => l.reponse !== null).length,
    fait: compte('fait'),
    pas_encore: compte('pas_encore'),
    aide: compte('aide'),
    mediane_avant: mediane(nombres('temps_avant_min')),
    mediane_apres: mediane(nombres('temps_apres_min')),
  }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/relance-regles.test.ts`
Expected: PASS, 15 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/relance-regles.ts src/lib/entreprise/relance-regles.test.ts
git commit -m "feat(entreprise): add pure rules for post-training follow-ups"
```

---

### Task 3 : Composition de l'e-mail

**Files:**
- Create: `src/lib/entreprise/relance-email.ts`
- Test: `src/lib/entreprise/relance-email.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import { composerEmailRelance } from './relance-email'

const mail = composerEmailRelance({
  prenom: 'Awa',
  objet: 'Vos ressources',
  message: 'Vous retrouvez ici <la fiche>.\nOù en êtes-vous ?',
  lien: 'https://www.studia.academy/ressources/JETON',
})

describe('composerEmailRelance', () => {
  it('salue par le prénom et propose les trois réponses et la désinscription', () => {
    expect(mail.sujet).toBe('Vos ressources')
    expect(mail.texte).toContain('Bonjour Awa,')
    for (const r of ['fait', 'pas_encore', 'aide']) expect(mail.texte).toContain(`https://www.studia.academy/ressources/JETON?r=${r}`)
    expect(mail.texte).toContain('https://www.studia.academy/ressources/JETON/desinscription')
  })
  it('échappe le message de l’admin dans la version HTML', () => {
    expect(mail.html).toContain('&lt;la fiche&gt;')
    expect(mail.html).not.toContain('<la fiche>')
  })
  it('salue sans prénom quand il est inconnu', () => {
    expect(composerEmailRelance({ prenom: null, objet: 'o', message: 'm', lien: 'https://x/ressources/J' }).texte).toContain('Bonjour,')
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/relance-email.test.ts`
Expected: FAIL, « Failed to resolve import "./relance-email" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
import { LIBELLE_REPONSE, REPONSES } from './relance-regles'

/**
 * E-mail de relance après formation : le message de l'admin, le lien vers
 * les ressources, trois liens de réponse et le lien de désinscription.
 * Les liens de réponse ne font que présélectionner un bouton sur la page :
 * rien n'est enregistré à l'ouverture.
 */

const ORANGE = '#e97e42'
const ENCRE = '#1f2937'
const GRIS = '#6b7280'

const html = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export interface ContenuEmailRelance {
  sujet: string
  texte: string
  html: string
}

/**
 * @example
 * const mail = composerEmailRelance({ prenom: 'Awa', objet, message, lien })
 * await sendEmail({ to, subject: mail.sujet, text: mail.texte, html: mail.html })
 */
export function composerEmailRelance({
  prenom, objet, message, lien,
}: {
  prenom: string | null
  objet: string
  message: string
  /** Lien personnel, sans paramètre : https://…/ressources/<jeton> */
  lien: string
}): ContenuEmailRelance {
  const salut = prenom?.trim() ? `Bonjour ${prenom.trim()},` : 'Bonjour,'
  const desinscription = `${lien}/desinscription`
  const reponses = REPONSES.map((r) => ({ libelle: LIBELLE_REPONSE[r], url: `${lien}?r=${r}` }))

  const texte = [
    salut,
    '',
    message,
    '',
    `Ouvrir mes ressources : ${lien}`,
    '',
    'Avez-vous refait votre tâche ?',
    ...reponses.map((r) => `- ${r.libelle} : ${r.url}`),
    '',
    'L’équipe Studia Academy',
    '',
    `Ne plus recevoir ces messages : ${desinscription}`,
  ].join('\n')

  const bouton = (libelle: string, url: string, plein: boolean) =>
    `<a href="${html(url)}" style="display:inline-block;margin:4px 6px 4px 0;padding:11px 16px;border-radius:8px;font-weight:600;text-decoration:none;` +
    `${plein ? `background:${ORANGE};color:#ffffff` : `border:1px solid ${ORANGE};color:#a84d16`}">${html(libelle)}</a>`

  const corps =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${ENCRE};max-width:560px">` +
    `<p>${html(salut)}</p>` +
    `<p style="white-space:pre-wrap">${html(message)}</p>` +
    `<p>${bouton('Ouvrir mes ressources', lien, true)}</p>` +
    `<p style="margin-top:22px;font-weight:600">Avez-vous refait votre tâche ?</p>` +
    `<p>${reponses.map((r) => bouton(r.libelle, r.url, false)).join('')}</p>` +
    `<p>L’équipe Studia Academy</p>` +
    `<p style="margin-top:26px;font-size:12px;color:${GRIS}">Vous recevez ce message parce que vous avez suivi une formation Studia Academy. ` +
    `<a href="${html(desinscription)}" style="color:${GRIS}">Ne plus recevoir ces messages</a>.</p>` +
    `</div>`

  return { sujet: objet, texte, html: corps }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/relance-email.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/relance-email.ts src/lib/entreprise/relance-email.test.ts
git commit -m "feat(entreprise): compose the post-training follow-up email"
```

---

### Task 4 : Lectures serveur

**Files:**
- Modify: `src/lib/entreprise/ressources-acces.ts` (exporter `lireEspacePublie`)
- Create: `src/lib/entreprise/relance-acces.ts`
- Test: `src/lib/entreprise/relance-acces.test.ts`

- [ ] **Step 1 : exporter la lecture d'un espace publié par identifiant**

À la fin de `src/lib/entreprise/ressources-acces.ts`, ajouter :

```ts
/** Espace publié désigné par son identifiant (l'appelant a déjà vérifié le droit d'accès), ou null. */
export async function lireEspacePublie(admin: Admin, espaceId: string): Promise<EspacePublic | null> {
  if (!estUuid(espaceId)) return null
  const { data } = await admin.from('formation_espaces').select(COLONNES_ESPACE).eq('id', espaceId).eq('publie', true).maybeSingle()
  return publier(admin, data as Ligne | null)
}
```

- [ ] **Step 2 : écrire le test**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))

const acces = await import('./relance-acces')

const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RELANCE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const JOUR = 86_400_000
const T0 = Date.parse('2026-12-17T10:00:00Z')
const JETON = genererJeton()
const espace = { id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_actif: false }
const admin = () => fauxClientService() as unknown as Parameters<typeof acces.lireContexteEnvoi>[0]

beforeEach(() => {
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: 'ent', live_session_id: LIVE }],
    live_sessions_suivi: [
      {
        live_session_id: LIVE, titre: 'Atelier IA', date_formation: '2026-11-20',
        donnees: {
          participants: [
            { id: 'p1', prenom: 'Awa', email: 'awa@x.ga', academy_user_id: null },
            { id: 'p2', prenom: 'Awa', email: 'AWA@x.ga', academy_user_id: null },
            { id: 'p3', prenom: 'Bob', email: null, academy_user_id: null },
            { id: 'p4', prenom: 'Cléa', email: 'clea@x.ga', academy_user_id: null },
            { id: 'p5', prenom: 'Scott', email: 'scott@studia.ga', academy_user_id: null },
          ],
        },
      },
    ],
    profiles: [{ id: 'u', email: 'scott@studia.ga', role: 'admin' }],
    collaborators: [],
    formation_desinscriptions: [{ email: 'clea@x.ga' }],
    formation_espaces: [{ ...espace, partage_empreinte: null }],
    formation_ressources: [],
    formation_relances: [{ id: RELANCE, espace_id: ESPACE, objet: 'Vos ressources', created_at: new Date(T0 - 10 * JOUR).toISOString() }],
    formation_relance_destinataires: [
      { id: 'd1', relance_id: RELANCE, participant_cle: 'awa@x.ga', prenom: 'Awa', email: 'awa@x.ga', jeton_empreinte: empreinteJeton(JETON), envoye: true, reponse: null, created_at: new Date(T0 - 10 * JOUR).toISOString() },
    ],
  })
})

describe('lireContexteEnvoi', () => {
  it('dédoublonne, puis écarte sans e-mail, désinscrits et équipe', async () => {
    const c = await acces.lireContexteEnvoi(admin(), espace)
    expect(c.decompte.destinataires.map((d) => d.email)).toEqual(['awa@x.ga'])
    expect(c.decompte).toMatchObject({ sans_email: 1, desinscrits: 1, equipe: 1, deja_repondu: 0 })
    expect(c.datesEnvois).toHaveLength(1)
  })
  it('n’écrit plus à quelqu’un qui a déjà répondu', async () => {
    base.tables.formation_relance_destinataires[0].reponse = 'fait'
    const c = await acces.lireContexteEnvoi(admin(), espace)
    expect(c.decompte.destinataires).toEqual([])
    expect(c.decompte.deja_repondu).toBe(1)
  })
})

describe('lireDestinataireParJeton', () => {
  it('ouvre l’espace au destinataire, sans rien écrire', async () => {
    const avant = JSON.stringify(base.tables)
    const r = await acces.lireDestinataireParJeton(admin(), JETON, T0)
    expect(r).toMatchObject({ espace: { id: ESPACE }, destinataire: { id: 'd1', prenom: 'Awa', reponse: null, desinscrit: false } })
    expect(JSON.stringify(base.tables)).toBe(avant)
  })
  it('refuse un lien de plus de 60 jours', async () => {
    expect(await acces.lireDestinataireParJeton(admin(), JETON, T0 + 51 * JOUR)).toBeNull()
  })
  it('refuse si l’espace est dépublié, ou si le jeton est inconnu', async () => {
    expect(await acces.lireDestinataireParJeton(admin(), genererJeton(), T0)).toBeNull()
    base.tables.formation_espaces[0].publie = false
    expect(await acces.lireDestinataireParJeton(admin(), JETON, T0)).toBeNull()
  })
})

describe('purgerReponsesAnciennes', () => {
  it('efface les lignes de plus de 12 mois', async () => {
    base.tables.formation_relance_destinataires.push({ id: 'vieux', relance_id: RELANCE, email: 'z@x.ga', created_at: new Date(T0 - 400 * JOUR).toISOString() })
    expect(await acces.purgerReponsesAnciennes(admin(), T0)).toBe(1)
    expect(base.tables.formation_relance_destinataires.map((d) => d.id)).toEqual(['d1'])
  })
})
```

- [ ] **Step 3 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/relance-acces.test.ts`
Expected: FAIL, « Failed to resolve import "./relance-acces" ».

- [ ] **Step 4 : écrire l'implémentation**

```ts
import { isEmailConfigured } from '@/lib/email/send'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import type { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton } from './bilan-jeton'
import { participantsEntreprise } from './dossier-regles'
import { lireEspacePublie, type EspacePublic } from './ressources-acces'
import type { Espace } from './ressources-regles'
import {
  calculerDestinataires, estReponse, lienValide, peutEnvoyer, resumerReponses, type Decompte, type ReponseRelance, type ResumeReponses,
} from './relance-regles'

/**
 * Lectures des relances après formation. Serveur uniquement, avec la clé
 * de service. Les réponses sont nominatives : elles ne sortent que vers
 * l'admin d'Academy, jamais vers la direction de l'entreprise.
 */

type Admin = ReturnType<typeof createAdminClient>
type Ligne = Record<string, unknown>

const DOUZE_MOIS_MS = 365 * 86_400_000
const chaine = (v: unknown) => (typeof v === 'string' ? v : null)
const entier = (v: unknown) => (typeof v === 'number' ? v : null)

export interface DestinataireAdmin {
  id: string
  relance_id: string
  prenom: string | null
  email: string
  envoye: boolean
  reponse: ReponseRelance | null
  repondu_le: string | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

const COLONNES_DESTINATAIRE =
  'id, relance_id, prenom, email, envoye, reponse, repondu_le, tache, temps_avant_min, temps_apres_min, question_clinique'

function versDestinataire(l: Ligne): DestinataireAdmin {
  return {
    id: String(l.id),
    relance_id: String(l.relance_id),
    prenom: chaine(l.prenom),
    email: String(l.email ?? ''),
    envoye: l.envoye === true,
    reponse: estReponse(l.reponse) ? l.reponse : null,
    repondu_le: chaine(l.repondu_le),
    tache: chaine(l.tache),
    temps_avant_min: entier(l.temps_avant_min),
    temps_apres_min: entier(l.temps_apres_min),
    question_clinique: chaine(l.question_clinique),
  }
}

export interface EnvoiRelance {
  id: string
  objet: string
  created_at: string
}

export interface ContexteEnvoi {
  decompte: Decompte
  datesEnvois: string[]
  envois: EnvoiRelance[]
  destinataires: DestinataireAdmin[]
}

/** Adresses appartenant à l'équipe Studia : jamais relancées. */
async function adressesEquipe(admin: Admin, emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set()
  const [profils, fiches] = await Promise.all([
    admin.from('profiles').select('email, role').in('email', emails),
    admin.from('collaborators').select('email').in('email', emails),
  ])
  const equipe = new Set<string>()
  for (const p of (profils.data ?? []) as { email: string | null; role: string | null }[]) {
    if (p.email && p.role && p.role !== 'user') equipe.add(p.email.toLowerCase())
  }
  for (const f of (fiches.data ?? []) as { email: string | null }[]) if (f.email) equipe.add(f.email.toLowerCase())
  return equipe
}

/** Tout ce qu'il faut pour décider d'un envoi : destinataires possibles, envois passés, réponses. */
export async function lireContexteEnvoi(admin: Admin, espace: Espace): Promise<ContexteEnvoi> {
  const lien = await admin.from('company_sessions').select('live_session_id').eq('id', espace.company_session_id).maybeSingle()
  const liveId = (lien.data as { live_session_id: string | null } | null)?.live_session_id
  const session = liveId
    ? await admin.from('live_sessions_suivi').select('titre, date_formation, donnees').eq('live_session_id', liveId).maybeSingle()
    : { data: null }
  const s = session.data as { titre: string; date_formation: string | null; donnees: DonneesSessionLive | null } | null
  const participants = s ? participantsEntreprise([{ titre: s.titre, date: s.date_formation, donnees: s.donnees }]) : []
  const emails = [...new Set(participants.map((p) => p.email?.toLowerCase()).filter((e): e is string => !!e))]

  const relances = await admin.from('formation_relances').select('id, objet, created_at').eq('espace_id', espace.id)
  const envois = ((relances.data ?? []) as EnvoiRelance[]).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const lignes =
    envois.length > 0
      ? await admin.from('formation_relance_destinataires').select(COLONNES_DESTINATAIRE).in('relance_id', envois.map((e) => e.id)).limit(5000)
      : { data: [] }
  const destinataires = ((lignes.data ?? []) as Ligne[]).map(versDestinataire)

  const [desinscrits, equipe] = await Promise.all([
    emails.length > 0 ? admin.from('formation_desinscriptions').select('email').in('email', emails) : Promise.resolve({ data: [] }),
    adressesEquipe(admin, emails),
  ])
  const decompte = calculerDestinataires(participants, {
    desinscrits: new Set(((desinscrits.data ?? []) as { email: string }[]).map((d) => d.email)),
    equipe,
    ontRepondu: new Set(destinataires.filter((d) => d.reponse !== null).map((d) => d.email.toLowerCase())),
  })
  return { decompte, datesEnvois: envois.map((e) => e.created_at), envois, destinataires }
}

/** Ce que la section admin affiche pour un espace. */
export interface SuiviRelance {
  envois: EnvoiRelance[]
  destinataires: DestinataireAdmin[]
  resume: ResumeReponses
  a_envoyer: number
  sans_email: number
  desinscrits: number
  deja_repondu: number
  /** null si un envoi est permis, sinon la raison du refus. */
  blocage: string | null
}

export async function lireSuiviRelances(admin: Admin, espaces: Espace[], maintenant: number): Promise<Record<string, SuiviRelance>> {
  const suivis: Record<string, SuiviRelance> = {}
  for (const espace of espaces) {
    const c = await lireContexteEnvoi(admin, espace)
    const permis = peutEnvoyer(c.datesEnvois, maintenant)
    suivis[espace.id] = {
      envois: c.envois,
      destinataires: c.destinataires,
      resume: resumerReponses(c.destinataires),
      a_envoyer: c.decompte.destinataires.length,
      sans_email: c.decompte.sans_email,
      desinscrits: c.decompte.desinscrits,
      deja_repondu: c.decompte.deja_repondu,
      blocage: !isEmailConfigured()
        ? 'L’envoi d’e-mails n’est pas configuré (RESEND_API_KEY, EMAIL_FROM).'
        : permis.ok ? null : permis.error,
    }
  }
  return suivis
}

/** Ce que voit le participant de sa propre réponse. */
export interface DestinataireParticipant {
  id: string
  email: string
  prenom: string | null
  reponse: ReponseRelance | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
  desinscrit: boolean
}

/**
 * Le destinataire et son espace publié, pour un jeton personnel encore
 * valide (60 jours). Lecture seule : ouvrir le lien n'enregistre rien.
 */
export async function lireDestinataireParJeton(
  admin: Admin,
  jeton: unknown,
  maintenant: number,
): Promise<{ destinataire: DestinataireParticipant; espace: EspacePublic } | null> {
  const empreinte = empreinteJeton(jeton)
  if (!empreinte) return null
  const ligne = await admin.from('formation_relance_destinataires').select(COLONNES_DESTINATAIRE).eq('jeton_empreinte', empreinte).maybeSingle()
  if (!ligne.data) return null
  const d = versDestinataire(ligne.data as Ligne)
  const relance = await admin.from('formation_relances').select('espace_id, created_at').eq('id', d.relance_id).maybeSingle()
  const r = relance.data as { espace_id: string; created_at: string } | null
  if (!r || !lienValide(r.created_at, maintenant)) return null
  const espace = await lireEspacePublie(admin, r.espace_id)
  if (!espace) return null
  const desinscription = await admin.from('formation_desinscriptions').select('email').eq('email', d.email.toLowerCase()).maybeSingle()
  return {
    espace,
    destinataire: {
      id: d.id, email: d.email, prenom: d.prenom, reponse: d.reponse, tache: d.tache, temps_avant_min: d.temps_avant_min,
      temps_apres_min: d.temps_apres_min, question_clinique: d.question_clinique, desinscrit: !!desinscription.data,
    },
  }
}

/** Efface les lignes de destinataires de plus de 12 mois ; renvoie leur nombre. */
export async function purgerReponsesAnciennes(admin: Admin, maintenant: number): Promise<number> {
  const limite = new Date(maintenant - DOUZE_MOIS_MS).toISOString()
  const { data } = await admin.from('formation_relance_destinataires').delete().lt('created_at', limite).select('id')
  return ((data ?? []) as Ligne[]).length
}
```

- [ ] **Step 5 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/relance-acces.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 6 : commit**

```bash
git add src/lib/entreprise/ressources-acces.ts src/lib/entreprise/relance-acces.ts src/lib/entreprise/relance-acces.test.ts
git commit -m "feat(entreprise): add server reads for post-training follow-ups"
```

---

### Task 5 : Envoi par l'admin

**Files:**
- Create: `src/lib/entreprise/relance-actions.ts`
- Test: `src/lib/entreprise/relance-actions.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ADMIN = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LIVE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const SAISIE = { objet: 'Vos ressources', message: 'Bonjour, voici vos ressources de formation.' }

const etat = { user: null as { id: string } | null, role: null as string | null }
const envois: { to: string; text: string }[] = []
const email = { configure: true, refuses: new Set<string>() }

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
vi.mock('@/lib/email/send', () => ({
  isEmailConfigured: () => email.configure,
  sendEmail: async (m: { to: string; text: string }) => {
    envois.push(m)
    return !email.refuses.has(m.to)
  },
}))

const { envoyerRelance } = await import('./relance-actions')

const participants = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, prenom: `P${i}`, email: `p${i}@x.ga`, academy_user_id: null }))

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  envois.length = 0
  email.configure = true
  email.refuses = new Set()
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE, live_session_id: LIVE }],
    live_sessions_suivi: [{ live_session_id: LIVE, titre: 'Atelier IA', date_formation: '2026-11-20', donnees: { participants: participants(3) } }],
    profiles: [],
    collaborators: [],
    formation_desinscriptions: [],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: null }],
    formation_relances: [],
    formation_relance_destinataires: [],
  })
  etat.user = { id: ADMIN }
  etat.role = 'admin'
})
afterEach(() => vi.restoreAllMocks())

describe('envoyerRelance', () => {
  it('est refusé à un compte sans rôle d’équipe, avant toute lecture', async () => {
    etat.role = null
    await expect(envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).rejects.toThrow('REDIRECTION:/dashboard')
    expect(base.clients).toBe(0)
  })
  it('exige la confirmation', async () => {
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, false)).toEqual({ ok: false, error: 'Confirmez la relance avant l’envoi.' })
    expect(envois).toEqual([])
  })
  it('refuse si l’e-mail n’est pas configuré ou si l’espace n’est pas publié', async () => {
    email.configure = false
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    email.configure = true
    base.tables.formation_espaces[0].publie = false
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    expect(envois).toEqual([])
  })
  it('envoie un lien personnel à chacun et ne conserve que les empreintes', async () => {
    email.refuses = new Set(['p2@x.ga'])
    expect(await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).toEqual({ ok: true, envoyes: 2, refuses: 1 })
    expect(envois.map((m) => m.to)).toEqual(['p0@x.ga', 'p1@x.ga', 'p2@x.ga'])
    const lignes = base.tables.formation_relance_destinataires
    expect(lignes.map((l) => l.envoye)).toEqual([true, true, false])
    const jeton = envois[0].text.match(/\/ressources\/([A-Za-z0-9_-]{43})/)?.[1]
    expect(jeton).toBeTruthy()
    expect(JSON.stringify(base.tables)).not.toContain(jeton as string)
    expect(base.tables.formation_relances[0]).toMatchObject({ espace_id: ESPACE, objet: 'Vos ressources', par: ADMIN })
  })
  it('refuse plus de 100 destinataires', async () => {
    base.tables.live_sessions_suivi[0].donnees = { participants: participants(101) }
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
    expect(envois).toEqual([])
  })
  it('refuse un second envoi le même jour, et tout envoi sans destinataire', async () => {
    await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    const second = await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)
    expect(second).toEqual({ ok: false, error: 'Attendez 7 jours entre deux relances.' })
    base.tables.formation_relances = []
    base.tables.live_sessions_suivi[0].donnees = { participants: [] }
    expect((await envoyerRelance(ENTREPRISE, ESPACE, SAISIE, true)).ok).toBe(false)
  })
})
```

Le faux client ne remplit pas `created_at` : l'action doit donc l'écrire elle-même à l'insertion de la relance (voir l'implémentation), ce qui rend aussi le test du second envoi déterministe.

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/relance-actions.test.ts`
Expected: FAIL, « Failed to resolve import "./relance-actions" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { lireContexteEnvoi } from './relance-acces'
import { composerEmailRelance } from './relance-email'
import { DESTINATAIRES_MAX, lireRelanceInput, peutEnvoyer } from './relance-regles'
import { espaceDeLEntreprise } from './ressources-acces'

/**
 * Envoi d'une relance après formation, par l'admin. Chaque destinataire
 * reçoit un lien personnel ; seule l'empreinte du jeton est conservée.
 * Aucune adresse n'est journalisée.
 */

type Echec = { ok: false; error: string }

const site = () => process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') || 'https://www.studia.academy'

export async function envoyerRelance(
  entrepriseId: string,
  espaceId: string,
  saisie: unknown,
  confirme: boolean,
): Promise<{ ok: true; envoyes: number; refuses: number } | Echec> {
  const { userId } = await requireAdmin()
  const lu = lireRelanceInput(saisie)
  if (!lu.ok) return lu
  if (confirme !== true) return { ok: false, error: 'Confirmez la relance avant l’envoi.' }
  if (!isEmailConfigured()) return { ok: false, error: 'L’envoi d’e-mails n’est pas configuré (RESEND_API_KEY, EMAIL_FROM).' }

  const admin = createAdminClient()
  const espace = await espaceDeLEntreprise(admin, entrepriseId, espaceId)
  if (!espace) return { ok: false, error: 'Espace introuvable pour cette entreprise.' }
  if (!espace.publie) return { ok: false, error: 'Publiez l’espace de ressources avant de relancer.' }

  const contexte = await lireContexteEnvoi(admin, espace)
  const permis = peutEnvoyer(contexte.datesEnvois, Date.now())
  if (!permis.ok) return permis
  const destinataires = contexte.decompte.destinataires
  if (destinataires.length === 0) return { ok: false, error: 'Aucun participant à relancer : pas d’e-mail, déjà répondu ou désinscrit.' }
  if (destinataires.length > DESTINATAIRES_MAX) return { ok: false, error: `Une relance porte sur ${DESTINATAIRES_MAX} participants au plus.` }

  const relance = await admin
    .from('formation_relances')
    .insert({ espace_id: espaceId, ...lu.valeurs, par: userId, created_at: new Date().toISOString() })
    .select('id')
    .single()
  if (relance.error || !relance.data) {
    console.error(`[relances] relance non créée (${relance.error?.code})`)
    return { ok: false, error: 'Enregistrement impossible. Vérifiez que la migration 20261226120000_formation_relances.sql est appliquée.' }
  }
  const relanceId = (relance.data as { id: string }).id

  // Les lignes sont créées AVANT l'envoi : un arrêt en cours de route ne laisse
  // aucun lien envoyé sans sa ligne.
  const prepares = destinataires.map((d) => ({ ...d, jeton: genererJeton() }))
  const creation = await admin.from('formation_relance_destinataires').insert(
    prepares.map((d) => ({
      relance_id: relanceId, participant_cle: d.cle, prenom: d.prenom, email: d.email, jeton_empreinte: empreinteJeton(d.jeton),
      envoye: false, created_at: new Date().toISOString(),
    })),
  )
  if (creation.error) {
    console.error(`[relances] destinataires non créés (${creation.error.code})`)
    await admin.from('formation_relances').delete().eq('id', relanceId)
    return { ok: false, error: 'Enregistrement impossible. Aucun e-mail n’a été envoyé.' }
  }

  let envoyes = 0
  for (const d of prepares) {
    const mail = composerEmailRelance({ prenom: d.prenom, objet: lu.valeurs.objet, message: lu.valeurs.message, lien: `${site()}/ressources/${d.jeton}` })
    if (await sendEmail({ to: d.email, subject: mail.sujet, text: mail.texte, html: mail.html })) {
      envoyes++
      await admin.from('formation_relance_destinataires').update({ envoye: true }).eq('jeton_empreinte', empreinteJeton(d.jeton))
    }
  }
  revalidatePath(`/admin/entreprise/${entrepriseId}`)
  return { ok: true, envoyes, refuses: prepares.length - envoyes }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/relance-actions.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/relance-actions.ts src/lib/entreprise/relance-actions.test.ts
git commit -m "feat(entreprise): send post-training follow-ups with personal links"
```

---

### Task 6 : Réponse et désinscription du participant

**Files:**
- Create: `src/lib/entreprise/relance-public-actions.ts`
- Test: `src/lib/entreprise/relance-public-actions.test.ts`

- [ ] **Step 1 : écrire le test**

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empreinteJeton, genererJeton } from './bilan-jeton'
import { base, fauxClientService, reinitialiser } from './test-faux-client'

const ESPACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const RELANCE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const LIEN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const RESPONSABLE = '7b0f3a52-9f0e-4c1d-8a55-1d2c3b4a5f60'
const JETON = genererJeton()
const envois: { to: string; text: string }[] = []
const quota = { ouvert: true }

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: fauxClientService }))
vi.mock('@/lib/email/send', () => ({
  isEmailConfigured: () => true,
  sendEmail: async (m: { to: string; text: string }) => {
    envois.push(m)
    return true
  },
}))
vi.mock('@/lib/security/rate-limit', () => ({
  consumeRateLimit: async () => quota.ouvert,
  currentClientIp: async () => '203.0.113.7',
}))

const { repondreRelance, seDesinscrire } = await import('./relance-public-actions')

beforeEach(() => {
  envois.length = 0
  quota.ouvert = true
  reinitialiser({
    company_sessions: [{ id: LIEN, company_id: ENTREPRISE }],
    company_profiles: [{ id: ENTREPRISE, nom_entreprise: 'Sobraga', responsable_id: RESPONSABLE }],
    profiles: [{ id: RESPONSABLE, email: 'responsable@studia.ga' }],
    formation_espaces: [{ id: ESPACE, company_session_id: LIEN, titre: 'Atelier IA', introduction: null, publie: true, partage_empreinte: null }],
    formation_ressources: [],
    formation_relances: [{ id: RELANCE, espace_id: ESPACE, created_at: new Date().toISOString() }],
    formation_relance_destinataires: [
      { id: 'd1', relance_id: RELANCE, prenom: 'Awa', email: 'awa@x.ga', jeton_empreinte: empreinteJeton(JETON), envoye: true, reponse: null },
    ],
    formation_desinscriptions: [],
  })
})

describe('repondreRelance', () => {
  it('enregistre la réponse, les temps et la question', async () => {
    const r = await repondreRelance(JETON, { reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: 'Et pour Excel ?' })
    expect(r).toEqual({ ok: true })
    expect(base.tables.formation_relance_destinataires[0]).toMatchObject({
      reponse: 'fait', tache: 'Compte rendu', temps_avant_min: 45, temps_apres_min: 5, question_clinique: 'Et pour Excel ?',
    })
    expect(base.tables.formation_relance_destinataires[0].repondu_le).toBeTruthy()
    expect(envois).toEqual([])
  })
  it('prévient le responsable du dossier d’une demande d’aide, une seule fois', async () => {
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Je ne trouve pas Copilot' })
    await repondreRelance(JETON, { reponse: 'aide', tache: 'Toujours pas' })
    expect(envois).toHaveLength(1)
    expect(envois[0].to).toBe('responsable@studia.ga')
    expect(envois[0].text).toContain('Awa')
  })
  it('refuse un jeton inconnu, une réponse inconnue, ou un quota dépassé', async () => {
    expect((await repondreRelance(genererJeton(), { reponse: 'fait' })).ok).toBe(false)
    expect((await repondreRelance(JETON, { reponse: 'bof' })).ok).toBe(false)
    quota.ouvert = false
    expect((await repondreRelance(JETON, { reponse: 'fait' })).ok).toBe(false)
    expect(base.tables.formation_relance_destinataires[0].reponse).toBeNull()
  })
})

describe('seDesinscrire', () => {
  it('inscrit l’adresse une seule fois dans la liste des désinscrits', async () => {
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(await seDesinscrire(JETON)).toEqual({ ok: true })
    expect(base.tables.formation_desinscriptions.map((d) => d.email)).toEqual(['awa@x.ga'])
  })
  it('refuse un jeton inconnu', async () => {
    expect((await seDesinscrire(genererJeton())).ok).toBe(false)
  })
})
```

- [ ] **Step 2 : vérifier qu'il échoue**

Run: `npx vitest run src/lib/entreprise/relance-public-actions.test.ts`
Expected: FAIL, « Failed to resolve import "./relance-public-actions" ».

- [ ] **Step 3 : écrire l'implémentation**

```ts
'use server'

import { sendEmail } from '@/lib/email/send'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireDestinataireParJeton } from './relance-acces'
import { lireReponseInput } from './relance-regles'

/**
 * Actions ouvertes sans compte, depuis la page de ressources ouverte par un
 * lien personnel. Il n'y a PAS de requireAdmin() ici, et c'est voulu : le
 * participant agit avec le jeton secret de SA relance, qui ne permet que
 * d'enregistrer sa propre réponse ou de se désinscrire.
 * Chaque action revalide le jeton côté serveur et passe par un limiteur.
 */

type Echec = { ok: false; error: string }
type Admin = ReturnType<typeof createAdminClient>
const LIEN_INVALIDE: Echec = { ok: false, error: 'Ce lien n’est plus valable.' }
const TROP: Echec = { ok: false, error: 'Trop de demandes en peu de temps. Réessayez dans quelques minutes.' }
// Les participants d'une même entreprise partagent souvent une adresse IP.
const REPONSES_PAR_IP: RateLimitRule = { limit: 200, windowSeconds: 3600 }

/** Prévient le responsable du dossier qu'un participant demande de l'aide. */
async function prevenirResponsable(admin: Admin, espaceId: string, prenom: string | null, blocage: string | null): Promise<void> {
  try {
    const espace = await admin.from('formation_espaces').select('titre, company_session_id').eq('id', espaceId).maybeSingle()
    const e = espace.data as { titre: string; company_session_id: string } | null
    if (!e) return
    const lien = await admin.from('company_sessions').select('company_id').eq('id', e.company_session_id).maybeSingle()
    const companyId = (lien.data as { company_id: string } | null)?.company_id
    if (!companyId) return
    const entreprise = await admin.from('company_profiles').select('nom_entreprise, responsable_id').eq('id', companyId).maybeSingle()
    const c = entreprise.data as { nom_entreprise: string; responsable_id: string | null } | null
    if (!c?.responsable_id) return
    const profil = await admin.from('profiles').select('email').eq('id', c.responsable_id).maybeSingle()
    const adresse = (profil.data as { email: string | null } | null)?.email
    if (!adresse) return
    await sendEmail({
      to: adresse,
      subject: `Demande d’aide après formation — ${c.nom_entreprise}`,
      text: [
        `${prenom ?? 'Un participant'} demande de l’aide après « ${e.titre} » (${c.nom_entreprise}).`,
        '',
        blocage ? `Ce qui bloque : ${blocage}` : 'Aucune précision donnée.',
        '',
        'Les réponses sont dans le dossier de l’entreprise, section « Ressources et suivi ».',
      ].join('\n'),
    })
  } catch {
    // La réponse est enregistrée : un message non parti ne bloque rien.
  }
}

/** Enregistre (ou modifie) la réponse du participant à sa relance. */
export async function repondreRelance(jeton: string, saisie: unknown): Promise<{ ok: true } | Echec> {
  const lu = lireReponseInput(saisie)
  if (!lu.ok) return lu
  if (!(await consumeRateLimit(`relance-reponse:${await currentClientIp()}`, REPONSES_PAR_IP))) return TROP
  const admin = createAdminClient()
  const cible = await lireDestinataireParJeton(admin, jeton, Date.now())
  if (!cible) return LIEN_INVALIDE

  const { error } = await admin
    .from('formation_relance_destinataires')
    .update({ ...lu.valeurs, repondu_le: new Date().toISOString() })
    .eq('id', cible.destinataire.id)
  if (error) return { ok: false, error: 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un instant.' }

  // Un seul message par personne : pas de nouvel envoi si elle modifie une demande d'aide.
  if (lu.valeurs.reponse === 'aide' && cible.destinataire.reponse !== 'aide') {
    await prevenirResponsable(admin, cible.espace.id, cible.destinataire.prenom, lu.valeurs.tache)
  }
  return { ok: true }
}

/** Désinscrit l'adresse du participant de toutes les relances à venir. */
export async function seDesinscrire(jeton: string): Promise<{ ok: true } | Echec> {
  if (!(await consumeRateLimit(`relance-reponse:${await currentClientIp()}`, REPONSES_PAR_IP))) return TROP
  const admin = createAdminClient()
  const cible = await lireDestinataireParJeton(admin, jeton, Date.now())
  if (!cible) return LIEN_INVALIDE
  if (cible.destinataire.desinscrit) return { ok: true }
  const { error } = await admin.from('formation_desinscriptions').insert({ email: cible.destinataire.email.toLowerCase() })
  // 23505 : déjà désinscrit entre-temps, c'est le résultat voulu.
  if (error && (error as { code?: string }).code !== '23505') return { ok: false, error: 'Désinscription impossible. Réessayez dans un instant.' }
  return { ok: true }
}
```

- [ ] **Step 4 : vérifier qu'il passe**

Run: `npx vitest run src/lib/entreprise/relance-public-actions.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5 : commit**

```bash
git add src/lib/entreprise/relance-public-actions.ts src/lib/entreprise/relance-public-actions.test.ts
git commit -m "feat(entreprise): let participants answer a follow-up or unsubscribe"
```

---

### Task 7 : Pages du participant

**Files:**
- Create: `src/components/entreprise/ReponseRelance.tsx`
- Create: `src/components/entreprise/Desinscription.tsx`
- Create: `src/app/ressources/[jeton]/desinscription/page.tsx`
- Modify: `src/app/ressources/[jeton]/page.tsx`
- Modify: `src/app/ressources/[jeton]/fichier/[id]/route.ts`

- [ ] **Step 1 : bloc de réponse**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { repondreRelance } from '@/lib/entreprise/relance-public-actions'
import { LIBELLE_REPONSE, REPONSES, type ReponseRelance } from '@/lib/entreprise/relance-regles'

export interface ReponseInitiale {
  reponse: ReponseRelance | null
  tache: string | null
  temps_avant_min: number | null
  temps_apres_min: number | null
  question_clinique: string | null
}

/**
 * « Où en êtes-vous ? » : le participant choisit une réponse, la complète
 * s'il le veut, puis valide. Rien n'est enregistré avant la validation :
 * le lien de l'e-mail ne fait que présélectionner un bouton.
 */
export function ReponseRelance({ jeton, initiale, preselection }: { jeton: string; initiale: ReponseInitiale; preselection: ReponseRelance | null }) {
  const [reponse, setReponse] = useState<ReponseRelance | null>(initiale.reponse ?? preselection)
  const [tache, setTache] = useState(initiale.tache ?? '')
  const [avant, setAvant] = useState(initiale.temps_avant_min?.toString() ?? '')
  const [apres, setApres] = useState(initiale.temps_apres_min?.toString() ?? '')
  const [question, setQuestion] = useState(initiale.question_clinique ?? '')
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null)
  const [enCours, demarrer] = useTransition()
  const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2.5 text-[15px]'

  const valider = () =>
    demarrer(async () => {
      const r = await repondreRelance(jeton, { reponse, tache, temps_avant_min: avant, temps_apres_min: apres, question_clinique: question })
      setInfo(r.ok ? { ok: true, texte: 'Merci, votre réponse est enregistrée. Vous pouvez la modifier ici à tout moment.' } : { ok: false, texte: r.error })
    })

  return (
    <section aria-labelledby="ou-en-etes-vous" className="space-y-4 rounded-2xl border border-[#f3c9ab] bg-[#fff7ed] p-5">
      <h2 id="ou-en-etes-vous" className="text-lg font-bold text-gray-900">Où en êtes-vous ?</h2>
      <p className="text-sm text-gray-700">Avez-vous refait la tâche que vous aviez choisie à la fin de la formation ?</p>
      <div role="group" aria-label="Votre réponse" className="flex flex-wrap gap-2">
        {REPONSES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reponse === r}
            onClick={() => setReponse(r)}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-semibold ${reponse === r ? 'border-[#a84d16] bg-[#a84d16] text-white' : 'border-gray-300 bg-white text-gray-800'}`}
          >
            {LIBELLE_REPONSE[r]}
          </button>
        ))}
      </div>

      {reponse === 'fait' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-gray-800 sm:col-span-2">
            Quelle tâche ? <span className="font-normal text-gray-500">(facultatif)</span>
            <input className={`mt-1 ${champ}`} value={tache} onChange={(e) => setTache(e.target.value)} maxLength={300} />
          </label>
          <label className="text-sm font-medium text-gray-800">
            Temps qu’il fallait avant, en minutes
            <input className={`mt-1 ${champ}`} inputMode="numeric" value={avant} onChange={(e) => setAvant(e.target.value)} />
          </label>
          <label className="text-sm font-medium text-gray-800">
            Temps cette fois-ci, en minutes
            <input className={`mt-1 ${champ}`} inputMode="numeric" value={apres} onChange={(e) => setApres(e.target.value)} />
          </label>
        </div>
      )}
      {reponse === 'aide' && (
        <label className="block text-sm font-medium text-gray-800">
          Qu’est-ce qui vous bloque ? <span className="font-normal text-gray-500">(facultatif)</span>
          <textarea className={`mt-1 ${champ}`} rows={2} value={tache} onChange={(e) => setTache(e.target.value)} maxLength={300} />
        </label>
      )}

      <label className="block text-sm font-medium text-gray-800">
        Une question pour la séance de questions-réponses ? <span className="font-normal text-gray-500">(facultatif)</span>
        <textarea className={`mt-1 ${champ}`} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} />
      </label>

      <button
        type="button"
        disabled={!reponse || enCours}
        onClick={valider}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#e97e42] px-5 font-semibold text-white disabled:opacity-50"
      >
        {enCours && <Loader2 className="h-4 w-4 animate-spin" />}
        Envoyer ma réponse
      </button>
      {info && (
        <p role="status" className={`text-sm ${info.ok ? 'text-green-800' : 'text-red-700'}`}>{info.texte}</p>
      )}
    </section>
  )
}
```

- [ ] **Step 2 : bouton de désinscription**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { seDesinscrire } from '@/lib/entreprise/relance-public-actions'

/** Confirmation en un bouton : un lien ouvert par une messagerie ne désinscrit personne. */
export function Desinscription({ jeton, dejaFait }: { jeton: string; dejaFait: boolean }) {
  const [etat, setEtat] = useState<'attente' | 'fait' | string>(dejaFait ? 'fait' : 'attente')
  const [enCours, demarrer] = useTransition()
  if (etat === 'fait') return <p role="status" className="text-sm text-green-800">C’est fait : vous ne recevrez plus ces messages. Vos ressources restent accessibles.</p>
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const r = await seDesinscrire(jeton)
            setEtat(r.ok ? 'fait' : r.error)
          })
        }
        className="min-h-[44px] rounded-lg bg-gray-900 px-5 font-semibold text-white disabled:opacity-50"
      >
        Ne plus recevoir ces messages
      </button>
      {etat !== 'attente' && <p role="status" className="text-sm text-red-700">{etat}</p>}
    </div>
  )
}
```

- [ ] **Step 3 : page de désinscription**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { Desinscription } from '@/components/entreprise/Desinscription'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = {
  title: 'Désinscription — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

export default async function DesinscriptionPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  const cible = await lireDestinataireParJeton(createAdminClient(), jeton, Date.now())
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="max-w-md space-y-4 rounded-2xl border bg-white p-8">
        <p className="text-sm font-semibold text-[#a84d16]">Studia Academy</p>
        {cible ? (
          <>
            <h1 className="text-xl font-bold text-gray-900">Ne plus recevoir nos messages de suivi</h1>
            <p className="text-sm text-gray-600">Vous ne recevrez plus de relance après vos formations. Vos ressources restent accessibles.</p>
            <Desinscription jeton={jeton} dejaFait={cible.destinataire.desinscrit} />
            <Link href={`/ressources/${jeton}`} className="block text-sm font-medium text-[#a84d16]">Retour à mes ressources</Link>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-gray-900">Ce lien n’est plus valable</h1>
            <p className="text-sm text-gray-600">Pour ne plus recevoir nos messages, écrivez à contact@studia.academy.</p>
          </>
        )}
      </div>
    </main>
  )
}
```

- [ ] **Step 4 : accepter le jeton personnel sur la page de ressources**

Dans `src/app/ressources/[jeton]/page.tsx` :

Ajouter aux imports :

```tsx
import { ReponseRelance } from '@/components/entreprise/ReponseRelance'
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
import { estReponse } from '@/lib/entreprise/relance-regles'
```

Remplacer la signature et la fin du composant (à partir de `export default async function RessourcesPage`) par :

```tsx
/** Espace de ressources d'une formation, ouvert par un lien de partage ou par le lien personnel d'une relance. */
export default async function RessourcesPage({
  params, searchParams,
}: {
  params: Promise<{ jeton: string }>
  searchParams: Promise<{ r?: string }>
}) {
  const { jeton } = await params
  const { r } = await searchParams
  if (!(await consumeRateLimit(`ressources:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return <Indisponible titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const admin = createAdminClient()
  const partage = await lireEspacePartage(admin, jeton)
  // Ouvrir le lien personnel ne fait que LIRE : la réponse n'est enregistrée qu'à la validation du formulaire.
  const personnel = partage ? null : await lireDestinataireParJeton(admin, jeton, Date.now())
  const espace = partage ?? personnel?.espace
  if (!espace) {
    return <Indisponible titre="Ce lien n’est plus valable" detail="Demandez le lien à jour à la personne qui vous l’a transmis." />
  }
  return (
    <RessourcesView
      espace={espace}
      baseFichier={`/ressources/${jeton}/fichier`}
      entete={personnel ? <ReponseRelance jeton={jeton} initiale={personnel.destinataire} preselection={estReponse(r) ? r : null} /> : undefined}
    />
  )
}
```

- [ ] **Step 5 : accepter le jeton personnel pour les téléchargements**

Dans `src/app/ressources/[jeton]/fichier/[id]/route.ts`, ajouter l'import :

```ts
import { lireDestinataireParJeton } from '@/lib/entreprise/relance-acces'
```

et remplacer :

```ts
  const espace = await lireEspacePartage(admin, jeton)
```

par :

```ts
  const espace = (await lireEspacePartage(admin, jeton)) ?? (await lireDestinataireParJeton(admin, jeton, Date.now()))?.espace ?? null
```

- [ ] **Step 6 : vérifier types et lint**

Run: `npx tsc --noEmit && npx eslint src/app/ressources src/components/entreprise/ReponseRelance.tsx src/components/entreprise/Desinscription.tsx`
Expected: aucune erreur.

- [ ] **Step 7 : commit**

```bash
git add src/components/entreprise/ReponseRelance.tsx src/components/entreprise/Desinscription.tsx src/app/ressources
git commit -m "feat(entreprise): add follow-up answer block and unsubscribe page"
```

---

### Task 8 : Section admin — envoyer et lire les réponses

**Files:**
- Create: `src/components/admin/EntrepriseRelance.tsx`
- Modify: `src/components/admin/EntrepriseRessources.tsx`
- Modify: `src/app/(admin)/admin/entreprise/[id]/page.tsx`

- [ ] **Step 1 : écrire le composant**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SuiviRelance } from '@/lib/entreprise/relance-acces'
import { envoyerRelance } from '@/lib/entreprise/relance-actions'
import { LIBELLE_REPONSE } from '@/lib/entreprise/relance-regles'

const MESSAGE_DEFAUT =
  'Vous retrouvez ici la fiche, les demandes prêtes à l’emploi, les exercices et les documents de la formation. ' +
  'À la fin de la séance, vous aviez choisi une tâche à refaire. Où en êtes-vous ? ' +
  'Votre réponse nous aide à préparer la prochaine séance de questions-réponses.'

/** Relance des participants d'un espace : décompte, envoi confirmé, réponses reçues. */
export function EntrepriseRelance({
  entrepriseId, espaceId, titre, publie, suivi,
}: {
  entrepriseId: string
  espaceId: string
  titre: string
  publie: boolean
  suivi: SuiviRelance
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [objet, setObjet] = useState(`${titre} : vos ressources, et où en êtes-vous ?`.slice(0, 150))
  const [message, setMessage] = useState(MESSAGE_DEFAUT)
  const [confirme, setConfirme] = useState(false)
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null)

  const blocage = !publie ? 'Publiez l’espace de ressources avant de relancer.' : suivi.blocage
  const reponses = suivi.destinataires.filter((d) => d.reponse !== null)
  const questions = reponses.filter((d) => d.question_clinique).map((d) => `- ${d.question_clinique}`)
  const r = suivi.resume

  const envoyer = () =>
    demarrer(async () => {
      const res = await envoyerRelance(entrepriseId, espaceId, { objet, message }, confirme)
      setInfo(
        res.ok
          ? { ok: true, texte: `${res.envoyes} e-mail${res.envoyes > 1 ? 's' : ''} envoyé${res.envoyes > 1 ? 's' : ''}${res.refuses > 0 ? `, ${res.refuses} refusé${res.refuses > 1 ? 's' : ''}` : ''}.` }
          : { ok: false, texte: res.error },
      )
      if (res.ok) {
        setConfirme(false)
        router.refresh()
      }
    })

  return (
    <div className="space-y-3 rounded-xl border p-3">
      <p className="text-sm font-semibold text-gray-900">Relance des participants</p>

      {suivi.envois.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {[
            ['Envoyés', r.envoyes], ['Répondus', r.repondus], [LIBELLE_REPONSE.fait, r.fait],
            [LIBELLE_REPONSE.pas_encore, r.pas_encore], [LIBELLE_REPONSE.aide, r.aide],
          ].map(([libelle, valeur]) => (
            <div key={libelle} className="rounded-lg bg-gray-50 p-2">
              <dt className="text-xs text-gray-500">{libelle}</dt>
              <dd className="text-lg font-bold tabular-nums text-gray-900">{valeur}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.mediane_avant !== null && r.mediane_apres !== null && (
        <p className="text-sm text-gray-700">
          Temps déclarés (médianes) : {r.mediane_avant} min avant, {r.mediane_apres} min cette fois-ci.
        </p>
      )}

      {reponses.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Réponses des participants</caption>
            <thead className="text-xs text-gray-500">
              <tr><th className="py-1 pr-3">Participant</th><th className="py-1 pr-3">Réponse</th><th className="py-1 pr-3">Tâche ou blocage</th><th className="py-1">Question</th></tr>
            </thead>
            <tbody className="divide-y">
              {reponses.map((d) => (
                <tr key={d.id} className="align-top">
                  <td className="py-1.5 pr-3">{d.prenom ?? d.email}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{d.reponse ? LIBELLE_REPONSE[d.reponse] : ''}</td>
                  <td className="py-1.5 pr-3">{d.tache ?? ''}</td>
                  <td className="py-1.5">{d.question_clinique ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gray-500">Liste réservée à l’équipe Studia : elle n’est jamais transmise à la direction de l’entreprise.</p>
        </div>
      )}
      {questions.length > 0 && (
        <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(questions.join('\n'))}>
          <Copy className="mr-2 h-4 w-4" />
          Copier les {questions.length} question{questions.length > 1 ? 's' : ''} pour la séance
        </Button>
      )}

      <p className="text-sm text-gray-700">
        {suivi.a_envoyer} destinataire{suivi.a_envoyer > 1 ? 's' : ''} ·{' '}
        {[`${suivi.sans_email} sans e-mail`, `${suivi.desinscrits} désinscrit${suivi.desinscrits > 1 ? 's' : ''}`, `${suivi.deja_repondu} ayant déjà répondu`].join(' · ')}
      </p>

      {blocage ? (
        <p className="rounded-lg bg-gray-50 p-2 text-sm text-gray-700">{blocage}</p>
      ) : (
        <div className="space-y-2">
          <Input aria-label="Objet de l’e-mail" value={objet} onChange={(e) => setObjet(e.target.value)} maxLength={150} />
          <textarea aria-label="Message" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} className="w-full rounded-md border px-3 py-2 text-sm" />
          <p className="text-xs text-gray-500">
            L’e-mail commence par « Bonjour [prénom], » et se termine par le bouton des ressources, les trois réponses et le lien de désinscription.
          </p>
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} className="mt-1 h-4 w-4" />
            Je confirme l’envoi à {suivi.a_envoyer} participant{suivi.a_envoyer > 1 ? 's' : ''}.
          </label>
          <Button size="sm" disabled={enCours || !confirme || suivi.a_envoyer === 0} onClick={envoyer}>
            {enCours ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            {suivi.envois.length > 0 ? 'Relancer ceux qui n’ont pas répondu' : 'Relancer les participants'}
          </Button>
        </div>
      )}
      {info && (
        <p role="status" className={`text-sm ${info.ok ? 'text-green-800' : 'text-red-700'}`}>{info.texte}</p>
      )}
    </div>
  )
}
```

- [ ] **Step 2 : afficher la relance sous chaque espace**

Dans `src/components/admin/EntrepriseRessources.tsx` :

Ajouter les imports :

```tsx
import { EntrepriseRelance } from '@/components/admin/EntrepriseRelance'
import type { SuiviRelance } from '@/lib/entreprise/relance-acces'
```

Ajouter la prop `suivis: Record<string, SuiviRelance>` à `EntrepriseRessources` (déstructuration et type), et la transmettre : dans le `sessions.map`, ajouter à `<EspaceDeSession ... />` la prop

```tsx
            suivi={(() => {
              const espace = espaces.find((e) => e.company_session_id === s.lien_id)
              return espace ? (suivis[espace.id] ?? null) : null
            })()}
```

Ajouter `suivi` à la signature de `EspaceDeSession` :

```tsx
function EspaceDeSession({
  entrepriseId, session, espace, suivi,
}: {
  entrepriseId: string
  session: SessionEntreprise
  espace: EspaceAdmin | null
  suivi: SuiviRelance | null
}) {
```

Et, dans le rendu de l'espace existant, juste après la balise fermante `</form>` du formulaire d'ajout :

```tsx
      {suivi && <EntrepriseRelance entrepriseId={entrepriseId} espaceId={espace.id} titre={espace.titre} publie={espace.publie} suivi={suivi} />}
```

- [ ] **Step 3 : charger le suivi dans la page du dossier**

Dans `src/app/(admin)/admin/entreprise/[id]/page.tsx`, ajouter l'import :

```tsx
import { lireSuiviRelances } from '@/lib/entreprise/relance-acces'
```

Juste après le `Promise.all` (les espaces doivent être connus d'abord) :

```tsx
  const suivis = await lireSuiviRelances(admin, ressources.espaces, Date.now())
```

Et passer la prop :

```tsx
      <EntrepriseRessources entrepriseId={id} sessions={sessions} espaces={ressources.espaces} erreur={ressources.erreur} suivis={suivis} />
```

La page a déjà `export const maxDuration = 120` : l'envoi d'une centaine d'e-mails, lancé depuis cette page, tient dans ce délai.

- [ ] **Step 4 : vérifier**

Run: `npx vitest run src/lib/entreprise && npx tsc --noEmit`
Expected: PASS, aucune erreur de type.

- [ ] **Step 5 : commit**

```bash
git add src/components/admin/EntrepriseRelance.tsx src/components/admin/EntrepriseRessources.tsx "src/app/(admin)/admin/entreprise/[id]/page.tsx"
git commit -m "feat(admin): send follow-ups and read answers from the company file"
```

---

### Task 9 : Purge à 12 mois dans la tâche nocturne

**Files:**
- Modify: `src/app/api/studia-live/jobs/sync/route.ts`

- [ ] **Step 1 : ajouter la purge**

Ajouter l'import :

```ts
import { purgerReponsesAnciennes } from '@/lib/entreprise/relance-acces'
```

Dans `POST`, juste après le bloc `try { rattrapage = await rattraperCadeauxImpayes(admin) } catch { ... }` et **avant** le test `if (!liaisonLiveConfiguree())` :

```ts
  // WHY: les réponses aux relances sont nominatives ; elles sont effacées au bout
  // de 12 mois, que la liaison Studia Live fonctionne ou non.
  let reponsesPurgees: number | null = null
  try {
    reponsesPurgees = await purgerReponsesAnciennes(admin, Date.now())
  } catch {
    console.error('[relances] purge impossible')
  }
```

Ajouter `reponsesPurgees` aux objets JSON renvoyés par cette route, à côté de `bilans` et `rattrapage` (réponse 503 et réponse finale).

- [ ] **Step 2 : vérifier**

Run: `npx tsc --noEmit && npx eslint src/app/api/studia-live/jobs/sync/route.ts`
Expected: aucune erreur.

- [ ] **Step 3 : commit**

```bash
git add src/app/api/studia-live/jobs/sync/route.ts
git commit -m "chore(entreprise): purge follow-up answers older than 12 months"
```

---

### Task 10 : Vérification d'ensemble et relance SOBRAGA

- [ ] **Step 1 : suite complète**

Run: `npm test && npx tsc --noEmit && npm run lint`
Expected: tous les tests passent, aucune erreur de type ni de lint.

- [ ] **Step 2 : vérification dans l'aperçu local (si Docker et Supabase local tournent)**

Avec une entreprise de test, une session dont deux participants ont un e-mail que vous relevez, et un espace publié :

1. La section affiche « 2 destinataires » et le formulaire de relance.
2. Sans la case cochée, le bouton est désactivé.
3. Après envoi, le message donne le nombre d'e-mails envoyés ; les compteurs affichent « Envoyés 2, Répondus 0 ».
4. Ouvrir le lien reçu avec `?r=fait` : le bouton « C'est fait » est présélectionné ; recharger l'admin : toujours « Répondus 0 ».
5. Valider le formulaire avec deux temps et une question : l'admin affiche la réponse, les médianes et le bouton « Copier la question ».
6. Répondre « J'ai besoin d'aide » avec l'autre lien : le responsable du dossier reçoit un e-mail.
7. Ouvrir le lien de désinscription, confirmer : le décompte de l'admin passe à « 1 désinscrit ».
8. Le bouton de relance affiche « Attendez 7 jours entre deux relances. »

Sans Docker, noter dans le compte rendu que cette vérification n'a pas été faite.

- [ ] **Step 3 : pousser et ouvrir la demande de fusion**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feat/relance-formation
```

Dans la description, rappeler d'appliquer `20261226120000_formation_relances.sql` en production **avant** la fusion, et de vérifier que `RESEND_API_KEY`, `EMAIL_FROM` et `NEXT_PUBLIC_SITE_URL` sont définies sur Railway.

- [ ] **Step 4 : relance SOBRAGA (après fusion, à faire par Scott ou avec son accord explicite)**

L'envoi écrit à de vraies personnes : il ne se fait pas pendant l'exécution de ce plan.

1. Dans le dossier SOBRAGA, vérifier le décompte : destinataires, sans e-mail.
2. Objet : « Atelier IA du 20 novembre : vos ressources, et où en êtes-vous ? »
3. Message : « Vous retrouvez ici la fiche, les 10 demandes prêtes à l'emploi, les exercices et les documents de l'atelier. À la fin de la séance, vous aviez choisi une tâche à refaire avec Copilot Chat. Où en êtes-vous ? Votre réponse nous aide à préparer la prochaine séance de questions-réponses. » Ajouter la date de la clinique si elle est fixée.
4. Cocher la confirmation, envoyer, puis noter le nombre d'envois acceptés et refusés.
5. Pour les participants sans e-mail : transmettre à la direction le lien de partage du lot 1.
