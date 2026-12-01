# Diagnostic IA entreprise — lot 1 : demande, génération, relecture

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un gérant connecté demande un diagnostic IA depuis `/entreprise/diagnostic` ; un admin déclenche la génération du catalogue de tâches par un modèle, le relit et le valide. L'ancien diagnostic QCM disparaît.

**Architecture:** Un module pur `src/lib/diagnostic-ia/` (référentiels, barèmes, fiche, catalogue, pack générique, lecture de la sortie du modèle) testé sans réseau ; deux fichiers d'actions serveur (gérant, admin) qui passent par la clé service ; deux tables `company_diagnostics` et `company_diagnostic_responses`, RLS sans politique. Le modèle est appelé par `openRouterChat`, uniquement depuis une action admin.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (service_role), Zod 4, Vitest, Tailwind, OpenRouter.

Spécification : `docs/superpowers/specs/2026-12-01-diagnostic-ia-entreprise-design.md`.

## Périmètre de ce lot et suite

| Lot | Contenu | Plan |
|---|---|---|
| **1** | Suppression de l'ancien diagnostic, demande du gérant, génération, relecture et validation par l'admin | ce document |
| 2 | Publication, questionnaire `/d/<code>`, collecte, bilan personnel | à écrire après le lot 1 |
| 3 | Synthèse direction, tableau de bord admin, exports, propositions de formation | à écrire après le lot 2 |

Changement par rapport à la spécification (§ 10) : la suppression de l'ancien diagnostic passe
en premier, parce que le nouveau parcours reprend la route `/entreprise/diagnostic`. Le bouton
« Publier » arrive au lot 2 avec la page du questionnaire : au lot 1, une demande s'arrête à
l'état `a_valider`, et le gérant voit « en préparation ».

## Règles du dépôt à respecter

- Pas d'`origin` : `git push https://github.com/FranckSowax/studiaacademy.git <branche>`.
- Ne jamais fusionner dans `main` sans accord explicite (fusion = déploiement). La migration est
  appliquée à la main par l'utilisateur **avant** la fusion.
- Commits en anglais (Conventional Commits) terminés par
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Ne jamais nommer le prestataire de paiement dans l'interface.
- Tests : `npx vitest run <fichier>` ; types : `npx tsc --noEmit`.

## Carte des fichiers

**Créés**

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261218120000_company_diagnostics.sql` | tables, index, RLS, origine `diagnostic` |
| `src/lib/diagnostic-ia/referentiels.ts` | listes fixes et versionnées |
| `src/lib/diagnostic-ia/baremes.ts` (+ test) | heures par an, potentiel, libellé, badge |
| `src/lib/diagnostic-ia/fiche.ts` (+ test) | schéma et lecture de la fiche entreprise |
| `src/lib/diagnostic-ia/catalogue.ts` (+ test) | schéma du catalogue et contrôles automatiques |
| `src/lib/diagnostic-ia/pack-generique.ts` (+ test) | catalogue de secours par famille de métier |
| `src/lib/diagnostic-ia/generation.ts` (+ test) | instruction, appel du modèle, lecture de la sortie |
| `src/lib/diagnostic-ia/demande-actions.ts` (+ test) | actions du gérant |
| `src/lib/diagnostic-ia/admin-actions.ts` (+ test) | actions de l'admin |
| `src/lib/diagnostic-ia/lecture.ts` | lectures pour les pages (gérant, admin) |
| `src/components/diagnostic-ia/FormulaireDiagnostic.tsx` | formulaire court |
| `src/components/diagnostic-ia/SuiviDemande.tsx` | écran « en préparation » |
| `src/components/admin/DiagnosticsList.tsx` | liste des demandes |
| `src/components/admin/DiagnosticRelecture.tsx` | génération et relecture |
| `src/app/(admin)/admin/entreprise/diagnostics/page.tsx` | liste admin |
| `src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx` | fiche admin |
| `src/app/diagnostic/[token]/page.tsx` (réécrit) | « Ce diagnostic n'est plus disponible » |

**Modifiés**

`src/app/entreprise/diagnostic/page.tsx`, `src/app/entreprise/page.tsx`,
`src/lib/entreprise/analyse-ia.ts` (export de `extraireJson`), `src/lib/entreprise/actions.ts`,
`src/lib/entreprise/dossier.ts`, `src/app/(admin)/admin/entreprise/[id]/page.tsx`,
`src/components/admin/EntreprisesList.tsx`, `src/app/(pro)/pro/page.tsx`,
`src/components/pro/ProSidebar.tsx`, `src/components/layout/footer.tsx`,
`src/lib/security/rate-limit.ts`, `src/lib/mistral/index.ts`, `src/types/entreprise.ts`,
`.env.example`.

**Supprimés** : voir tâche 1.

---

### Task 1 : Supprimer l'ancien diagnostic

**Files:**
- Delete: `src/app/entreprise/diagnostic/[id]/` (dossier), `src/app/entreprise/diagnostic/nouveau/` (dossier), `src/app/api/diagnostic/` (dossier), `src/components/entreprise/AssessmentCreateForm.tsx`, `AssessmentDetail.tsx`, `RapportView.tsx`, `DiagnosticRunner.tsx`, `CompanyOnboarding.tsx`, `src/lib/entreprise/competences.ts`, `src/lib/entreprise/scoring.ts`
- Modify: les fichiers listés ci-dessous

- [ ] **Step 1 : relever les références**

Run: `grep -rn "competences'\|scoring'\|AssessmentCreateForm\|AssessmentDetail\|RapportView\|DiagnosticRunner\|CompanyOnboarding\|analyserEffectifsRH\|createAssessment\|analyzeAssessment\|setAssessmentStatus\|generateProposal\|sendProposal\|diagnosticStartPerIp\|nb_diagnostics\|company_assessments\|assessment_" src`

Chaque ligne trouvée doit disparaître à la fin de la tâche (step 6 relance la même commande).

- [ ] **Step 2 : supprimer les fichiers et dossiers listés**

```bash
git rm -r -q "src/app/entreprise/diagnostic/[id]" src/app/entreprise/diagnostic/nouveau src/app/api/diagnostic
git rm -q src/components/entreprise/AssessmentCreateForm.tsx src/components/entreprise/AssessmentDetail.tsx src/components/entreprise/RapportView.tsx src/components/entreprise/DiagnosticRunner.tsx src/components/entreprise/CompanyOnboarding.tsx src/lib/entreprise/competences.ts src/lib/entreprise/scoring.ts
```

Si un fichier de test accompagne l'un d'eux (`*.test.ts`), le supprimer aussi.

- [ ] **Step 3 : réduire `src/lib/entreprise/actions.ts`**

Ne garder que `getCompanyProfile` (les imports `competences`, `catalogue`, `scoring`, `mistral`,
`whatsapp`, `revalidatePath` et le type `DomainScore` partent avec le reste). Fichier final :

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import type { CompanyProfile } from '@/types/entreprise'

/** Récupère le profil entreprise de l'utilisateur courant (ou null). */
export async function getCompanyProfile(): Promise<CompanyProfile | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from('company_profiles').select('*').eq('user_id', user.id).maybeSingle()
  return data as CompanyProfile | null
}
```

Si `getCompanyProfile` n'a plus aucun appelant après le step 5, supprimer le fichier entier.
`src/lib/entreprise/catalogue.ts` : le supprimer aussi s'il n'a plus d'importeur
(`grep -rn "entreprise/catalogue'" src`).

- [ ] **Step 4 : nettoyer les types et l'analyse RH**

- `src/types/entreprise.ts` : ne garder que `CompanyProfile` ; supprimer `AssessmentStatus`,
  `SubmissionStatus`, `ProposalStatus`, `NiveauCompetence`, `AssessmentQuestion`, `DomainScore`
  et tout type dont `grep -rn "<Nom>" src` ne trouve plus d'usage.
- `src/lib/mistral/index.ts` : supprimer `analyserEffectifsRH` et les constantes qui ne servent
  qu'à elle.
- `src/lib/security/rate-limit.ts` : supprimer la règle `diagnosticStartPerIp` et son commentaire.

- [ ] **Step 5 : retirer l'ancien diagnostic des écrans**

- `src/lib/entreprise/dossier.ts` : retirer la lecture de `company_assessments` dans
  `lireEntreprises` (le 4ᵉ élément du `Promise.all`, `parDiagnostics`, le champ
  `nb_diagnostics`) et dans la lecture du dossier (champ `diagnostics`, 3ᵉ élément du second
  `Promise.all`).
- `src/components/admin/EntreprisesList.tsx` : retirer le bloc `{e.nb_diagnostics > 0 && (…)}`.
- `src/app/(admin)/admin/entreprise/[id]/page.tsx` : retirer la section « Diagnostics de
  compétences », la constante `STATUT_DIAGNOSTIC` et la variable `diagnostics`.
- `src/app/(pro)/pro/page.tsx` : la carte garde son lien `/entreprise/diagnostic` ; son
  sous-titre devient le texte fixe `Diagnostic IA de vos équipes` ; retirer `nbAssessments` et
  la requête qui le calcule.
- `src/components/pro/ProSidebar.tsx` : libellé `Diagnostic IA`.
- `src/components/layout/footer.tsx` : libellé `Diagnostic IA`.
- `src/app/diagnostic/[token]/page.tsx`, remplacé par :

```tsx
import Link from 'next/link'
import { Header } from '@/components/layout/header'

export const metadata = { title: 'Diagnostic indisponible — Studia Academy', robots: { index: false } }

/** Anciens liens de diagnostic : le questionnaire de compétences a été retiré. */
export default function AncienDiagnosticPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fbf8f3]">
      <Header />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 pt-24 text-center">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Ce diagnostic n&apos;est plus disponible</h1>
        <p className="mt-3 text-gray-600">
          Studia Academy propose désormais un diagnostic IA adapté à chaque entreprise.
        </p>
        <Link href="/entreprise" className="mt-6 rounded-xl bg-[#e97e42] px-5 py-3 text-sm font-semibold text-white hover:bg-[#d56f37]">
          Découvrir le diagnostic IA
        </Link>
      </main>
    </div>
  )
}
```

- `src/app/entreprise/diagnostic/page.tsx`, provisoirement (la tâche 9 l'écrit vraiment) :

```tsx
import { redirect } from 'next/navigation'

export default function DiagnosticProvisoire() {
  redirect('/entreprise')
}
```

- [ ] **Step 6 : vérifier**

Run: la commande du step 1 → aucune ligne.
Run: `npx tsc --noEmit` → aucune erreur.
Run: `npx vitest run` → tous les tests passent (le nombre de tests baisse si des tests de l'ancien système ont été supprimés).

- [ ] **Step 7 : commit**

```bash
git add -A src
git commit -m "refactor(builder): remove the legacy skills assessment diagnostic

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 2 : Migration

**Files:**
- Create: `supabase/migrations/20261218120000_company_diagnostics.sql`

- [ ] **Step 1 : écrire la migration**

```sql
-- ============================================================
-- Studia Academy — diagnostic IA entreprise
--
-- Une demande de diagnostic par entreprise : la fiche saisie par le
-- gérant, le catalogue de tâches généré puis relu par un admin, et les
-- réponses des employés (anonymes : ni nom ni e-mail).
--
-- RLS activée SANS politique → tout passe par la clé service, derrière
-- requireAdmin() ou une vérification du compte côté serveur.
-- Additif et rejouable. Prérequis : 20261206120000_company_proposals.sql.
-- ============================================================

create table if not exists public.company_diagnostics (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.company_profiles (id) on delete cascade,
  demandeur_id  uuid references auth.users (id) on delete set null,
  statut        text not null default 'demande'
                check (statut in ('demande', 'generation', 'a_valider', 'publie', 'clos', 'refuse')),
  -- Code public court du questionnaire, posé à la publication.
  code          text unique check (code is null or code ~ '^[a-z0-9]{6,12}$'),
  -- Fiche entreprise telle que saisie (voir src/lib/diagnostic-ia/fiche.ts).
  fiche         jsonb not null,
  -- Catalogue de tâches et habillage (voir src/lib/diagnostic-ia/catalogue.ts).
  config        jsonb,
  -- Défauts relevés par les contrôles automatiques : tableau de textes.
  defauts       jsonb not null default '[]'::jsonb,
  -- 'modele' ou 'pack' : d'où vient le catalogue.
  origine_config text check (origine_config is null or origine_config in ('modele', 'pack')),
  referentiels_version integer not null default 1,
  modele        text,
  jetons_entree integer,
  jetons_sortie integer,
  cout          numeric(12, 6),
  erreur        text,
  motif_refus   text,
  genere_le     timestamptz,
  publie_le     timestamptz,
  clos_le       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists company_diagnostics_company_idx
  on public.company_diagnostics (company_id, created_at desc);
create index if not exists company_diagnostics_demandeur_idx
  on public.company_diagnostics (demandeur_id);
create index if not exists company_diagnostics_statut_idx
  on public.company_diagnostics (statut, created_at desc);

drop trigger if exists company_diagnostics_updated_at on public.company_diagnostics;
create trigger company_diagnostics_updated_at
  before update on public.company_diagnostics
  for each row execute function public.update_updated_at_column();

alter table public.company_diagnostics enable row level security;
revoke all on public.company_diagnostics from anon, authenticated;

create table if not exists public.company_diagnostic_responses (
  id             uuid primary key default gen_random_uuid(),
  diagnostic_id  uuid not null references public.company_diagnostics (id) on delete cascade,
  -- Identifiant stable du navigateur : un renvoi remplace la réponse précédente.
  cid            text not null check (char_length(cid) between 8 and 64),
  -- Fonction normalisée : distingue deux personnes sur un ordinateur partagé.
  fonction_norm  text not null default '',
  departement_id text not null,
  departement_libre text,
  contenu        jsonb not null,
  total_heures   integer not null default 0,
  incoherente    boolean not null default false,
  envois         integer not null default 1,
  premiere_reception timestamptz not null default now(),
  recue_le       timestamptz not null default now(),
  unique (diagnostic_id, cid, fonction_norm)
);

create index if not exists company_diagnostic_responses_diag_idx
  on public.company_diagnostic_responses (diagnostic_id, recue_le desc);

alter table public.company_diagnostic_responses enable row level security;
revoke all on public.company_diagnostic_responses from anon, authenticated;

-- Les propositions de formation peuvent désormais venir d'un diagnostic.
alter table public.company_proposals drop constraint if exists company_proposals_origine_check;
alter table public.company_proposals
  add constraint company_proposals_origine_check
  check (origine in ('analyse', 'manuelle', 'diagnostic'));
```

- [ ] **Step 2 : vérifier les deux hypothèses de la migration**

Run: `grep -rn "update_updated_at_column" supabase/migrations | head -3` → la fonction est bien utilisée par d'autres migrations.
Run: `grep -n "origine" supabase/migrations/20261206120000_company_proposals.sql` → la contrainte est en ligne dans le `create table`, donc nommée `company_proposals_origine_check` par Postgres.

- [ ] **Step 3 : commit**

```bash
git add supabase/migrations/20261218120000_company_diagnostics.sql
git commit -m "feat(db): add company diagnostics and diagnostic responses tables

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 3 : Référentiels et barèmes

**Files:**
- Create: `src/lib/diagnostic-ia/referentiels.ts`, `src/lib/diagnostic-ia/baremes.ts`
- Test: `src/lib/diagnostic-ia/baremes.test.ts`

- [ ] **Step 1 : écrire les référentiels**

`src/lib/diagnostic-ia/referentiels.ts` :

```ts
/**
 * Référentiels fixes du diagnostic IA. Identiques pour toutes les entreprises.
 * WHY: les identifiants servent aux statistiques et aux propositions de formation ;
 * les changer impose d'augmenter REFERENTIELS_VERSION.
 */
export const REFERENTIELS_VERSION = 1

export const FREQUENCES = [
  { id: 'plusieurs', label: 'Plusieurs fois par jour', parAn: 690, points: 34 },
  { id: 'jour', label: 'Chaque jour ou chaque poste', parAn: 230, points: 30 },
  { id: 'semaine', label: 'Chaque semaine', parAn: 46, points: 22 },
  { id: 'mois', label: 'Chaque mois', parAn: 11, points: 12 },
] as const

export const DUREES = [
  { id: 'd10', label: 'Moins de 15 min', minutes: 10, points: 4 },
  { id: 'd22', label: '15 à 30 min', minutes: 22, points: 8 },
  { id: 'd45', label: '30 min à 1 h', minutes: 45, points: 12 },
  { id: 'd90', label: '1 à 2 h', minutes: 90, points: 14 },
  { id: 'd150', label: 'Plus de 2 h', minutes: 150, points: 16 },
] as const

export const SOURCES = [
  { id: 'papier', label: 'Notes papier', nature: 'papier' },
  { id: 'oral', label: "À l'oral ou de mémoire", nature: 'papier' },
  { id: 'excel', label: 'Un fichier tableur', nature: 'numerique' },
  { id: 'mails', label: 'Des e-mails ou messages', nature: 'numerique' },
  { id: 'logiciel', label: 'Un logiciel métier', nature: 'numerique' },
  { id: 'collegues', label: 'Plusieurs collègues', nature: 'autre' },
  { id: 'terrain', label: 'Relevés sur le terrain', nature: 'autre' },
] as const

export const DIFFICULTES = [
  { id: 'rassembler', label: 'Rassembler les informations', points: 9 },
  { id: 'ressaisir', label: 'Recopier ou ressaisir', points: 12 },
  { id: 'calculer', label: 'Faire les calculs', points: 9 },
  { id: 'rediger', label: 'Rédiger ou mettre en forme', points: 9 },
  { id: 'verifier', label: 'Vérifier, corriger', points: 4 },
  { id: 'diffuser', label: 'Diffuser, relancer', points: 6 },
  { id: 'retrouver', label: 'Retrouver une information', points: 7 },
] as const
export const PLAFOND_DIFFICULTES = 26

export const FORMES = [
  { id: 'toujours', label: 'Toujours la même', points: 14 },
  { id: 'souvent', label: 'Souvent la même', points: 9 },
  { id: 'varie', label: 'Elle varie à chaque fois', points: 2 },
] as const

export const DESTINATAIRES = [
  { id: 'moi', label: 'Moi' },
  { id: 'equipe', label: 'Mon équipe' },
  { id: 'hierarchie', label: 'Ma hiérarchie' },
  { id: 'service', label: 'Un autre service' },
  { id: 'externe', label: 'Un fournisseur ou un externe' },
] as const

export const SOUHAITS = [
  { id: 'premier_jet', label: "Préparer un premier jet que je n'ai plus qu'à relire" },
  { id: 'calculs', label: 'Faire les calculs et me sortir les chiffres clés' },
  { id: 'rassembler', label: 'Rassembler en un seul endroit des infos dispersées' },
  { id: 'alerter', label: 'Me prévenir quand quelque chose dérape ou arrive à échéance' },
  { id: 'diffuser', label: 'Transmettre la bonne info aux bonnes personnes' },
  { id: 'retrouver', label: 'Retrouver une information en quelques secondes' },
] as const

export const INTERETS = [
  { id: 'chiffres', label: 'Mieux exploiter les chiffres' },
  { id: 'redaction', label: 'Rédiger plus vite et mieux' },
  { id: 'organisation', label: "Organiser et suivre le travail de l'équipe" },
  { id: 'reunions', label: 'Des réunions plus courtes et mieux suivies' },
  { id: 'automatiser', label: 'Faire disparaître les ressaisies' },
  { id: 'referent', label: 'Devenir le relais de mon service' },
] as const

export const FORMATS = [
  'Séances courtes de 2 h',
  'Demi-journée',
  'Journée complète',
  'Accompagnement individuel',
  'Tutoriels à suivre seul',
] as const

export const FREINS = [
  'Je ne sais pas par où commencer',
  'Peur de faire des erreurs',
  'Confidentialité des données',
  'Manque de temps',
  'Équipement ou connexion',
  "Je n'en vois pas encore l'intérêt",
] as const

export const NIVEAUX_IA = [
  { id: 0, label: 'Jamais essayé' },
  { id: 1, label: 'Testé une ou deux fois' },
  { id: 2, label: 'De temps en temps' },
  { id: 3, label: 'Régulièrement' },
] as const

export const FAMILLES = [
  { id: 'production', label: 'Production' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'qualite', label: 'Qualité, hygiène, sécurité' },
  { id: 'logistique', label: 'Logistique et achats' },
  { id: 'finance', label: 'Finance et comptabilité' },
  { id: 'rh', label: 'Ressources humaines' },
  { id: 'commercial', label: 'Commercial et relation client' },
  { id: 'direction', label: 'Direction et management' },
  { id: 'informatique', label: 'Informatique' },
  { id: 'administration', label: 'Administration' },
] as const

export const SUITES = [
  { id: 'm365', label: 'Microsoft 365' },
  { id: 'google', label: 'Google Workspace' },
  { id: 'autre', label: 'Autre' },
  { id: 'inconnu', label: 'Je ne sais pas' },
] as const

export const LICENCES_IA = [
  { id: 'aucune', label: 'Aucune' },
  { id: 'copilot_chat', label: 'Copilot Chat (inclus)' },
  { id: 'copilot_payant', label: 'Copilot (licence payante)' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'inconnu', label: 'Je ne sais pas' },
] as const

export const PISTES = ['collecte', 'redaction', 'analyse', 'alertes', 'diffusion', 'recherche'] as const

export type FrequenceId = (typeof FREQUENCES)[number]['id']
export type DureeId = (typeof DUREES)[number]['id']
export type SourceId = (typeof SOURCES)[number]['id']
export type DifficulteId = (typeof DIFFICULTES)[number]['id']
export type FormeId = (typeof FORMES)[number]['id']
export type SouhaitId = (typeof SOUHAITS)[number]['id']
export type FamilleId = (typeof FAMILLES)[number]['id']
export type PisteId = (typeof PISTES)[number]

/** Identifiants d'un référentiel, pour un schéma Zod `z.enum`. */
export const ids = <T extends readonly { id: string }[]>(liste: T) =>
  liste.map((e) => e.id) as [T[number]['id'], ...T[number]['id'][]]
```

- [ ] **Step 2 : écrire le test des barèmes (échoue)**

`src/lib/diagnostic-ia/baremes.test.ts` :

```ts
import { describe, expect, it } from 'vitest'
import { badge, heuresParAn, joursDeTravail, libellePotentiel, potentiel } from './baremes'

describe('heuresParAn', () => {
  it('multiplie la fréquence par la durée', () => {
    expect(heuresParAn('jour', 'd22')).toBe(84)
    expect(heuresParAn('semaine', 'd90')).toBe(69)
    expect(heuresParAn('plusieurs', 'd150')).toBe(1725)
    expect(heuresParAn('mois', 'd10')).toBe(2)
  })
  it('convertit en jours de 8 heures', () => {
    expect(joursDeTravail(84)).toBe(11)
    expect(joursDeTravail(0)).toBe(0)
  })
})

describe('potentiel', () => {
  it('reproduit les deux exemples du document de référence', () => {
    expect(
      potentiel({ freq: 'jour', dur: 'd22', source: ['oral', 'terrain'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] }),
    ).toBe(80)
    expect(
      potentiel({ freq: 'semaine', dur: 'd90', source: ['excel', 'logiciel'], pain: ['rassembler', 'verifier'], format: 'souvent', wish: ['rassembler', 'alerter'] }),
    ).toBe(67)
  })
  it('plafonne les difficultés à 26 et le total à 97', () => {
    expect(
      potentiel({
        freq: 'plusieurs', dur: 'd150', source: ['excel', 'papier'],
        pain: ['ressaisir', 'rassembler', 'calculer', 'rediger'], format: 'toujours', wish: ['calculs'],
      }),
    ).toBe(97)
  })
  it('ne descend pas sous 8', () => {
    expect(potentiel({ freq: 'mois', dur: 'd10', source: [], pain: [], format: null, wish: [] })).toBe(16)
    expect(potentiel({ freq: null, dur: 'd10', source: [], pain: [], format: null, wish: [] })).toBeNull()
  })
  it('compte les sources numériques et papier une seule fois chacune', () => {
    const base = { freq: 'mois' as const, dur: 'd10' as const, pain: [], format: null, wish: [] }
    expect(potentiel({ ...base, source: ['excel', 'mails', 'logiciel'] })).toBe(21)
    expect(potentiel({ ...base, source: ['papier', 'oral'] })).toBe(19)
    expect(potentiel({ ...base, source: ['excel', 'oral'] })).toBe(24)
  })
})

describe('libellés et badge', () => {
  it('classe le potentiel', () => {
    expect(libellePotentiel(70)).toBe('Fort potentiel')
    expect(libellePotentiel(50)).toBe('Bon potentiel')
    expect(libellePotentiel(49)).toBe('Potentiel à explorer')
  })
  it('attribue le badge dans l’ordre des règles', () => {
    expect(badge(3, 10).id).toBe('pionnier')
    expect(badge(2, 250).id).toBe('gisement')
    expect(badge(1, 249).id).toBe('explorateur')
    expect(badge(0, 0).id).toBe('pret')
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/baremes.test.ts` → FAIL (module introuvable).

- [ ] **Step 3 : écrire les barèmes**

`src/lib/diagnostic-ia/baremes.ts` :

```ts
import {
  DIFFICULTES, DUREES, FORMES, FREQUENCES, PLAFOND_DIFFICULTES, SOURCES,
  type DifficulteId, type DureeId, type FormeId, type FrequenceId, type SourceId,
} from './referentiels'

/**
 * Barèmes du diagnostic IA. Module pur : le même code tourne dans le navigateur
 * (affichage en direct) et sur le serveur (recalcul à la réception).
 */

/** Heures par an d'une tâche. @example heuresParAn('jour', 'd22') // 84 */
export function heuresParAn(freq: FrequenceId, dur: DureeId): number {
  const f = FREQUENCES.find((e) => e.id === freq)
  const d = DUREES.find((e) => e.id === dur)
  return f && d ? Math.round((f.parAn * d.minutes) / 60) : 0
}

/** @example joursDeTravail(84) // 11 */
export const joursDeTravail = (heures: number) => Math.round(heures / 8)

export interface TachePourPotentiel {
  freq: FrequenceId | null
  dur: DureeId | null
  source: readonly SourceId[]
  pain: readonly DifficulteId[]
  format: FormeId | null
  wish: readonly string[]
}

/**
 * Indice de potentiel de 8 à 97 ; null tant que fréquence et durée ne sont pas remplies.
 *
 * @example
 * potentiel({ freq: 'jour', dur: 'd22', source: ['oral'], pain: ['rediger', 'ressaisir'], format: 'toujours', wish: ['premier_jet'] }) // 80
 */
export function potentiel(t: TachePourPotentiel): number | null {
  const f = FREQUENCES.find((e) => e.id === t.freq)
  const d = DUREES.find((e) => e.id === t.dur)
  if (!f || !d) return null
  const difficultes = Math.min(
    PLAFOND_DIFFICULTES,
    DIFFICULTES.filter((e) => t.pain.includes(e.id)).reduce((s, e) => s + e.points, 0),
  )
  const forme = FORMES.find((e) => e.id === t.format)?.points ?? 0
  const natures = new Set(SOURCES.filter((e) => t.source.includes(e.id)).map((e) => e.nature))
  const total =
    f.points + d.points + difficultes + forme +
    (natures.has('numerique') ? 5 : 0) + (natures.has('papier') ? 3 : 0) + (t.wish.length > 0 ? 4 : 0)
  return Math.max(8, Math.min(97, total))
}

export function libellePotentiel(p: number): 'Fort potentiel' | 'Bon potentiel' | 'Potentiel à explorer' {
  if (p >= 70) return 'Fort potentiel'
  return p >= 50 ? 'Bon potentiel' : 'Potentiel à explorer'
}

export const BADGES = {
  pionnier: { id: 'pionnier', label: 'Pionnier' },
  gisement: { id: 'gisement', label: 'Gros gisement de temps' },
  explorateur: { id: 'explorateur', label: 'Explorateur' },
  pret: { id: 'pret', label: 'Prêt à démarrer' },
} as const

/** Badge du bilan : niveau IA (0 à 3) puis total d'heures par an. */
export function badge(niveau: number, totalHeures: number) {
  if (niveau >= 3) return BADGES.pionnier
  if (totalHeures >= 250) return BADGES.gisement
  return niveau >= 1 ? BADGES.explorateur : BADGES.pret
}

/** Au-delà, une réponse est jugée incohérente et sort des projections. */
export const SEUIL_INCOHERENCE_HEURES = 1600
```

- [ ] **Step 4 : vérifier**

Run: `npx vitest run src/lib/diagnostic-ia/baremes.test.ts` → PASS (9 tests).

- [ ] **Step 5 : commit**

```bash
git add src/lib/diagnostic-ia
git commit -m "feat(compliance): add diagnostic reference lists and scoring rules

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 4 : Fiche entreprise

**Files:**
- Create: `src/lib/diagnostic-ia/fiche.ts`
- Test: `src/lib/diagnostic-ia/fiche.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import { idDepartement, lireFiche, normaliser } from './fiche'

const SAISIE = {
  nom: '  Brasserie du Nord ',
  secteur: 'industrie-btp',
  activite: 'Brasserie et embouteillage',
  ville: 'Libreville',
  departements: [
    { label: 'Chefs de ligne', famille: 'production', effectif: 10 },
    { label: 'Maintenance', famille: 'maintenance', effectif: 15 },
  ],
  suite: 'm365',
  licence_ia: 'copilot_chat',
  logiciels: 'GMAO',
  contact: { nom: 'Awa Ndong', email: 'AWA@exemple.ga ', telephone: '+241 07 12 34 56' },
}

describe('normaliser', () => {
  it('retire accents, majuscules et espaces en trop', () => {
    expect(normaliser('  Qualité   HSE ')).toBe('qualite hse')
  })
})

describe('idDepartement', () => {
  it('fabrique un identifiant court et unique', () => {
    const pris = new Set<string>()
    expect(idDepartement('Chefs de ligne', pris)).toBe('chefs_de_ligne')
    expect(idDepartement('Chefs de ligne', pris)).toBe('chefs_de_ligne_2')
    expect(idDepartement('***', pris)).toBe('dept')
  })
})

describe('lireFiche', () => {
  it('nettoie et attribue les identifiants de département', () => {
    const lu = lireFiche(SAISIE, ['industrie-btp'])
    expect(lu.ok).toBe(true)
    if (!lu.ok) return
    expect(lu.fiche.nom).toBe('Brasserie du Nord')
    expect(lu.fiche.contact.email).toBe('awa@exemple.ga')
    expect(lu.fiche.departements.map((d) => d.id)).toEqual(['chefs_de_ligne', 'maintenance'])
  })
  it('refuse un secteur inconnu', () => {
    const lu = lireFiche({ ...SAISIE, secteur: 'inconnu' }, ['industrie-btp'])
    expect(lu).toEqual({ ok: false, error: 'Choisissez un secteur dans la liste.' })
  })
  it('exige au moins un département et au plus 12', () => {
    expect(lireFiche({ ...SAISIE, departements: [] }, ['industrie-btp']).ok).toBe(false)
    const treize = Array.from({ length: 13 }, (_, i) => ({ label: `Service ${i}`, famille: 'rh', effectif: 1 }))
    expect(lireFiche({ ...SAISIE, departements: treize }, ['industrie-btp']).ok).toBe(false)
  })
  it('refuse deux départements du même nom', () => {
    const lu = lireFiche(
      { ...SAISIE, departements: [SAISIE.departements[0], { ...SAISIE.departements[0], label: 'chefs de  ligne' }] },
      ['industrie-btp'],
    )
    expect(lu).toEqual({ ok: false, error: 'Deux départements portent le même nom.' })
  })
  it('refuse une famille ou une licence hors liste, et un e-mail invalide', () => {
    expect(lireFiche({ ...SAISIE, departements: [{ label: 'X', famille: 'autre', effectif: 1 }] }, ['industrie-btp']).ok).toBe(false)
    expect(lireFiche({ ...SAISIE, licence_ia: 'gpt' }, ['industrie-btp']).ok).toBe(false)
    expect(lireFiche({ ...SAISIE, contact: { ...SAISIE.contact, email: 'pas-un-mail' } }, ['industrie-btp']).ok).toBe(false)
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/fiche.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

`src/lib/diagnostic-ia/fiche.ts` :

```ts
import { z } from 'zod'
import { FAMILLES, LICENCES_IA, SUITES, ids } from './referentiels'

/** Minuscules, sans accents, espaces réduits : sert aux comparaisons et aux regroupements. */
export function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Identifiant de département lisible et unique dans la fiche. */
export function idDepartement(label: string, pris: Set<string>): string {
  const base = normaliser(label).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'dept'
  let id = base
  for (let n = 2; pris.has(id); n++) id = `${base}_${n}`
  pris.add(id)
  return id
}

const texte = (max: number) => z.string().trim().min(1).max(max)

const SaisieSchema = z.object({
  nom: texte(120),
  secteur: z.string(),
  activite: texte(120),
  ville: z.string().trim().max(80).optional().default(''),
  departements: z
    .array(z.object({ label: texte(60), famille: z.enum(ids(FAMILLES)), effectif: z.number().int().min(1).max(5000) }))
    .min(1)
    .max(12),
  suite: z.enum(ids(SUITES)),
  licence_ia: z.enum(ids(LICENCES_IA)),
  logiciels: z.string().trim().max(200).optional().default(''),
  contact: z.object({
    nom: texte(120),
    email: z.string().trim().toLowerCase().email().max(160),
    telephone: z.string().trim().min(6).max(30),
  }),
})

export type SaisieFiche = z.input<typeof SaisieSchema>

export interface Fiche extends Omit<z.output<typeof SaisieSchema>, 'departements'> {
  departements: { id: string; label: string; famille: (typeof FAMILLES)[number]['id']; effectif: number }[]
}

/**
 * Valide la fiche saisie par le gérant et attribue un identifiant à chaque département.
 *
 * @example
 * const lu = lireFiche(saisie, SECTEURS.map((s) => s.slug))
 * if (lu.ok) enregistrer(lu.fiche)
 */
export function lireFiche(saisie: unknown, secteurs: string[]): { ok: true; fiche: Fiche } | { ok: false; error: string } {
  const lu = SaisieSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, error: 'Vérifiez les champs du formulaire.' }
  if (!secteurs.includes(lu.data.secteur)) return { ok: false, error: 'Choisissez un secteur dans la liste.' }
  const noms = lu.data.departements.map((d) => normaliser(d.label))
  if (new Set(noms).size !== noms.length) return { ok: false, error: 'Deux départements portent le même nom.' }
  const pris = new Set<string>()
  return {
    ok: true,
    fiche: { ...lu.data, departements: lu.data.departements.map((d) => ({ id: idDepartement(d.label, pris), ...d })) },
  }
}
```

Le test « secteur inconnu » attend le message exact ci-dessus ; les autres refus vérifient
seulement `ok: false`.

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/fiche.test.ts` → PASS (7 tests).

```bash
git add src/lib/diagnostic-ia/fiche.ts src/lib/diagnostic-ia/fiche.test.ts
git commit -m "feat(compliance): validate the company sheet of a diagnostic request

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 5 : Catalogue et contrôles automatiques

**Files:**
- Create: `src/lib/diagnostic-ia/catalogue.ts`
- Test: `src/lib/diagnostic-ia/catalogue.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import { controlerCatalogue, lireCatalogue, tachesVisibles, type Catalogue } from './catalogue'

const DEPTS = [
  { id: 'prod', label: 'Production', famille: 'production' as const, effectif: 10 },
  { id: 'maint', label: 'Maintenance', famille: 'maintenance' as const, effectif: 5 },
]
const tache = (id: string, d: string[], label = `Tâche ${id}`) => ({ id, label, d, kw: ['un', 'deux', 'trois'], pistes: ['redaction' as const] })
const BON: Catalogue = {
  accroche: 'Sur une ligne, on traque chaque arrêt. Faisons pareil avec votre journée.',
  exemples_fonction: ['Chef de ligne', 'Technicien', 'Responsable production'],
  interets_libelles: {},
  taches: [
    tache('emails', ['*'], 'Lire et rédiger des e-mails'),
    tache('reunions', ['*'], 'Réunions et comptes rendus'),
    ...['a', 'b', 'c', 'd'].map((x) => tache(`p_${x}`, ['prod'])),
    ...['a', 'b', 'c', 'd'].map((x) => tache(`m_${x}`, ['maint'])),
  ],
}

describe('tachesVisibles', () => {
  it('réunit les tâches du département et les universelles', () => {
    expect(tachesVisibles(BON, 'prod').map((t) => t.id)).toEqual(['emails', 'reunions', 'p_a', 'p_b', 'p_c', 'p_d'])
  })
})

describe('controlerCatalogue', () => {
  it('accepte un catalogue conforme', () => {
    expect(controlerCatalogue(BON, DEPTS)).toEqual([])
  })
  it('signale un département avec trop peu ou trop de tâches', () => {
    const peu = { ...BON, taches: BON.taches.filter((t) => t.id !== 'm_d') }
    expect(controlerCatalogue(peu, DEPTS)).toContain('« Maintenance » a 5 tâches visibles : il en faut entre 6 et 12.')
    const trop = { ...BON, taches: [...BON.taches, ...Array.from({ length: 7 }, (_, i) => tache(`x${i}`, ['prod']))] }
    expect(controlerCatalogue(trop, DEPTS)).toContain('« Production » a 13 tâches visibles : il en faut entre 6 et 12.')
  })
  it('exige les deux tâches universelles', () => {
    const sans = { ...BON, taches: [...BON.taches.filter((t) => t.id !== 'emails'), tache('p_e', ['prod']), tache('m_e', ['maint'])] }
    expect(controlerCatalogue(sans, DEPTS)).toContain('La tâche universelle « emails » est absente.')
  })
  it('refuse les mots qui nomment une solution', () => {
    for (const label of ['Générer le rapport', 'Rapport avec Copilot', 'Suivi par IA', 'Tableau Excel des arrêts', 'Automatiser les relances']) {
      const c = { ...BON, taches: [...BON.taches.slice(0, -1), tache('m_d', ['maint'], label)] }
      expect(controlerCatalogue(c, DEPTS).some((d) => d.startsWith('« ' + label))).toBe(true)
    }
  })
  it('ne confond pas « ia » ni « générer » avec une partie de mot', () => {
    for (const label of ['Suivi de la fiabilité des machines', 'Notes pour la direction générale']) {
      const c = { ...BON, taches: [...BON.taches.slice(0, -1), tache('m_d', ['maint'], label)] }
      expect(controlerCatalogue(c, DEPTS)).toEqual([])
    }
  })
  it('signale libellé trop long, doublon, mots-clés manquants, département inconnu', () => {
    const c: Catalogue = {
      ...BON,
      taches: [
        ...BON.taches.slice(0, -2),
        { ...tache('m_c', ['maint'], 'x'.repeat(71)) },
        { ...tache('m_c', ['maint']), kw: ['un'] },
        tache('z', ['inconnu']),
      ],
    }
    const defauts = controlerCatalogue(c, DEPTS)
    expect(defauts.some((d) => d.includes('dépasse 70 caractères'))).toBe(true)
    expect(defauts).toContain('L’identifiant « m_c » est utilisé deux fois.')
    expect(defauts.some((d) => d.includes('au moins 3 mots-clés'))).toBe(true)
    expect(defauts).toContain('« Tâche z » cite un département inconnu : inconnu.')
  })
})

describe('lireCatalogue', () => {
  it('nettoie les champs et rejette une forme invalide', () => {
    const lu = lireCatalogue({ ...BON, taches: BON.taches.map((t) => ({ ...t, kw: [' UN ', 'Deux', 'trois'] })) })
    expect(lu?.taches[0].kw).toEqual(['un', 'deux', 'trois'])
    expect(lireCatalogue({ accroche: 'x' })).toBeNull()
    expect(lireCatalogue(null)).toBeNull()
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/catalogue.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

`src/lib/diagnostic-ia/catalogue.ts` :

```ts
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
```

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/catalogue.test.ts` → PASS (8 tests).

```bash
git add src/lib/diagnostic-ia/catalogue.ts src/lib/diagnostic-ia/catalogue.test.ts
git commit -m "feat(compliance): add the task catalogue schema and its automatic checks

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 6 : Pack générique

**Files:**
- Create: `src/lib/diagnostic-ia/pack-generique.ts`
- Test: `src/lib/diagnostic-ia/pack-generique.test.ts`

- [ ] **Step 1 : test (échoue)**

```ts
import { describe, expect, it } from 'vitest'
import { controlerCatalogue } from './catalogue'
import { packGenerique } from './pack-generique'
import { FAMILLES } from './referentiels'

describe('packGenerique', () => {
  it('passe les contrôles pour chaque famille de métier', () => {
    for (const f of FAMILLES) {
      const departements = [{ id: 'd1', label: f.label, famille: f.id, effectif: 5 }]
      expect(controlerCatalogue(packGenerique(departements), departements)).toEqual([])
    }
  })
  it('partage les tâches d’une famille entre ses départements', () => {
    const departements = [
      { id: 'a', label: 'Atelier A', famille: 'production' as const, effectif: 5 },
      { id: 'b', label: 'Atelier B', famille: 'production' as const, effectif: 5 },
      { id: 'c', label: 'Compta', famille: 'finance' as const, effectif: 2 },
    ]
    const pack = packGenerique(departements)
    expect(controlerCatalogue(pack, departements)).toEqual([])
    expect(pack.taches.find((t) => t.id === 'prod_rapport_poste')?.d).toEqual(['a', 'b'])
    expect(pack.taches.some((t) => t.id.startsWith('maint_'))).toBe(false)
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/pack-generique.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

`src/lib/diagnostic-ia/pack-generique.ts` :

```ts
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import type { FamilleId, PisteId } from './referentiels'

type Modele = { id: string; label: string; kw: string[]; pistes: PisteId[] }

const UNIVERSELLES: Modele[] = [
  { id: 'emails', label: 'Lire et rédiger des e-mails', kw: ['mail', 'e-mail', 'courriel', 'relance', 'message'], pistes: ['redaction'] },
  { id: 'reunions', label: 'Réunions et comptes rendus', kw: ['reunion', 'compte rendu', 'cr', 'point', 'comite'], pistes: ['redaction', 'diffusion'] },
  { id: 'presentations', label: 'Préparer des présentations', kw: ['presentation', 'diapositive', 'slide', 'revue'], pistes: ['redaction'] },
]

const PAR_FAMILLE: Record<FamilleId, Modele[]> = {
  production: [
    { id: 'prod_rapport_poste', label: 'Rapport de fin de poste', kw: ['poste', 'passation', 'releve', 'quart'], pistes: ['redaction'] },
    { id: 'prod_arrets', label: 'Saisie et suivi des arrêts', kw: ['arret', 'panne', 'rendement', 'incident'], pistes: ['collecte', 'analyse'] },
    { id: 'prod_planning', label: "Planning et affectation de l'équipe", kw: ['planning', 'affectation', 'roulement', 'absence'], pistes: ['alertes'] },
    { id: 'prod_indicateurs', label: 'Rapports et indicateurs mensuels', kw: ['mensuel', 'indicateur', 'bilan', 'tableau de bord'], pistes: ['analyse'] },
    { id: 'prod_consignes', label: "Consignes et briefings d'équipe", kw: ['consigne', 'briefing', 'securite', 'affichage'], pistes: ['diffusion'] },
  ],
  maintenance: [
    { id: 'maint_interventions', label: "Comptes rendus d'intervention", kw: ['intervention', 'depannage', 'bon de travail', 'ot'], pistes: ['redaction'] },
    { id: 'maint_preventif', label: 'Maintenance préventive', kw: ['preventif', 'inspection', 'gamme', 'graissage'], pistes: ['alertes'] },
    { id: 'maint_pannes', label: "Analyse de l'historique des pannes", kw: ['historique', 'panne', 'fiabilite', 'recurrent'], pistes: ['analyse'] },
    { id: 'maint_pieces', label: 'Stock de pièces détachées et commandes', kw: ['piece', 'magasin', 'rechange', 'commande'], pistes: ['collecte', 'alertes'] },
    { id: 'maint_documentation', label: 'Chercher dans la documentation technique', kw: ['documentation', 'manuel', 'notice', 'schema'], pistes: ['recherche'] },
  ],
  qualite: [
    { id: 'qual_non_conformites', label: 'Non-conformités et suivi qualité', kw: ['non-conformite', 'reclamation', 'controle', 'qualite'], pistes: ['collecte', 'redaction'] },
    { id: 'qual_audits', label: 'Préparer et suivre les audits', kw: ['audit', 'inspection', 'constat', 'ecart'], pistes: ['redaction', 'alertes'] },
    { id: 'qual_procedures', label: 'Rédiger ou mettre à jour des procédures', kw: ['procedure', 'mode operatoire', 'instruction', 'standard'], pistes: ['redaction'] },
    { id: 'qual_actions', label: "Suivi des plans d'actions", kw: ['action', 'corrective', 'plan', 'suivi'], pistes: ['alertes'] },
    { id: 'qual_incidents', label: 'Déclarations et suivi des incidents', kw: ['incident', 'accident', 'presqu accident', 'securite'], pistes: ['collecte'] },
  ],
  logistique: [
    { id: 'log_stocks', label: 'Suivi des stocks et inventaires', kw: ['stock', 'inventaire', 'rupture', 'magasin'], pistes: ['collecte', 'alertes'] },
    { id: 'log_commandes', label: 'Demandes d’achat et bons de commande', kw: ['commande', 'achat', 'bon', 'demande'], pistes: ['redaction'] },
    { id: 'log_fournisseurs', label: 'Comparer les offres des fournisseurs', kw: ['fournisseur', 'devis', 'offre', 'comparatif'], pistes: ['analyse'] },
    { id: 'log_livraisons', label: 'Suivi des livraisons et des retards', kw: ['livraison', 'retard', 'transport', 'expedition'], pistes: ['alertes'] },
    { id: 'log_douane', label: 'Dossiers d’importation et de transit', kw: ['import', 'transit', 'douane', 'dossier'], pistes: ['collecte'] },
  ],
  finance: [
    { id: 'fin_saisie', label: 'Saisie et pointage des pièces comptables', kw: ['saisie', 'facture', 'pointage', 'piece'], pistes: ['collecte'] },
    { id: 'fin_rapprochement', label: 'Rapprochements bancaires', kw: ['rapprochement', 'banque', 'releve', 'ecart'], pistes: ['analyse'] },
    { id: 'fin_relances', label: 'Relances des impayés', kw: ['relance', 'impaye', 'creance', 'recouvrement'], pistes: ['alertes', 'redaction'] },
    { id: 'fin_reporting', label: 'Rapports financiers mensuels', kw: ['mensuel', 'reporting', 'cloture', 'budget'], pistes: ['analyse'] },
    { id: 'fin_notes_frais', label: 'Notes de frais et justificatifs', kw: ['frais', 'justificatif', 'remboursement', 'mission'], pistes: ['collecte'] },
  ],
  rh: [
    { id: 'rh_recrutement', label: 'Offres d’emploi et tri des candidatures', kw: ['recrutement', 'candidature', 'cv', 'offre'], pistes: ['redaction', 'analyse'] },
    { id: 'rh_dossiers', label: 'Dossiers du personnel et attestations', kw: ['dossier', 'attestation', 'contrat', 'personnel'], pistes: ['redaction'] },
    { id: 'rh_conges', label: 'Suivi des congés et des absences', kw: ['conge', 'absence', 'planning', 'permission'], pistes: ['alertes'] },
    { id: 'rh_paie', label: 'Préparation des éléments de paie', kw: ['paie', 'variable', 'heures', 'prime'], pistes: ['collecte'] },
    { id: 'rh_formation', label: 'Plan et suivi des formations', kw: ['formation', 'plan', 'inscription', 'besoin'], pistes: ['collecte', 'alertes'] },
  ],
  commercial: [
    { id: 'com_devis', label: 'Devis et propositions commerciales', kw: ['devis', 'proposition', 'offre', 'prix'], pistes: ['redaction'] },
    { id: 'com_relances', label: 'Relances des clients et des prospects', kw: ['relance', 'prospect', 'client', 'rappel'], pistes: ['alertes', 'redaction'] },
    { id: 'com_reclamations', label: 'Réponses aux réclamations', kw: ['reclamation', 'plainte', 'litige', 'reponse'], pistes: ['redaction'] },
    { id: 'com_fichier', label: 'Mise à jour du fichier clients', kw: ['fichier', 'client', 'contact', 'base'], pistes: ['collecte'] },
    { id: 'com_ventes', label: 'Suivi des ventes et des objectifs', kw: ['vente', 'objectif', 'chiffre', 'resultat'], pistes: ['analyse'] },
  ],
  direction: [
    { id: 'dir_tableaux', label: 'Tableaux de bord et points de pilotage', kw: ['tableau de bord', 'pilotage', 'indicateur', 'synthese'], pistes: ['analyse'] },
    { id: 'dir_notes', label: 'Notes et synthèses pour la hiérarchie', kw: ['note', 'synthese', 'rapport', 'direction'], pistes: ['redaction'] },
    { id: 'dir_actions', label: 'Suivi des décisions et des actions', kw: ['decision', 'action', 'suivi', 'echeance'], pistes: ['alertes'] },
    { id: 'dir_courriers', label: 'Courriers officiels et réponses', kw: ['courrier', 'lettre', 'reponse', 'officiel'], pistes: ['redaction'] },
    { id: 'dir_veille', label: 'Lire et résumer des documents longs', kw: ['document', 'resume', 'lecture', 'veille'], pistes: ['recherche'] },
  ],
  informatique: [
    { id: 'info_tickets', label: 'Traiter les demandes d’assistance', kw: ['ticket', 'assistance', 'support', 'demande'], pistes: ['redaction', 'recherche'] },
    { id: 'info_comptes', label: 'Créer et suivre les comptes utilisateurs', kw: ['compte', 'acces', 'utilisateur', 'mot de passe'], pistes: ['collecte'] },
    { id: 'info_parc', label: 'Inventaire du matériel et des licences', kw: ['inventaire', 'materiel', 'licence', 'parc'], pistes: ['collecte', 'alertes'] },
    { id: 'info_documentation', label: 'Rédiger des guides et des procédures', kw: ['guide', 'procedure', 'documentation', 'tutoriel'], pistes: ['redaction'] },
    { id: 'info_incidents', label: 'Suivi des incidents et des pannes', kw: ['incident', 'panne', 'coupure', 'reseau'], pistes: ['alertes', 'analyse'] },
  ],
  administration: [
    { id: 'adm_courriers', label: 'Courriers et enregistrement du courrier', kw: ['courrier', 'enregistrement', 'arrivee', 'depart'], pistes: ['redaction', 'collecte'] },
    { id: 'adm_classement', label: 'Classement et recherche de documents', kw: ['classement', 'archive', 'document', 'dossier'], pistes: ['recherche'] },
    { id: 'adm_agenda', label: 'Agendas, rendez-vous et déplacements', kw: ['agenda', 'rendez-vous', 'deplacement', 'mission'], pistes: ['alertes'] },
    { id: 'adm_fournitures', label: 'Commandes de fournitures', kw: ['fourniture', 'commande', 'bureau', 'stock'], pistes: ['collecte'] },
    { id: 'adm_formulaires', label: 'Remplir des formulaires et des dossiers', kw: ['formulaire', 'dossier', 'declaration', 'administratif'], pistes: ['collecte'] },
  ],
}

/**
 * Catalogue de secours, sans modèle : 3 tâches universelles et 5 par famille présente.
 *
 * @example
 * const catalogue = packGenerique(fiche.departements)
 */
export function packGenerique(departements: Fiche['departements']): Catalogue {
  const familles = [...new Set(departements.map((d) => d.famille))]
  return {
    accroche: 'Chaque semaine, des heures partent dans des tâches qui se répètent. Repérons ensemble les vôtres.',
    exemples_fonction: ['Assistant de direction', 'Chef de service', 'Technicien'],
    interets_libelles: {},
    taches: [
      ...UNIVERSELLES.map((m) => ({ ...m, d: ['*'] })),
      ...familles.flatMap((f) =>
        PAR_FAMILLE[f].map((m) => ({ ...m, d: departements.filter((d) => d.famille === f).map((d) => d.id) })),
      ),
    ],
  }
}
```

- [ ] **Step 3 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/pack-generique.test.ts` → PASS (2 tests). Si un libellé
du pack déclenche un mot interdit, reformuler le libellé (pas le contrôle).

```bash
git add src/lib/diagnostic-ia/pack-generique.ts src/lib/diagnostic-ia/pack-generique.test.ts
git commit -m "feat(compliance): add a generic fallback task pack per job family

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 7 : Génération par le modèle

**Files:**
- Modify: `src/lib/entreprise/analyse-ia.ts:270` (`function extraireJson` → `export function extraireJson`)
- Create: `src/lib/diagnostic-ia/generation.ts`
- Test: `src/lib/diagnostic-ia/generation.test.ts`

- [ ] **Step 1 : exporter `extraireJson`**

Dans `src/lib/entreprise/analyse-ia.ts`, remplacer `function extraireJson(contenu: string): unknown {`
par :

```ts
/** Extrait l'objet JSON d'une réponse de modèle, même coupée ou suivie de texte. */
export function extraireJson(contenu: string): unknown {
```

- [ ] **Step 2 : test (échoue)**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const appel = vi.fn()
vi.mock('@/lib/ai/openrouter', () => ({
  openRouterChat: (o: unknown) => appel(o),
  OpenRouterError: class extends Error {},
}))

import { construireMessages, genererCatalogue, modeleDiagnostic } from './generation'
import { packGenerique } from './pack-generique'
import type { Fiche } from './fiche'

const FICHE: Fiche = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie et embouteillage', ville: 'Libreville',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: 'GMAO',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const SORTIE = JSON.stringify(packGenerique(FICHE.departements))

beforeEach(() => {
  appel.mockReset()
  vi.stubEnv('OPENROUTER_API_KEY', 'cle-de-test')
})
afterEach(() => vi.unstubAllEnvs())

describe('construireMessages', () => {
  it('décrit le secteur et les départements sans nom ni contact', () => {
    const texte = construireMessages(FICHE, 'Industrie et BTP').map((m) => m.content).join('\n')
    expect(texte).toContain('Brasserie et embouteillage')
    expect(texte).toContain('"id":"maint"')
    expect(texte).not.toContain('Brasserie du Nord')
    expect(texte).not.toContain('awa@exemple.ga')
    expect(texte).not.toContain('Awa')
    expect(texte).not.toContain('24107123456')
  })
})

describe('modeleDiagnostic', () => {
  it('lit DIAGNOSTIC_GENERATION_MODEL, sinon le modèle de l’analyse entreprise', () => {
    expect(modeleDiagnostic()).toBe('z-ai/glm-5.3-flash')
    vi.stubEnv('DIAGNOSTIC_GENERATION_MODEL', 'fournisseur/modele')
    expect(modeleDiagnostic()).toBe('fournisseur/modele')
  })
})

describe('genererCatalogue', () => {
  it('renvoie le catalogue, ses défauts et la trace de l’appel', async () => {
    appel.mockResolvedValue({ content: SORTIE, usage: { promptTokens: 900, completionTokens: 1200 }, cost: 0.0042, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.defauts).toEqual([])
    expect(r.catalogue.taches.length).toBe(8)
    expect(r.trace).toEqual({ modele: 'z-ai/glm-5.3-flash', jetonsEntree: 900, jetonsSortie: 1200, cout: 0.0042 })
    expect(appel.mock.calls[0][0]).toMatchObject({ jsonObject: true })
  })
  it('garde un catalogue fautif avec la liste de ses défauts', async () => {
    const fautif = JSON.parse(SORTIE)
    fautif.taches[3].label = 'Générer les comptes rendus'
    appel.mockResolvedValue({ content: JSON.stringify(fautif), usage: null, cost: null, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok && r.defauts.length).toBe(1)
  })
  it('retire les départements inventés par le modèle', async () => {
    const invente = JSON.parse(SORTIE)
    invente.taches[3].d = ['maint', 'fabrication']
    appel.mockResolvedValue({ content: JSON.stringify(invente), usage: null, cost: null, finishReason: 'stop' })
    const r = await genererCatalogue(FICHE, 'Industrie et BTP')
    expect(r.ok && r.catalogue.taches[3].d).toEqual(['maint'])
  })
  it('échoue proprement sur une sortie illisible, hors forme ou une panne', async () => {
    appel.mockResolvedValueOnce({ content: 'désolé', usage: null, cost: null, finishReason: 'stop' })
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle a renvoyé une réponse illisible.' })
    appel.mockResolvedValueOnce({ content: '{"taches":[]}', usage: null, cost: null, finishReason: 'stop' })
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle a renvoyé un catalogue incomplet.' })
    appel.mockRejectedValueOnce(new Error('réseau'))
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
  })
  it('refuse sans clé', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', '')
    expect(await genererCatalogue(FICHE, 'x')).toEqual({ ok: false, error: 'La génération par modèle n’est pas configurée.' })
    expect(appel).not.toHaveBeenCalled()
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/generation.test.ts` → FAIL.

- [ ] **Step 3 : implémentation**

`src/lib/diagnostic-ia/generation.ts` :

```ts
import { openRouterChat, type OpenRouterMessage } from '@/lib/ai/openrouter'
import { extraireJson, MODELE_PAR_DEFAUT } from '@/lib/entreprise/analyse-ia'
import { controlerCatalogue, lireCatalogue, type Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import { FAMILLES, INTERETS, LICENCES_IA, PISTES, SUITES } from './referentiels'

/** Modèle OpenRouter de la génération ; DIAGNOSTIC_GENERATION_MODEL permet d'en changer sans redéployer. */
export const modeleDiagnostic = () =>
  process.env.DIAGNOSTIC_GENERATION_MODEL?.trim() || process.env.ENTREPRISE_ANALYSIS_MODEL?.trim() || MODELE_PAR_DEFAUT
export const generationConfiguree = () => Boolean(process.env.OPENROUTER_API_KEY)

const MAX_TOKENS = 8000
const DELAI_MS = 100_000

const SYSTEME = `Tu prépares le questionnaire de diagnostic d'un atelier d'initiation pour Studia Academy, organisme de formation à Libreville (Gabon).
Tu écris le catalogue des tâches répétitives que les personnes de chaque département font chaque semaine.

Règles :
- 6 à 12 tâches visibles par département, en comptant les tâches universelles.
- Deux tâches universelles obligatoires, avec exactement ces identifiants : "emails" (« Lire et rédiger des e-mails ») et "reunions" (« Réunions et comptes rendus »), toutes deux avec d = ["*"].
- Chaque tâche est une ACTIVITÉ décrite avec les mots du métier et du secteur, jamais une solution : aucun nom d'outil ou de logiciel, pas de « IA », « automatiser », « automatique », « générer », « en un clic », « formule », « macro ».
- Libellé de 70 caractères au maximum, en français, sans émoji.
- "id" : minuscules, chiffres et tirets bas, unique.
- "d" : identifiants des départements où la tâche apparaît, pris UNIQUEMENT dans la liste fournie, ou ["*"].
- "kw" : 3 à 6 mots-clés en minuscules sans accents (synonymes, abréviations, termes locaux) pour reconnaître une tâche écrite librement.
- "pistes" : une à trois valeurs parmi ${PISTES.join(', ')}.
Écris aussi :
- "accroche" : une phrase qui relie le secteur à la chasse au temps perdu, 200 caractères au maximum, sans nommer de solution.
- "exemples_fonction" : 3 intitulés de poste plausibles dans cette entreprise.
- "interets_libelles" : pour les clés ${INTERETS.map((i) => i.id).join(', ')}, un libellé de 80 caractères au maximum adapté au secteur.

Réponds uniquement par un objet JSON de cette forme :
{"accroche":"…","exemples_fonction":["…","…","…"],"interets_libelles":{"chiffres":"…"},"taches":[{"id":"…","label":"…","d":["…"],"kw":["…","…","…"],"pistes":["…"]}]}`

const libelle = (liste: readonly { id: string; label: string }[], id: string) => liste.find((e) => e.id === id)?.label ?? id

/**
 * Messages envoyés au modèle. WHY: ni le nom de l'entreprise ni le contact ne partent chez le
 * fournisseur ; le secteur, l'activité et les départements suffisent à écrire le catalogue.
 */
export function construireMessages(fiche: Fiche, secteurLabel: string): OpenRouterMessage[] {
  const contexte = {
    secteur: secteurLabel,
    activite: fiche.activite,
    pays: 'Gabon',
    departements: fiche.departements.map((d) => ({ id: d.id, label: d.label, famille: libelle(FAMILLES, d.famille) })),
    suite_bureautique: libelle(SUITES, fiche.suite),
    licence: libelle(LICENCES_IA, fiche.licence_ia),
    logiciels_metier: fiche.logiciels || 'non précisé',
  }
  return [
    { role: 'system', content: SYSTEME },
    { role: 'user', content: JSON.stringify(contexte) },
  ]
}

export interface TraceGeneration {
  modele: string
  jetonsEntree: number | null
  jetonsSortie: number | null
  cout: number | null
}

export type ResultatGeneration =
  | { ok: true; catalogue: Catalogue; defauts: string[]; trace: TraceGeneration }
  | { ok: false; error: string }

/**
 * Fait écrire le catalogue de tâches par le modèle, puis le passe aux contrôles automatiques.
 * Un catalogue fautif est renvoyé avec ses défauts : l'admin le corrige à la main.
 *
 * @example
 * const r = await genererCatalogue(fiche, 'Industrie et BTP')
 * if (r.ok) enregistrer(r.catalogue, r.defauts, r.trace)
 */
export async function genererCatalogue(fiche: Fiche, secteurLabel: string): Promise<ResultatGeneration> {
  if (!generationConfiguree()) return { ok: false, error: 'La génération par modèle n’est pas configurée.' }
  const modele = modeleDiagnostic()
  let reponse: Awaited<ReturnType<typeof openRouterChat>>
  try {
    reponse = await openRouterChat({
      model: modele,
      messages: construireMessages(fiche, secteurLabel),
      temperature: 0.4,
      maxTokens: MAX_TOKENS,
      jsonObject: true,
      reasoning: { effort: 'low', exclude: true },
      timeoutMs: DELAI_MS,
    })
  } catch {
    return { ok: false, error: 'Le modèle est indisponible pour le moment.' }
  }

  const brut = extraireJson(reponse.content)
  if (!brut || typeof brut !== 'object') return { ok: false, error: 'Le modèle a renvoyé une réponse illisible.' }
  const lu = lireCatalogue(brut)
  if (!lu) return { ok: false, error: 'Le modèle a renvoyé un catalogue incomplet.' }

  // Un département inventé par le modèle est retiré plutôt que de bloquer toute la relecture.
  const connus = new Set(['*', ...fiche.departements.map((d) => d.id)])
  const catalogue: Catalogue = {
    ...lu,
    taches: lu.taches.map((t) => ({ ...t, d: t.d.filter((d) => connus.has(d)) })).filter((t) => t.d.length > 0),
  }
  return {
    ok: true,
    catalogue,
    defauts: controlerCatalogue(catalogue, fiche.departements),
    trace: {
      modele,
      jetonsEntree: reponse.usage?.promptTokens ?? null,
      jetonsSortie: reponse.usage?.completionTokens ?? null,
      cout: reponse.cost,
    },
  }
}
```

- [ ] **Step 4 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/generation.test.ts src/lib/entreprise/analyse-ia.test.ts` → PASS.

```bash
git add src/lib/diagnostic-ia/generation.ts src/lib/diagnostic-ia/generation.test.ts src/lib/entreprise/analyse-ia.ts
git commit -m "feat(ai): generate the diagnostic task catalogue with a language model

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 8 : Actions du gérant

**Files:**
- Modify: `src/lib/security/rate-limit.ts` (deux règles)
- Create: `src/lib/diagnostic-ia/demande-actions.ts`, `src/lib/diagnostic-ia/lecture.ts`
- Test: `src/lib/diagnostic-ia/demande-actions.test.ts`

- [ ] **Step 1 : règles de débit**

Dans `RATE_LIMITS` de `src/lib/security/rate-limit.ts`, ajouter :

```ts
  // Demandes de diagnostic IA : 3 par compte et par jour.
  diagnosticDemandePerUser: { limit: 3, windowSeconds: 86_400 },
```

- [ ] **Step 2 : lectures partagées**

`src/lib/diagnostic-ia/lecture.ts` :

```ts
import type { createAdminClient } from '@/lib/supabase/admin'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'

type Admin = ReturnType<typeof createAdminClient>

export type StatutDiagnostic = 'demande' | 'generation' | 'a_valider' | 'publie' | 'clos' | 'refuse'
/** Une demande dans l'un de ces états bloque une nouvelle demande du même compte. */
export const STATUTS_EN_COURS: StatutDiagnostic[] = ['demande', 'generation', 'a_valider', 'publie']

export const LIBELLES_STATUT: Record<StatutDiagnostic, string> = {
  demande: 'Demande reçue',
  generation: 'Génération en cours',
  a_valider: 'À relire',
  publie: 'Publié',
  clos: 'Clos',
  refuse: 'Refusé',
}

export interface Diagnostic {
  id: string
  company_id: string
  demandeur_id: string | null
  statut: StatutDiagnostic
  code: string | null
  fiche: Fiche
  config: Catalogue | null
  defauts: string[]
  origine_config: 'modele' | 'pack' | null
  modele: string | null
  cout: number | null
  erreur: string | null
  motif_refus: string | null
  genere_le: string | null
  created_at: string
  updated_at: string
}

export const COLONNES_DIAGNOSTIC =
  'id, company_id, demandeur_id, statut, code, fiche, config, defauts, origine_config, modele, cout, erreur, motif_refus, genere_le, created_at, updated_at'

/** La dernière demande d'un compte, ou null. */
export async function lireDerniereDemande(admin: Admin, userId: string): Promise<Diagnostic | null> {
  const { data } = await admin
    .from('company_diagnostics')
    .select(COLONNES_DIAGNOSTIC)
    .eq('demandeur_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
  return ((data ?? [])[0] as Diagnostic | undefined) ?? null
}

/** Toutes les demandes, les plus récentes d'abord (admin). */
export async function lireDiagnostics(admin: Admin): Promise<Diagnostic[]> {
  const { data } = await admin
    .from('company_diagnostics')
    .select(COLONNES_DIAGNOSTIC)
    .order('created_at', { ascending: false })
    .limit(200)
  return (data ?? []) as Diagnostic[]
}

export async function lireDiagnostic(admin: Admin, id: string): Promise<Diagnostic | null> {
  const { data } = await admin.from('company_diagnostics').select(COLONNES_DIAGNOSTIC).eq('id', id).maybeSingle()
  return (data as Diagnostic | null) ?? null
}
```

- [ ] **Step 3 : test (échoue)**

`src/lib/diagnostic-ia/demande-actions.test.ts` :

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const USER = '11111111-1111-4111-8111-111111111111'
const ENTREPRISE = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'

const etat = {
  user: null as { id: string } | null,
  debitOk: true,
  tables: {} as Record<string, Record<string, unknown>[]>,
  insertions: [] as { table: string; valeurs: Record<string, unknown> }[],
}
const whatsapp = vi.fn(async () => true)

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: etat.user } }) } }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { diagnosticDemandePerUser: { limit: 3, windowSeconds: 86_400 } },
  consumeRateLimit: async () => etat.debitOk,
}))
vi.mock('@/lib/whatsapp', () => ({ sendWhatsApp: (...a: unknown[]) => whatsapp(...(a as [])) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filtres: Record<string, unknown> = {}
      let insertion: Record<string, unknown> | null = null
      const lignes = () =>
        (etat.tables[table] ?? []).filter((l) =>
          Object.entries(filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(l[c]) : l[c] === v)),
        )
      const requete = {
        select: () => requete,
        order: () => requete,
        limit: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((filtres[c] = v), requete),
        insert: (v: Record<string, unknown>) => {
          insertion = v
          etat.insertions.push({ table, valeurs: v })
          return requete
        },
        maybeSingle: async () => ({ data: lignes()[0] ?? null, error: null }),
        single: async () => ({ data: insertion ? { id: table === 'company_profiles' ? ENTREPRISE : 'diag-1' } : null, error: null }),
        then: (ok: (r: { data: unknown; error: null }) => unknown) => ok({ data: lignes(), error: null }),
      }
      return requete
    },
  }),
}))

import { demanderDiagnostic } from './demande-actions'

const SAISIE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: 'Libreville',
  departements: [{ label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}

beforeEach(() => {
  etat.user = { id: USER }
  etat.debitOk = true
  etat.tables = {}
  etat.insertions = []
  whatsapp.mockClear()
  vi.stubEnv('STUDIA_TEAM_PHONE', '24100000000')
})

describe('demanderDiagnostic', () => {
  it('refuse un visiteur non connecté', async () => {
    etat.user = null
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Connectez-vous pour demander un diagnostic.' })
    expect(etat.insertions).toEqual([])
  })
  it('refuse une fiche invalide', async () => {
    expect((await demanderDiagnostic({ ...SAISIE, departements: [] })).ok).toBe(false)
    expect(etat.insertions).toEqual([])
  })
  it('refuse au-delà de la limite quotidienne', async () => {
    etat.debitOk = false
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Trop de demandes aujourd’hui. Réessayez demain.' })
  })
  it('refuse une seconde demande tant que la première est en cours', async () => {
    etat.tables.company_diagnostics = [{ id: 'x', demandeur_id: USER, statut: 'a_valider' }]
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: false, error: 'Vous avez déjà une demande en cours.' })
  })
  it('crée l’entreprise si besoin, enregistre la demande et prévient l’équipe', async () => {
    const r = await demanderDiagnostic(SAISIE)
    expect(r).toEqual({ ok: true })
    expect(etat.insertions.map((i) => i.table)).toEqual(['company_profiles', 'company_diagnostics'])
    expect(etat.insertions[0].valeurs).toMatchObject({ user_id: USER, nom_entreprise: 'Brasserie du Nord', contact_email: 'awa@exemple.ga' })
    expect(etat.insertions[1].valeurs).toMatchObject({ company_id: ENTREPRISE, demandeur_id: USER, statut: 'demande' })
    expect((etat.insertions[1].valeurs.fiche as { departements: { id: string }[] }).departements[0].id).toBe('maintenance')
    expect(whatsapp).toHaveBeenCalledTimes(1)
  })
  it('réutilise l’entreprise existante et autorise une demande après un refus', async () => {
    etat.tables.company_profiles = [{ id: ENTREPRISE, user_id: USER }]
    etat.tables.company_diagnostics = [{ id: 'x', demandeur_id: USER, statut: 'refuse' }]
    expect(await demanderDiagnostic(SAISIE)).toEqual({ ok: true })
    expect(etat.insertions.map((i) => i.table)).toEqual(['company_diagnostics'])
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/demande-actions.test.ts` → FAIL.

- [ ] **Step 4 : implémentation**

`src/lib/diagnostic-ia/demande-actions.ts` :

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { SECTEURS } from '@/lib/secteurs'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { sendWhatsApp } from '@/lib/whatsapp'
import { lireFiche } from './fiche'
import { STATUTS_EN_COURS } from './lecture'
import { REFERENTIELS_VERSION } from './referentiels'

type Resultat = { ok: true } | { ok: false; error: string }
const ECHEC: Resultat = { ok: false, error: 'Enregistrement impossible pour le moment. Réessayez.' }

/**
 * Demande de diagnostic IA par un gérant connecté.
 * WHY: aucune génération ici — seul un admin déclenche le modèle, ce qui évite les abus.
 *
 * @example
 * const r = await demanderDiagnostic(saisie)
 * if (!r.ok) afficher(r.error)
 */
export async function demanderDiagnostic(saisie: unknown): Promise<Resultat> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Connectez-vous pour demander un diagnostic.' }

  const lu = lireFiche(saisie, SECTEURS.map((s) => s.slug))
  if (!lu.ok) return lu
  const fiche = lu.fiche

  if (!(await consumeRateLimit(`diag-demande:${user.id}`, RATE_LIMITS.diagnosticDemandePerUser))) {
    return { ok: false, error: 'Trop de demandes aujourd’hui. Réessayez demain.' }
  }

  const admin = createAdminClient()
  const { data: enCours } = await admin
    .from('company_diagnostics')
    .select('id')
    .eq('demandeur_id', user.id)
    .in('statut', STATUTS_EN_COURS)
    .limit(1)
  if ((enCours ?? []).length > 0) return { ok: false, error: 'Vous avez déjà une demande en cours.' }

  const { data: existante } = await admin.from('company_profiles').select('id').eq('user_id', user.id).maybeSingle()
  let companyId = (existante as { id: string } | null)?.id ?? null
  if (!companyId) {
    const secteur = SECTEURS.find((s) => s.slug === fiche.secteur)?.label ?? fiche.secteur
    const { data: creee, error } = await admin
      .from('company_profiles')
      .insert({
        user_id: user.id,
        nom_entreprise: fiche.nom,
        secteur,
        ville: fiche.ville || null,
        contact_nom: fiche.contact.nom,
        contact_email: fiche.contact.email,
        contact_phone: fiche.contact.telephone,
      })
      .select('id')
      .single()
    if (error || !creee) {
      console.error(`[diagnostic-ia] création de l'entreprise impossible (${error?.code})`)
      return ECHEC
    }
    companyId = (creee as { id: string }).id
  }

  const { error } = await admin
    .from('company_diagnostics')
    .insert({ company_id: companyId, demandeur_id: user.id, statut: 'demande', fiche, referentiels_version: REFERENTIELS_VERSION })
    .select('id')
    .single()
  if (error) {
    console.error(`[diagnostic-ia] demande impossible (${error.code})`)
    return ECHEC
  }

  const telephone = process.env.STUDIA_TEAM_PHONE
  if (telephone) {
    // Le message à l'équipe ne doit jamais faire échouer la demande.
    await sendWhatsApp(telephone, `Nouvelle demande de diagnostic IA : ${fiche.nom} (${fiche.departements.length} département(s)). À traiter dans /admin/entreprise/diagnostics`).catch(() => false)
  }
  revalidatePath('/entreprise/diagnostic')
  revalidatePath('/admin/entreprise/diagnostics')
  return { ok: true }
}
```

- [ ] **Step 5 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/demande-actions.test.ts` → PASS (6 tests).
Run: `npx tsc --noEmit` → aucune erreur.

```bash
git add src/lib/diagnostic-ia/demande-actions.ts src/lib/diagnostic-ia/demande-actions.test.ts src/lib/diagnostic-ia/lecture.ts src/lib/security/rate-limit.ts
git commit -m "feat(api): let a signed-in manager request an AI diagnostic

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 9 : Écrans du gérant

**Files:**
- Create: `src/components/diagnostic-ia/FormulaireDiagnostic.tsx`, `src/components/diagnostic-ia/SuiviDemande.tsx`
- Modify: `src/app/entreprise/diagnostic/page.tsx`, `src/app/entreprise/page.tsx`

- [ ] **Step 1 : formulaire**

`src/components/diagnostic-ia/FormulaireDiagnostic.tsx` :

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { demanderDiagnostic } from '@/lib/diagnostic-ia/demande-actions'
import { FAMILLES, LICENCES_IA, SUITES } from '@/lib/diagnostic-ia/referentiels'

interface Props {
  secteurs: { slug: string; label: string }[]
  contact: { nom: string; email: string; telephone: string }
}

const CHAMP = 'rounded-xl border-[#e2e8f0]'
const SELECT = 'h-10 w-full rounded-xl border border-[#e2e8f0] bg-white px-3 text-sm focus:border-[#e97e42] focus:outline-none'
const MAX_DEPARTEMENTS = 12

/**
 * Formulaire court de demande de diagnostic IA (fiche entreprise).
 *
 * @example
 * <FormulaireDiagnostic secteurs={secteurs} contact={{ nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '' }} />
 */
export function FormulaireDiagnostic({ secteurs, contact }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const [f, setF] = useState({
    nom: '', secteur: '', activite: '', ville: '', suite: 'inconnu', licence_ia: 'inconnu', logiciels: '',
    contact,
  })
  const [departements, setDepartements] = useState([{ label: '', famille: 'administration', effectif: '' }])

  const majDepartement = (i: number, champ: 'label' | 'famille' | 'effectif', valeur: string) =>
    setDepartements((liste) => liste.map((d, k) => (k === i ? { ...d, [champ]: valeur } : d)))

  const complet =
    f.nom.trim() && f.secteur && f.activite.trim() && f.contact.nom.trim() && f.contact.email.trim() && f.contact.telephone.trim() &&
    departements.every((d) => d.label.trim() && Number(d.effectif) >= 1)

  const envoyer = (e: React.FormEvent) => {
    e.preventDefault()
    if (pending || !complet) return
    setErreur(null)
    startTransition(async () => {
      try {
        const r = await demanderDiagnostic({
          ...f,
          departements: departements.map((d) => ({ label: d.label, famille: d.famille, effectif: Number(d.effectif) })),
        })
        if (r.ok) router.refresh()
        else setErreur(r.error)
      } catch {
        setErreur('Envoi impossible pour le moment. Réessayez.')
      }
    })
  }

  return (
    <form onSubmit={envoyer} className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Votre entreprise</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="diag-nom">Nom de l&apos;entreprise *</Label>
            <Input id="diag-nom" maxLength={120} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-secteur">Secteur *</Label>
            <select id="diag-secteur" value={f.secteur} onChange={(e) => setF({ ...f, secteur: e.target.value })} className={SELECT}>
              <option value="">Choisir…</option>
              {secteurs.map((s) => <option key={s.slug} value={s.slug}>{s.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-activite">Activité précise *</Label>
            <Input id="diag-activite" maxLength={120} placeholder="Ex. brasserie et embouteillage" value={f.activite} onChange={(e) => setF({ ...f, activite: e.target.value })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-ville">Ville</Label>
            <Input id="diag-ville" maxLength={80} value={f.ville} onChange={(e) => setF({ ...f, ville: e.target.value })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-heading text-lg font-bold text-gray-900">Vos départements</legend>
        <p className="text-sm text-gray-600">Ceux qui répondront au questionnaire, tels qu&apos;on les appelle chez vous.</p>
        {departements.map((d, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-[#f0ebe3] bg-white p-3 sm:grid-cols-[1.4fr_1.2fr_0.6fr_auto]">
            <Input aria-label={`Nom du département ${i + 1}`} placeholder="Ex. Maintenance" maxLength={60} value={d.label} onChange={(e) => majDepartement(i, 'label', e.target.value)} className={CHAMP} />
            <select aria-label={`Famille de métier du département ${i + 1}`} value={d.famille} onChange={(e) => majDepartement(i, 'famille', e.target.value)} className={SELECT}>
              {FAMILLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            <Input aria-label={`Effectif du département ${i + 1}`} type="number" min={1} max={5000} placeholder="Effectif" value={d.effectif} onChange={(e) => majDepartement(i, 'effectif', e.target.value)} className={CHAMP} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Retirer le département ${i + 1}`} disabled={departements.length === 1} onClick={() => setDepartements((l) => l.filter((_, k) => k !== i))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {departements.length < MAX_DEPARTEMENTS && (
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => setDepartements((l) => [...l, { label: '', famille: 'administration', effectif: '' }])}>
            <Plus className="mr-1 h-4 w-4" />Ajouter un département
          </Button>
        )}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Vos outils</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="diag-suite">Suite bureautique *</Label>
            <select id="diag-suite" value={f.suite} onChange={(e) => setF({ ...f, suite: e.target.value })} className={SELECT}>
              {SUITES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-licence">Licence IA disponible *</Label>
            <select id="diag-licence" value={f.licence_ia} onChange={(e) => setF({ ...f, licence_ia: e.target.value })} className={SELECT}>
              {LICENCES_IA.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="diag-logiciels">Logiciels métier</Label>
            <Input id="diag-logiciels" maxLength={200} placeholder="Ex. logiciel de paie, de stock…" value={f.logiciels} onChange={(e) => setF({ ...f, logiciels: e.target.value })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Votre contact</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-nom">Nom *</Label>
            <Input id="diag-contact-nom" autoComplete="name" value={f.contact.nom} onChange={(e) => setF({ ...f, contact: { ...f.contact, nom: e.target.value } })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-email">E-mail *</Label>
            <Input id="diag-contact-email" type="email" autoComplete="email" value={f.contact.email} onChange={(e) => setF({ ...f, contact: { ...f.contact, email: e.target.value } })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-tel">WhatsApp *</Label>
            <Input id="diag-contact-tel" type="tel" autoComplete="tel" placeholder="+241 07 XX XX XX" value={f.contact.telephone} onChange={(e) => setF({ ...f, contact: { ...f.contact, telephone: e.target.value } })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <Button type="submit" disabled={pending || !complet} className="w-full rounded-xl bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white sm:w-auto">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Envoi en cours" /> : 'Demander mon diagnostic'}
      </Button>
    </form>
  )
}
```

- [ ] **Step 2 : suivi**

`src/components/diagnostic-ia/SuiviDemande.tsx` :

```tsx
import { Clock, XCircle } from 'lucide-react'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'

/**
 * Ce que voit le gérant tant que son questionnaire n'est pas publié.
 *
 * @example
 * <SuiviDemande diagnostic={diagnostic} />
 */
export function SuiviDemande({ diagnostic }: { diagnostic: Diagnostic }) {
  if (diagnostic.statut === 'refuse') {
    return (
      <div role="status" className="rounded-3xl border border-red-200 bg-red-50 p-8 text-center">
        <XCircle className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
        <h2 className="mt-3 font-heading text-xl font-bold text-gray-900">Votre demande n&apos;a pas été retenue</h2>
        {diagnostic.motif_refus && <p className="mt-2 text-sm text-gray-700">{diagnostic.motif_refus}</p>}
        <p className="mt-2 text-sm text-gray-600">Vous pouvez envoyer une nouvelle demande ci-dessous.</p>
      </div>
    )
  }
  return (
    <div role="status" className="rounded-3xl border border-[#f0ebe3] bg-white p-8 text-center">
      <Clock className="mx-auto h-10 w-10 text-[#e97e42]" aria-hidden="true" />
      <h2 className="mt-3 font-heading text-xl font-bold text-gray-900">Votre questionnaire est en préparation</h2>
      <p className="mt-2 text-sm text-gray-600">
        Notre équipe écrit le questionnaire de {diagnostic.fiche.nom} à partir de votre secteur et de vos{' '}
        {diagnostic.fiche.departements.length} département{diagnostic.fiche.departements.length > 1 ? 's' : ''}, puis le relit.
        Vous recevrez le lien à partager à vos équipes par e-mail et sur WhatsApp.
      </p>
    </div>
  )
}
```

- [ ] **Step 3 : page**

`src/app/entreprise/diagnostic/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/header'
import { FormulaireDiagnostic } from '@/components/diagnostic-ia/FormulaireDiagnostic'
import { SuiviDemande } from '@/components/diagnostic-ia/SuiviDemande'
import { lireDerniereDemande } from '@/lib/diagnostic-ia/lecture'
import { SECTEURS } from '@/lib/secteurs'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const metadata = { title: 'Diagnostic IA de votre entreprise — Studia Academy' }

/** Demande de diagnostic IA : formulaire court, puis suivi de la demande. */
export default async function DiagnosticEntreprisePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/entreprise/diagnostic')

  const demande = await lireDerniereDemande(createAdminClient(), user.id)
  const enAttente = demande && ['demande', 'generation', 'a_valider', 'publie'].includes(demande.statut)
  const meta = (user.user_metadata ?? {}) as { full_name?: string; phone?: string }

  return (
    <div className="relative flex min-h-screen flex-col bg-[#fbf8f3]">
      <Header />
      <main className="flex-1 pb-16 pt-24">
        <div className="mx-auto max-w-3xl space-y-8 px-4 sm:px-6 lg:px-8">
          <div>
            <p className="inline-block rounded-full bg-[#fff7ed] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#a84d16]">Diagnostic IA</p>
            <h1 className="mt-3 font-heading text-3xl font-extrabold text-gray-900">Où part le temps de vos équipes ?</h1>
            <p className="mt-2 text-gray-600">
              Décrivez votre entreprise en deux minutes. Nous préparons un questionnaire adapté à votre secteur et à vos
              départements, que vos équipes remplissent en 8 minutes sur leur téléphone.
            </p>
          </div>
          {demande && (enAttente || demande.statut === 'refuse') && <SuiviDemande diagnostic={demande} />}
          {!enAttente && (
            <FormulaireDiagnostic
              secteurs={SECTEURS.map((s) => ({ slug: s.slug, label: s.label }))}
              contact={{ nom: meta.full_name ?? '', email: user.email ?? '', telephone: meta.phone ?? '' }}
            />
          )}
        </div>
      </main>
    </div>
  )
}
```

- [ ] **Step 4 : encart de `/entreprise`**

Dans `src/app/entreprise/page.tsx`, dans la section `{/* DIAGNOSTIC */}`, remplacer le titre, le
paragraphe, le libellé du lien et les trois étapes par :

- titre : `Où part le temps de vos équipes ?`
- paragraphe : `Un questionnaire écrit pour votre secteur et vos départements. Chaque salarié repart avec son bilan ; vous recevez la synthèse et des pistes de formation.`
- lien (href inchangé `/entreprise/diagnostic`) : `Demander mon diagnostic`
- étapes : `'Vous décrivez votre entreprise en deux minutes'`, `'Vos équipes répondent en 8 minutes sur leur téléphone'`, `'Vous recevez la synthèse par département'`

Remplacer aussi le dégradé violet `from-[#7C3AED] to-[#4c1d95]` par `from-[#141828] to-[#262b45]`
et les deux `text-[#4c1d95]` par `text-[#141828]`, pour rester dans les couleurs Studia.

- [ ] **Step 5 : vérifier à l'écran**

Run: `npx tsc --noEmit` → aucune erreur.
Démarrer `studia-dev` (preview_start), ouvrir `/entreprise` : l'encart porte les nouveaux textes.
Ouvrir `/entreprise/diagnostic` sans session : redirection vers `/login?redirect=/entreprise/diagnostic`.
La base locale n'a pas les nouvelles tables tant que la migration n'y est pas appliquée : le
dire dans le compte rendu si le formulaire n'a pas pu être soumis.

- [ ] **Step 6 : commit**

```bash
git add src/components/diagnostic-ia src/app/entreprise
git commit -m "feat(builder): add the diagnostic request form and its waiting screen

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 10 : Actions de l'admin

**Files:**
- Modify: `src/lib/security/rate-limit.ts`, `.env.example`
- Create: `src/lib/diagnostic-ia/admin-actions.ts`
- Test: `src/lib/diagnostic-ia/admin-actions.test.ts`

- [ ] **Step 1 : plafond quotidien**

Dans `src/lib/security/rate-limit.ts`, ajouter sous `RATE_LIMITS` :

```ts
/** Générations de diagnostic par jour, tous admins confondus (DIAGNOSTIC_GENERATION_DAILY_CAP, 20 par défaut). */
export function plafondGenerationDiagnostic(): RateLimitRule {
  const lu = Number(process.env.DIAGNOSTIC_GENERATION_DAILY_CAP)
  return { limit: Number.isInteger(lu) && lu > 0 ? lu : 20, windowSeconds: 86_400 }
}
```

Dans `.env.example`, sous `ENTREPRISE_ANALYSIS_MODEL` :

```bash
# Diagnostic IA entreprise : modèle OpenRouter de la génération du catalogue (repli : ENTREPRISE_ANALYSIS_MODEL)
DIAGNOSTIC_GENERATION_MODEL=
# Nombre maximal de générations par jour, tous admins confondus
DIAGNOSTIC_GENERATION_DAILY_CAP=20
```

- [ ] **Step 2 : test (échoue)**

`src/lib/diagnostic-ia/admin-actions.test.ts` :

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packGenerique } from './pack-generique'

const ID = '3f1c2b7a-6d5e-4f80-9a1b-2c3d4e5f6071'
const FICHE = {
  nom: 'Brasserie du Nord', secteur: 'industrie-btp', activite: 'Brasserie', ville: '',
  departements: [{ id: 'maint', label: 'Maintenance', famille: 'maintenance', effectif: 15 }],
  suite: 'm365', licence_ia: 'copilot_chat', logiciels: '',
  contact: { nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '+24107123456' },
}
const CATALOGUE = packGenerique(FICHE.departements as never)

const etat = {
  admin: true,
  debitOk: true,
  ligne: null as Record<string, unknown> | null,
  majs: [] as Record<string, unknown>[],
}
const generer = vi.fn()

vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: async () => {
    if (!etat.admin) throw new Error('REDIRECTION')
    return { userId: 'admin-1', role: 'admin' }
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate-limit', () => ({
  plafondGenerationDiagnostic: () => ({ limit: 20, windowSeconds: 86_400 }),
  consumeRateLimit: async () => etat.debitOk,
}))
vi.mock('./generation', () => ({ genererCatalogue: (...a: unknown[]) => generer(...a) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from() {
      let maj: Record<string, unknown> | null = null
      const filtres: Record<string, unknown> = {}
      const correspond = () =>
        etat.ligne !== null &&
        Object.entries(filtres).every(([c, v]) => (Array.isArray(v) ? v.includes(etat.ligne![c]) : etat.ligne![c] === v))
      const requete = {
        select: () => requete,
        eq: (c: string, v: unknown) => ((filtres[c] = v), requete),
        in: (c: string, v: unknown[]) => ((filtres[c] = v), requete),
        update: (v: Record<string, unknown>) => ((maj = v), requete),
        maybeSingle: async () => ({ data: correspond() ? etat.ligne : null, error: null }),
        then: (ok: (r: { data: unknown; error: null }) => unknown) => {
          if (maj && correspond()) {
            etat.majs.push(maj)
            etat.ligne = { ...etat.ligne!, ...maj }
            return ok({ data: [{ id: ID }], error: null })
          }
          return ok({ data: [], error: null })
        },
      }
      return requete
    },
  }),
}))

import { enregistrerCatalogue, genererDiagnostic, refuserDiagnostic, utiliserPackGenerique } from './admin-actions'

beforeEach(() => {
  etat.admin = true
  etat.debitOk = true
  etat.ligne = { id: ID, statut: 'demande', fiche: FICHE, config: null, updated_at: new Date().toISOString() }
  etat.majs = []
  generer.mockReset()
})

describe('genererDiagnostic', () => {
  it('refuse un compte non admin avant toute lecture', async () => {
    etat.admin = false
    await expect(genererDiagnostic(ID)).rejects.toThrow('REDIRECTION')
    expect(generer).not.toHaveBeenCalled()
  })
  it('refuse un identifiant invalide et une demande introuvable', async () => {
    expect(await genererDiagnostic('x')).toEqual({ ok: false, error: 'Demande introuvable.' })
    etat.ligne = null
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Demande introuvable.' })
  })
  it('refuse quand le plafond du jour est atteint, sans appeler le modèle', async () => {
    etat.debitOk = false
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Plafond de générations atteint pour aujourd’hui.' })
    expect(generer).not.toHaveBeenCalled()
  })
  it('refuse une demande publiée, close ou refusée', async () => {
    for (const statut of ['publie', 'clos', 'refuse']) {
      etat.ligne = { ...etat.ligne!, statut }
      expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Cette demande ne peut plus être générée.' })
    }
  })
  it('ne lance pas deux générations en même temps', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation' }
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Une génération est déjà en cours.' })
  })
  it('reprend une génération restée bloquée plus de cinq minutes', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'generation', updated_at: new Date(Date.now() - 6 * 60_000).toISOString() }
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: [], trace: { modele: 'm', jetonsEntree: 1, jetonsSortie: 2, cout: 0.01 } })
    expect((await genererDiagnostic(ID)).ok).toBe(true)
  })
  it('enregistre le catalogue, ses défauts et la trace', async () => {
    generer.mockResolvedValue({ ok: true, catalogue: CATALOGUE, defauts: ['un défaut'], trace: { modele: 'm', jetonsEntree: 900, jetonsSortie: 1200, cout: 0.004 } })
    expect(await genererDiagnostic(ID)).toEqual({ ok: true, defauts: ['un défaut'] })
    expect(etat.majs[0]).toMatchObject({ statut: 'generation' })
    expect(etat.majs[1]).toMatchObject({
      statut: 'a_valider', config: CATALOGUE, defauts: ['un défaut'], origine_config: 'modele',
      modele: 'm', jetons_entree: 900, jetons_sortie: 1200, cout: 0.004, erreur: null,
    })
  })
  it('revient à « demande » avec le message quand le modèle échoue', async () => {
    generer.mockResolvedValue({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(await genererDiagnostic(ID)).toEqual({ ok: false, error: 'Le modèle est indisponible pour le moment.' })
    expect(etat.majs[1]).toMatchObject({ statut: 'demande', erreur: 'Le modèle est indisponible pour le moment.' })
  })
})

describe('utiliserPackGenerique', () => {
  it('pose le pack sans appeler le modèle', async () => {
    expect(await utiliserPackGenerique(ID)).toEqual({ ok: true, defauts: [] })
    expect(generer).not.toHaveBeenCalled()
    expect(etat.majs[0]).toMatchObject({ statut: 'a_valider', origine_config: 'pack', defauts: [] })
  })
})

describe('enregistrerCatalogue', () => {
  it('enregistre une correction et recalcule les défauts', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    const corrige = { ...CATALOGUE, taches: CATALOGUE.taches.slice(0, 5) }
    const r = await enregistrerCatalogue(ID, corrige)
    expect(r.ok && r.defauts).toEqual(['« Maintenance » a 5 tâches visibles : il en faut entre 6 et 12.'])
  })
  it('refuse une forme invalide et une demande qui n’est pas en relecture', async () => {
    etat.ligne = { ...etat.ligne!, statut: 'a_valider', config: CATALOGUE }
    expect(await enregistrerCatalogue(ID, { taches: [] })).toEqual({ ok: false, error: 'Catalogue invalide.' })
    etat.ligne = { ...etat.ligne!, statut: 'demande' }
    expect(await enregistrerCatalogue(ID, CATALOGUE)).toEqual({ ok: false, error: 'Cette demande n’est pas en relecture.' })
  })
})

describe('refuserDiagnostic', () => {
  it('exige un motif et enregistre le refus', async () => {
    expect(await refuserDiagnostic(ID, '  ')).toEqual({ ok: false, error: 'Indiquez le motif du refus.' })
    expect(await refuserDiagnostic(ID, 'Demande en double')).toEqual({ ok: true })
    expect(etat.majs[0]).toMatchObject({ statut: 'refuse', motif_refus: 'Demande en double' })
  })
})
```

Run: `npx vitest run src/lib/diagnostic-ia/admin-actions.test.ts` → FAIL.

- [ ] **Step 3 : implémentation**

`src/lib/diagnostic-ia/admin-actions.ts` :

```ts
'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { SECTEURS } from '@/lib/secteurs'
import { consumeRateLimit, plafondGenerationDiagnostic } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { controlerCatalogue, lireCatalogue } from './catalogue'
import type { Fiche } from './fiche'
import { genererCatalogue } from './generation'
import { packGenerique } from './pack-generique'

/**
 * Actions de l'admin sur une demande de diagnostic IA. Chaque action commence par
 * requireAdmin() : un compte non admin est renvoyé avant toute lecture ou écriture.
 */

type Echec = { ok: false; error: string }
type AvecDefauts = { ok: true; defauts: string[] } | Echec
const INTROUVABLE: Echec = { ok: false, error: 'Demande introuvable.' }
const LISTE = '/admin/entreprise/diagnostics'
/** Au-delà, une génération restée à l'état « generation » est considérée comme perdue. */
const GENERATION_BLOQUEE_MS = 5 * 60_000

type Admin = ReturnType<typeof createAdminClient>
interface Ligne { id: string; statut: string; fiche: Fiche; updated_at: string }

function revalider(id: string) {
  revalidatePath(LISTE)
  revalidatePath(`${LISTE}/${id}`)
  revalidatePath('/entreprise/diagnostic')
}

async function lire(admin: Admin, id: string): Promise<Ligne | null> {
  if (!estUuid(id)) return null
  const { data } = await admin.from('company_diagnostics').select('id, statut, fiche, updated_at').eq('id', id).maybeSingle()
  return (data as Ligne | null) ?? null
}

/** Mise à jour conditionnée au statut attendu : faux si une autre action est passée entre-temps. */
async function majSi(admin: Admin, id: string, statuts: string[], valeurs: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await admin.from('company_diagnostics').update(valeurs).eq('id', id).in('statut', statuts).select('id')
  if (error) console.error(`[diagnostic-ia] mise à jour impossible (${error.code})`)
  return !error && (data ?? []).length > 0
}

/**
 * Fait écrire le catalogue par le modèle. Verrou d'état : deux clics ne lancent qu'un appel.
 *
 * @example
 * const r = await genererDiagnostic(id)
 * if (r.ok) afficher(r.defauts)
 */
export async function genererDiagnostic(id: string): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE

  const bloquee = ligne.statut === 'generation' && Date.now() - new Date(ligne.updated_at).getTime() > GENERATION_BLOQUEE_MS
  if (ligne.statut === 'generation' && !bloquee) return { ok: false, error: 'Une génération est déjà en cours.' }
  if (!['demande', 'a_valider', 'generation'].includes(ligne.statut)) return { ok: false, error: 'Cette demande ne peut plus être générée.' }

  if (!(await consumeRateLimit('diag-generation:jour', plafondGenerationDiagnostic()))) {
    return { ok: false, error: 'Plafond de générations atteint pour aujourd’hui.' }
  }
  if (!(await majSi(admin, id, [ligne.statut], { statut: 'generation', erreur: null }))) {
    return { ok: false, error: 'Une génération est déjà en cours.' }
  }

  const secteur = SECTEURS.find((s) => s.slug === ligne.fiche.secteur)?.label ?? ligne.fiche.secteur
  const r = await genererCatalogue(ligne.fiche, secteur)
  if (!r.ok) {
    await majSi(admin, id, ['generation'], { statut: 'demande', erreur: r.error })
    revalider(id)
    return r
  }
  await majSi(admin, id, ['generation'], {
    statut: 'a_valider',
    config: r.catalogue,
    defauts: r.defauts,
    origine_config: 'modele',
    modele: r.trace.modele,
    jetons_entree: r.trace.jetonsEntree,
    jetons_sortie: r.trace.jetonsSortie,
    cout: r.trace.cout,
    erreur: null,
    genere_le: new Date().toISOString(),
  })
  revalider(id)
  return { ok: true, defauts: r.defauts }
}

/** Part du catalogue de secours, sans modèle. */
export async function utiliserPackGenerique(id: string): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (!['demande', 'a_valider'].includes(ligne.statut)) return { ok: false, error: 'Cette demande ne peut plus être modifiée.' }
  const catalogue = packGenerique(ligne.fiche.departements)
  const defauts = controlerCatalogue(catalogue, ligne.fiche.departements)
  if (!(await majSi(admin, id, [ligne.statut], { statut: 'a_valider', config: catalogue, defauts, origine_config: 'pack', erreur: null }))) {
    return { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }
  }
  revalider(id)
  return { ok: true, defauts }
}

/** Enregistre le catalogue corrigé par l'admin et recalcule ses défauts. */
export async function enregistrerCatalogue(id: string, saisie: unknown): Promise<AvecDefauts> {
  await requireAdmin()
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (ligne.statut !== 'a_valider') return { ok: false, error: 'Cette demande n’est pas en relecture.' }
  const catalogue = lireCatalogue(saisie)
  if (!catalogue) return { ok: false, error: 'Catalogue invalide.' }
  const defauts = controlerCatalogue(catalogue, ligne.fiche.departements)
  if (!(await majSi(admin, id, ['a_valider'], { config: catalogue, defauts }))) {
    return { ok: false, error: 'Enregistrement impossible. Rechargez la page.' }
  }
  revalider(id)
  return { ok: true, defauts }
}

/** Refuse une demande, avec un motif montré au gérant. */
export async function refuserDiagnostic(id: string, motif: string): Promise<{ ok: true } | Echec> {
  await requireAdmin()
  const texte = (motif ?? '').trim().slice(0, 300)
  if (!texte) return { ok: false, error: 'Indiquez le motif du refus.' }
  const admin = createAdminClient()
  const ligne = await lire(admin, id)
  if (!ligne) return INTROUVABLE
  if (!(await majSi(admin, id, ['demande', 'a_valider'], { statut: 'refuse', motif_refus: texte }))) {
    return { ok: false, error: 'Cette demande ne peut plus être refusée.' }
  }
  revalider(id)
  return { ok: true }
}
```

Le plafond quotidien est consommé avant le verrou : un double clic refusé par le verrou compte
quand même pour un appel. C'est voulu (plus simple, et le plafond reste une borne haute).

- [ ] **Step 4 : vérifier et commit**

Run: `npx vitest run src/lib/diagnostic-ia/admin-actions.test.ts` → PASS (12 tests).
Run: `npx tsc --noEmit` → aucune erreur.

```bash
git add src/lib/diagnostic-ia/admin-actions.ts src/lib/diagnostic-ia/admin-actions.test.ts src/lib/security/rate-limit.ts .env.example
git commit -m "feat(api): let an admin generate, edit and refuse a diagnostic catalogue

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 11 : Écrans de l'admin

**Files:**
- Create: `src/components/admin/DiagnosticsList.tsx`, `src/components/admin/DiagnosticRelecture.tsx`, `src/app/(admin)/admin/entreprise/diagnostics/page.tsx`, `src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx`
- Modify: `src/components/admin/EntreprisesList.tsx` (lien vers la liste)

- [ ] **Step 1 : liste**

`src/components/admin/DiagnosticsList.tsx` :

```tsx
import Link from 'next/link'
import { LIBELLES_STATUT, type Diagnostic } from '@/lib/diagnostic-ia/lecture'

const TON: Record<string, string> = {
  demande: 'bg-amber-50 text-amber-800',
  generation: 'bg-blue-50 text-blue-700',
  a_valider: 'bg-violet-50 text-violet-700',
  publie: 'bg-emerald-50 text-emerald-700',
  clos: 'bg-gray-100 text-gray-600',
  refuse: 'bg-red-50 text-red-700',
}
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Libreville' })

/**
 * Liste des demandes de diagnostic IA, les plus récentes d'abord.
 *
 * @example
 * <DiagnosticsList diagnostics={diagnostics} />
 */
export function DiagnosticsList({ diagnostics }: { diagnostics: Diagnostic[] }) {
  if (diagnostics.length === 0) {
    return <p className="rounded-2xl border bg-white p-8 text-center text-sm text-gray-500">Aucune demande de diagnostic pour le moment.</p>
  }
  return (
    <ul className="divide-y rounded-2xl border bg-white">
      {diagnostics.map((d) => (
        <li key={d.id}>
          <Link href={`/admin/entreprise/diagnostics/${d.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-[#fbf8f3]">
            <span className="min-w-0">
              <span className="block truncate font-semibold text-gray-900">{d.fiche.nom}</span>
              <span className="block truncate text-xs text-gray-500">
                {d.fiche.activite} · {d.fiche.departements.length} département{d.fiche.departements.length > 1 ? 's' : ''} · reçue le {date(d.created_at)}
              </span>
            </span>
            <span className={`flex-shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${TON[d.statut] ?? TON.clos}`}>
              {LIBELLES_STATUT[d.statut]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
```

- [ ] **Step 2 : relecture**

`src/components/admin/DiagnosticRelecture.tsx` :

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { enregistrerCatalogue, genererDiagnostic, refuserDiagnostic, utiliserPackGenerique } from '@/lib/diagnostic-ia/admin-actions'
import type { Catalogue, Tache } from '@/lib/diagnostic-ia/catalogue'
import type { Diagnostic } from '@/lib/diagnostic-ia/lecture'

interface Props {
  diagnostic: Diagnostic
  /** Faux si aucune clé de modèle n'est configurée : seul le pack générique est proposé. */
  modeleDisponible: boolean
}

const nouvelleTache = (n: number): Tache => ({ id: `tache_${n}`, label: '', d: ['*'], kw: [], pistes: [] })

/**
 * Génération et relecture du catalogue d'une demande de diagnostic IA.
 *
 * @example
 * <DiagnosticRelecture diagnostic={diagnostic} modeleDisponible />
 */
export function DiagnosticRelecture({ diagnostic, modeleDisponible }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(diagnostic.erreur)
  const [defauts, setDefauts] = useState<string[]>(diagnostic.defauts)
  const [catalogue, setCatalogue] = useState<Catalogue | null>(diagnostic.config)
  const [motif, setMotif] = useState('')
  const departements = diagnostic.fiche.departements
  const modifiable = ['demande', 'a_valider'].includes(diagnostic.statut)

  const lancer = (action: () => Promise<{ ok: true; defauts?: string[] } | { ok: false; error: string }>) => {
    setMessage(null)
    startTransition(async () => {
      try {
        const r = await action()
        if (r.ok) {
          if (r.defauts) setDefauts(r.defauts)
          router.refresh()
        } else setMessage(r.error)
      } catch {
        setMessage('Action impossible pour le moment. Réessayez.')
      }
    })
  }

  const majTache = (i: number, valeurs: Partial<Tache>) =>
    setCatalogue((c) => (c ? { ...c, taches: c.taches.map((t, k) => (k === i ? { ...t, ...valeurs } : t)) } : c))

  const basculerDepartement = (i: number, id: string) => {
    if (!catalogue) return
    const actuel = catalogue.taches[i].d
    if (id === '*') return majTache(i, { d: ['*'] })
    const sansEtoile = actuel.filter((d) => d !== '*')
    const suivant = sansEtoile.includes(id) ? sansEtoile.filter((d) => d !== id) : [...sansEtoile, id]
    majTache(i, { d: suivant.length > 0 ? suivant : ['*'] })
  }

  return (
    <div className="space-y-6">
      {modifiable && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-5">
          <Button disabled={pending || !modeleDisponible} onClick={() => lancer(() => genererDiagnostic(diagnostic.id))} className="rounded-xl bg-[#e97e42] text-white hover:bg-[#d56f37]">
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
            {catalogue ? 'Régénérer avec le modèle' : 'Générer avec le modèle'}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => lancer(() => utiliserPackGenerique(diagnostic.id))} className="rounded-xl">
            Partir du pack générique
          </Button>
          {!modeleDisponible && <p className="text-sm text-gray-500">Aucun modèle configuré : seul le pack générique est disponible.</p>}
        </section>
      )}

      {message && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      {catalogue && (
        <>
          <section className={`rounded-2xl border p-5 ${defauts.length > 0 ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
            {defauts.length === 0 ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle className="h-4 w-4" />Tous les contrôles passent.</p>
            ) : (
              <>
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" />{defauts.length} point{defauts.length > 1 ? 's' : ''} à corriger</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{defauts.map((d) => <li key={d}>{d}</li>)}</ul>
              </>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border bg-white p-5">
            <label className="block text-sm font-semibold text-gray-700" htmlFor="diag-accroche">Phrase d&apos;accueil</label>
            <Input id="diag-accroche" maxLength={220} disabled={!modifiable} value={catalogue.accroche} onChange={(e) => setCatalogue({ ...catalogue, accroche: e.target.value })} />
          </section>

          <section className="space-y-3 rounded-2xl border bg-white p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Tâches ({catalogue.taches.length})</h2>
            {catalogue.taches.map((t, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-[#f0ebe3] p-3">
                <div className="flex items-center gap-2">
                  <Input aria-label={`Libellé de la tâche ${i + 1}`} maxLength={120} disabled={!modifiable} value={t.label} onChange={(e) => majTache(i, { label: e.target.value })} />
                  <span className={`w-12 flex-shrink-0 text-right text-xs ${t.label.length > 70 ? 'font-bold text-red-600' : 'text-gray-400'}`}>{t.label.length}/70</span>
                  {modifiable && (
                    <Button variant="ghost" size="icon" aria-label={`Retirer la tâche ${i + 1}`} onClick={() => setCatalogue({ ...catalogue, taches: catalogue.taches.filter((_, k) => k !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[{ id: '*', label: 'Tous' }, ...departements].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!modifiable}
                      aria-pressed={t.d.includes(d.id)}
                      onClick={() => basculerDepartement(i, d.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium ${t.d.includes(d.id) ? 'border-gray-900 bg-gray-900 text-white' : 'border-[#ece4d8] bg-white text-gray-600'}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <Input
                  aria-label={`Mots-clés de la tâche ${i + 1}`}
                  placeholder="Mots-clés séparés par des virgules (au moins 3)"
                  disabled={!modifiable}
                  value={t.kw.join(', ')}
                  onChange={(e) => majTache(i, { kw: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })}
                />
              </div>
            ))}
            {modifiable && (
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" className="rounded-xl" onClick={() => setCatalogue({ ...catalogue, taches: [...catalogue.taches, nouvelleTache(catalogue.taches.length + 1)] })}>
                  <Plus className="mr-1 h-4 w-4" />Ajouter une tâche
                </Button>
                <Button disabled={pending} onClick={() => lancer(() => enregistrerCatalogue(diagnostic.id, catalogue))} className="rounded-xl bg-gray-900 text-white">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enregistrer et contrôler'}
                </Button>
              </div>
            )}
          </section>
        </>
      )}

      {modifiable && (
        <section className="space-y-3 rounded-2xl border bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Refuser la demande</h2>
          <Input aria-label="Motif du refus" maxLength={300} placeholder="Motif, montré au gérant" value={motif} onChange={(e) => setMotif(e.target.value)} />
          <Button variant="outline" disabled={pending || !motif.trim()} onClick={() => lancer(() => refuserDiagnostic(diagnostic.id, motif))} className="rounded-xl border-red-200 text-red-700">
            Refuser
          </Button>
        </section>
      )}
    </div>
  )
}
```

`enregistrerCatalogue` renvoie « Catalogue invalide. » si une tâche ajoutée a un libellé vide :
c'est le comportement attendu, l'admin doit la remplir ou la retirer.

- [ ] **Step 3 : pages**

`src/app/(admin)/admin/entreprise/diagnostics/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { DiagnosticsList } from '@/components/admin/DiagnosticsList'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireDiagnostics } from '@/lib/diagnostic-ia/lecture'
import { createAdminClient } from '@/lib/supabase/admin'

/** Admin — demandes de diagnostic IA. */
export default async function AdminDiagnosticsPage() {
  await requireAdmin()
  const diagnostics = await lireDiagnostics(createAdminClient())
  return (
    <div className="space-y-6">
      <Link href="/admin/entreprise" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Entreprises
      </Link>
      <h1 className="font-heading text-2xl font-extrabold text-gray-900">Diagnostics IA</h1>
      <DiagnosticsList diagnostics={diagnostics} />
    </div>
  )
}
```

`src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx` :

```tsx
export const dynamic = 'force-dynamic'
// La génération peut prendre jusqu'à 100 s (délai du modèle).
export const maxDuration = 120

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { DiagnosticRelecture } from '@/components/admin/DiagnosticRelecture'
import { requireAdmin } from '@/lib/auth/require-admin'
import { generationConfiguree } from '@/lib/diagnostic-ia/generation'
import { LIBELLES_STATUT, lireDiagnostic } from '@/lib/diagnostic-ia/lecture'
import { FAMILLES, LICENCES_IA, SUITES } from '@/lib/diagnostic-ia/referentiels'
import { estUuid } from '@/lib/entreprise/dossier-regles'
import { SECTEURS } from '@/lib/secteurs'
import { createAdminClient } from '@/lib/supabase/admin'

const libelle = (liste: readonly { id: string; label: string }[], id: string) => liste.find((e) => e.id === id)?.label ?? id

/** Admin — une demande de diagnostic IA : fiche, génération, relecture. */
export default async function AdminDiagnosticPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!estUuid(id)) notFound()
  const d = await lireDiagnostic(createAdminClient(), id)
  if (!d) notFound()
  const f = d.fiche

  return (
    <div className="space-y-6">
      <Link href="/admin/entreprise/diagnostics" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
        <ArrowLeft className="h-4 w-4" />Diagnostics IA
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">{f.nom}</h1>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{LIBELLES_STATUT[d.statut]}</span>
      </div>

      <section className="grid gap-4 rounded-2xl border bg-white p-5 text-sm sm:grid-cols-2">
        <p><span className="text-gray-500">Secteur : </span>{SECTEURS.find((s) => s.slug === f.secteur)?.label ?? f.secteur} · {f.activite}</p>
        <p><span className="text-gray-500">Contact : </span>{f.contact.nom} · {f.contact.email} · {f.contact.telephone}</p>
        <p><span className="text-gray-500">Outils : </span>{libelle(SUITES, f.suite)} · {libelle(LICENCES_IA, f.licence_ia)}{f.logiciels ? ` · ${f.logiciels}` : ''}</p>
        <p><span className="text-gray-500">Origine du catalogue : </span>{d.origine_config === 'modele' ? `modèle ${d.modele ?? ''}` : d.origine_config === 'pack' ? 'pack générique' : 'pas encore généré'}</p>
        <ul className="sm:col-span-2">
          {f.departements.map((x) => (
            <li key={x.id}>{x.label} — {libelle(FAMILLES, x.famille)}, {x.effectif} personne{x.effectif > 1 ? 's' : ''}</li>
          ))}
        </ul>
        {d.motif_refus && <p className="text-red-700 sm:col-span-2">Refusée : {d.motif_refus}</p>}
      </section>

      <DiagnosticRelecture diagnostic={d} modeleDisponible={generationConfiguree()} />
    </div>
  )
}
```

- [ ] **Step 4 : lien depuis la liste des entreprises**

Dans `src/components/admin/EntreprisesList.tsx`, à côté du lien `<Link href="/admin/entreprise/slides">`,
ajouter un lien de même style :

```tsx
<Link href="/admin/entreprise/diagnostics">Diagnostics IA</Link>
```

(reprendre exactement le composant et les classes qui entourent le lien « slides » voisin).

- [ ] **Step 5 : vérifier**

Run: `npx tsc --noEmit` → aucune erreur.
Run: `npx eslint src/components/admin/DiagnosticsList.tsx src/components/admin/DiagnosticRelecture.tsx src/components/diagnostic-ia "src/app/(admin)/admin/entreprise/diagnostics" src/app/entreprise/diagnostic src/lib/diagnostic-ia` → aucune erreur.
Run: `npx vitest run` → tous les tests passent.

- [ ] **Step 6 : commit**

```bash
git add src/components/admin src/app
git commit -m "feat(builder): add the admin screens to generate and review a diagnostic

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
```

---

### Task 12 : Relecture, PR

- [ ] **Step 1 : relecture indépendante**

Faire relire le diff de la branche (`git diff FETCH_HEAD...HEAD`, après `git fetch <url> main`) par
un agent de relecture, avec la spécification pour référence. Corriger les défauts confirmés,
un commit par correction.

- [ ] **Step 2 : dernière vérification**

Run: `npx tsc --noEmit && npx vitest run` → propre.
Run: `grep -rni "ebilling" src/components/diagnostic-ia src/components/admin/Diagnostic*.tsx` → aucune ligne.

- [ ] **Step 3 : pousser et ouvrir la PR (après accord de l'utilisateur)**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feature/diagnostic-ia-entreprise
gh pr create --repo FranckSowax/studiaacademy --base main --head feature/diagnostic-ia-entreprise --title "Diagnostic IA entreprise — lot 1 : demande, génération, relecture"
```

Corps de la PR en français (Contexte / Changements / Tests effectués / Risques), terminé par
`🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Y rappeler : migration
`20261218120000_company_diagnostics.sql` à appliquer **avant** la fusion ; variables
`DIAGNOSTIC_GENERATION_MODEL` et `DIAGNOSTIC_GENERATION_DAILY_CAP` facultatives ; ne pas
fusionner sans accord.

---

## Relecture du plan face à la spécification

| Spécification | Tâche |
|---|---|
| § 2 ancien diagnostic supprimé | 1 |
| § 3.1 et 3.2 parcours et formulaire du gérant, « en préparation » | 4, 8, 9 |
| § 3.3 admin : générer, relire, refuser, pack générique | 6, 10, 11 |
| § 4 états `demande`, `generation`, `a_valider`, `refuse` | 2, 10 |
| § 5.1 à 5.3 génération, validation, contrôles | 5, 7 |
| § 5.4 pack générique | 6 |
| § 5.5 garde-fous | 8 (une demande en cours, 3 par jour), 10 (plafond, verrou) |
| § 6.2 barèmes | 3 |
| § 8 données | 2 |
| § 3.3 publier, clore ; § 3.4 questionnaire ; § 6.1 collecte | lot 2 |
| § 6.3 synthèse direction ; § 7 propositions ; exports | lot 3 |

Écart assumé : à la fin du lot 1, une demande relue reste à l'état `a_valider` et le gérant
voit toujours « en préparation ». Le bouton « Publier » et la notification du gérant arrivent
avec le questionnaire, au lot 2.
