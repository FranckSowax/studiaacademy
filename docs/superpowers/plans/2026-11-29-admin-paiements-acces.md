# Admin — paiements, inscriptions et accès : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Donner à l'admin une page de suivi des paiements Mobile Money (revérifier, régulariser, classer, rembourser) et les moyens d'ouvrir ou de retirer un accès à une formation en ligne.

**Architecture:** Règles pures testées seules (`paiements-regles.ts`, `acces-regles.ts`), une couche de lecture serveur qui ramène les deux registres de paiement à une forme commune, des actions serveur réservées aux admins. Deux fonctions SQL font changer paiement et dossier dans la même transaction. L'interface réutilise les écrans existants (Inscriptions, fiche utilisateur) et ajoute une page.

**Tech Stack:** Next.js 16 (App Router, Server Actions), Supabase (Postgres, service_role côté serveur), TypeScript strict, Vitest, Tailwind, lucide-react.

**Spécification :** `docs/superpowers/specs/2026-11-29-admin-paiements-acces-design.md`

---

## À savoir avant de commencer

- **Dépôt** : pas de remote `origin`. Pousser par URL : `git push https://github.com/FranckSowax/studiaacademy.git <branche>`. Branche de travail : `feature/admin-paiements-acces`.
- **Production** : une fusion dans `main` déclenche le déploiement. Ne pas fusionner sans accord. Les migrations sont appliquées à la main par le propriétaire sur la base de production, **avant** la fusion.
- **Base locale** : `.env.local` pointe vers un Supabase local, souvent éteint. Les pages qui lisent la base ne se vérifient alors pas à l'écran ; les règles pures et le typage, oui.
- **Commandes** : `npx vitest run <chemin>`, `npx tsc --noEmit -p .` (ignorer les erreurs sous `.next/`), `npx eslint <chemins>`.
- **Vocabulaire** : dans l'interface, ne jamais nommer le prestataire de paiement ; écrire « Mobile Money » ou « le portail ».
- **Deux registres de paiement**, même forme : `paiements_mobile_money` (colonnes `cible_type` ∈ `formation_enrollment` | `presentiel_reservation`, `cible_id`) et `fia_paiements` (colonne `inscription_id`). Colonnes communes : `id, reference, bill_id, post_url, montant, montant_paye, methode, statut, a_regulariser, notes, reference_psp, reponse_psp, date_confirmation, created_at, updated_at`. `statut` ∈ `en_attente | paye | echec | rembourse`.
- **Vérification d'un paiement** : `verifierLigne(admin, depot, ligne)` dans `src/lib/ebilling/flux.ts`, avec les dépôts `depotInscriptions` (`paiement-cible.ts`) et `depotFia` (`fia-paiement.ts`). Elle lève une erreur si le portail ne répond pas.
- **Garde-fou SQL** : le déclencheur `guard_formation_enrollment` interdit à un élève de changer son statut ; il laisse passer le `service_role` et les admins.
- **Messages de commit** : Conventional Commits en anglais, terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Fichiers

| Fichier | Action | Rôle |
|---|---|---|
| `supabase/migrations/20261214120000_admin_paiements_acces.sql` | créer | statut `revoked`, colonnes `traite_par`/`traite_le`, fonctions `admin_regulariser_paiement` et `admin_rembourser_paiement` |
| `src/lib/admin/paiements-regles.ts` (+ `.test.ts`) | créer | règles pures de la page Paiements |
| `src/lib/formations/acces-regles.ts` (+ `.test.ts`) | créer | règles pures d'ouverture et de retrait d'accès |
| `src/types/formation.ts` | modifier | `EnrollmentStatus` gagne `revoked` |
| `src/lib/formations/enrollment-payment.ts` | modifier | commentaire de `submissionBlocker` |
| `src/components/formations/EnrollCTA.tsx` | modifier | message « accès retiré » |
| `src/lib/admin/paiements.ts` | créer | lecture des deux registres |
| `src/lib/admin/paiements-actions.ts` | créer | actions serveur sur un paiement |
| `src/lib/formations/admin-actions.ts` | modifier | `grantEnrollment`, `revokeEnrollment`, `chercherComptes` |
| `src/components/admin/PaiementsManager.tsx` | créer | tableau, filtres, détail, actions |
| `src/app/(admin)/admin/paiements/page.tsx` | créer | page |
| `src/components/layout/admin-sidebar.tsx` | modifier | entrée « Paiements » |
| `src/components/admin/InscrireQuelquUn.tsx` | créer | formulaire d'inscription manuelle |
| `src/components/formations/AdminEnrollmentsManager.tsx` | modifier | bouton « Inscrire quelqu'un », action « Retirer l'accès », statut « Accès retiré » |
| `src/app/(admin)/admin/formations/inscriptions/page.tsx` | modifier | passe la liste des formations |
| `src/app/(admin)/admin/users/[id]/page.tsx` | modifier | bloc « Accès » |

---

### Task 1 : Migration SQL

**Files:**
- Create: `supabase/migrations/20261214120000_admin_paiements_acces.sql`

- [ ] **Step 1 : Lire la contrainte actuelle sur le statut des inscriptions**

`formation_enrollments` a été créée hors migrations. Demander au propriétaire d'exécuter sur la base de production (ou l'exécuter sur la base locale si elle tourne) :

```sql
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.formation_enrollments'::regclass and contype = 'c';
select data_type, udt_name from information_schema.columns
where table_schema = 'public' and table_name = 'formation_enrollments' and column_name = 'status';
```

Trois cas, tous couverts par la migration du Step 2 : contrainte `check` (remplacée), type `enum` (valeur ajoutée), simple `text` (contrainte créée). Noter le résultat dans le message de commit.

- [ ] **Step 2 : Écrire la migration**

```sql
-- ============================================================
-- Studia Academy — gestion admin des paiements et des accès
--
-- 1. formation_enrollments.status accepte « revoked » (accès retiré par un
--    admin, distinct de « rejected » : demande refusée avant tout accès).
-- 2. Registres de paiement : auteur et date de la dernière action admin.
-- 3. admin_regulariser_paiement / admin_rembourser_paiement : le paiement et
--    le dossier qu'il règle changent dans la même transaction.
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261213120000_paiements_portail.sql.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Statut « revoked »
-- ------------------------------------------------------------
do $$
declare
  v_type text;
  v_udt text;
  v_con record;
begin
  select data_type, udt_name into v_type, v_udt
  from information_schema.columns
  where table_schema = 'public' and table_name = 'formation_enrollments' and column_name = 'status';

  if v_type = 'USER-DEFINED' then
    execute format('alter type public.%I add value if not exists %L', v_udt, 'revoked');
  else
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.formation_enrollments'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%status%'
    loop
      execute format('alter table public.formation_enrollments drop constraint %I', v_con.conname);
    end loop;
    alter table public.formation_enrollments
      add constraint formation_enrollments_status_check
      check (status in ('pending', 'active', 'rejected', 'completed', 'revoked'));
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. Trace des actions admin sur un paiement
-- ------------------------------------------------------------
alter table public.paiements_mobile_money
  add column if not exists traite_par uuid,
  add column if not exists traite_le timestamptz;

alter table public.fia_paiements
  add column if not exists traite_par uuid,
  add column if not exists traite_le timestamptz;

-- ------------------------------------------------------------
-- 3. Régulariser un paiement « à régulariser »
-- ------------------------------------------------------------
-- p_origine : 'inscription' (paiements_mobile_money) ou 'fia' (fia_paiements)
-- p_ouvrir  : true = ouvrir l'accès du dossier ; false = classer sans suite
-- Retour : 'ok' ou 'deja' (ligne déjà traitée : aucun effet).
-- Lève une exception (tout est annulé) si le dossier est introuvable ou si la
-- réservation a été annulée entre-temps (sa place a été libérée).
create or replace function public.admin_regulariser_paiement(
  p_origine text,
  p_paiement_id uuid,
  p_admin uuid,
  p_motif text,
  p_ouvrir boolean
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_cible uuid;
  v_statut text;
begin
  if p_origine = 'fia' then
    update public.fia_paiements
    set a_regulariser = false,
        notes = concat_ws(E'\n', notes, p_motif),
        traite_par = p_admin, traite_le = now(), updated_at = now()
    where id = p_paiement_id and statut = 'paye' and a_regulariser
    returning inscription_id into v_cible;
    if v_cible is null then return 'deja'; end if;
    if p_ouvrir then
      select statut into v_statut from public.fia_inscriptions where id = v_cible;
      if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
      update public.fia_inscriptions set statut = 'payee' where id = v_cible;
    end if;
    return 'ok';
  end if;

  update public.paiements_mobile_money
  set a_regulariser = false,
      notes = concat_ws(E'\n', notes, p_motif),
      traite_par = p_admin, traite_le = now(), updated_at = now()
  where id = p_paiement_id and statut = 'paye' and a_regulariser
  returning cible_type, cible_id into v_type, v_cible;
  if v_cible is null then return 'deja'; end if;
  if not p_ouvrir then return 'ok'; end if;

  if v_type = 'formation_enrollment' then
    select status into v_statut from public.formation_enrollments where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    update public.formation_enrollments
    set status = 'active', granted_at = now(), granted_by = p_admin, admin_note = null
    where id = v_cible and status in ('pending', 'rejected', 'revoked');
  else
    select status into v_statut from public.presentiel_reservations where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    if v_statut = 'cancelled' then raise exception 'RESERVATION_ANNULEE'; end if;
    update public.presentiel_reservations
    set status = 'confirmed', decided_at = now(), decided_by = p_admin
    where id = v_cible and status = 'reserved';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.admin_regulariser_paiement(text, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_regulariser_paiement(text, uuid, uuid, text, boolean) to service_role;

-- ------------------------------------------------------------
-- 4. Marquer un paiement remboursé et retirer l'accès lié
-- ------------------------------------------------------------
-- Retour : 'ok' ou 'deja'. Le remboursement lui-même se fait hors de Studia.
create or replace function public.admin_rembourser_paiement(
  p_origine text,
  p_paiement_id uuid,
  p_admin uuid,
  p_motif text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_cible uuid;
  v_session uuid;
begin
  if p_origine = 'fia' then
    update public.fia_paiements
    set statut = 'rembourse', a_regulariser = false,
        notes = concat_ws(E'\n', notes, 'Remboursé : ' || p_motif),
        traite_par = p_admin, traite_le = now(), updated_at = now()
    where id = p_paiement_id and statut = 'paye'
    returning inscription_id into v_cible;
    if v_cible is null then return 'deja'; end if;
    update public.fia_inscriptions set statut = 'annulee' where id = v_cible;
    return 'ok';
  end if;

  update public.paiements_mobile_money
  set statut = 'rembourse', a_regulariser = false,
      notes = concat_ws(E'\n', notes, 'Remboursé : ' || p_motif),
      traite_par = p_admin, traite_le = now(), updated_at = now()
  where id = p_paiement_id and statut = 'paye'
  returning cible_type, cible_id into v_type, v_cible;
  if v_cible is null then return 'deja'; end if;

  if v_type = 'formation_enrollment' then
    update public.formation_enrollments
    set status = case when status = 'pending' then 'rejected' else 'revoked' end,
        admin_note = 'Paiement remboursé : ' || p_motif
    where id = v_cible and status in ('pending', 'active', 'completed');
  else
    update public.presentiel_reservations
    set status = 'cancelled', admin_note = 'Paiement remboursé : ' || p_motif,
        decided_at = now(), decided_by = p_admin
    where id = v_cible and status in ('reserved', 'confirmed')
    returning session_id into v_session;
    if v_session is not null then
      perform public.release_presentiel_seat(v_session);
    end if;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.admin_rembourser_paiement(text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_rembourser_paiement(text, uuid, uuid, text) to service_role;
```

- [ ] **Step 3 : Vérifier la syntaxe si la base locale tourne**

Run: `npx supabase status` — si la base locale tourne : `npx supabase migration up`.
Expected: `Applying migration 20261214120000_admin_paiements_acces.sql...` sans erreur. Si la base est éteinte, passer : le propriétaire applique la migration lui-même, et la relecture se fait à la main (attention au `case` dans `set status =` : si `status` est un `enum`, écrire `'rejected'::<type>` et `'revoked'::<type>` avec le nom lu au Step 1).

- [ ] **Step 4 : Commit**

```bash
git add supabase/migrations/20261214120000_admin_paiements_acces.sql
git commit -m "feat(admin): add revoked status and admin payment functions"
```

---

### Task 2 : Règles pures de la page Paiements

**Files:**
- Create: `src/lib/admin/paiements-regles.ts`
- Test: `src/lib/admin/paiements-regles.test.ts`

- [ ] **Step 1 : Écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import {
  actionsPermises,
  calculerTotaux,
  filtrerPaiements,
  statutAffiche,
  trierPaiements,
  type LignePaiementAdmin,
} from './paiements-regles'

const ligne = (over: Partial<LignePaiementAdmin> = {}): LignePaiementAdmin => ({
  origine: 'inscription',
  id: 'p1',
  type: 'formation',
  personne: 'Jean Client',
  telephone: '+24177123456',
  objet: 'Formation Excel',
  montant: 25_000,
  montantPaye: null,
  methode: null,
  statut: 'en_attente',
  reference: 'STUD_1764410000000_A1B2C3D4E5F6',
  transaction: null,
  creeLe: '2026-11-29T10:00:00.000Z',
  confirmeLe: null,
  notes: null,
  reponse: null,
  ...over,
})

describe('statut affiché', () => {
  it('distingue payé et à régulariser', () => {
    expect(statutAffiche('paye', false)).toBe('paye')
    expect(statutAffiche('paye', true)).toBe('a_regulariser')
  })
  it('reprend les autres statuts tels quels', () => {
    expect(statutAffiche('en_attente', false)).toBe('en_attente')
    expect(statutAffiche('echec', true)).toBe('echec')
    expect(statutAffiche('rembourse', false)).toBe('rembourse')
  })
})

describe('actions permises', () => {
  it('en attente ou en échec : revérifier seulement', () => {
    expect(actionsPermises('en_attente')).toEqual(['reverifier'])
    expect(actionsPermises('echec')).toEqual(['reverifier'])
  })
  it('à régulariser : régulariser, classer, rembourser', () => {
    expect(actionsPermises('a_regulariser')).toEqual(['regulariser', 'classer', 'rembourser'])
  })
  it('payé : rembourser ; remboursé : plus rien', () => {
    expect(actionsPermises('paye')).toEqual(['rembourser'])
    expect(actionsPermises('rembourse')).toEqual([])
  })
})

describe('totaux', () => {
  it('encaissé = montants payés des lignes payées ou à régulariser', () => {
    const totaux = calculerTotaux([
      ligne({ statut: 'paye', montantPaye: 25_000 }),
      ligne({ statut: 'a_regulariser', montantPaye: 100 }),
      ligne({ statut: 'rembourse', montantPaye: 5_000 }),
      ligne({ statut: 'en_attente' }),
      ligne({ statut: 'echec' }),
      ligne({ statut: 'echec' }),
    ])
    expect(totaux).toEqual({ encaisse: 25_100, enAttente: 1, aRegulariser: 1, echecs: 2 })
  })
  it('un paiement confirmé sans montant payé compte pour son montant facturé', () => {
    expect(calculerTotaux([ligne({ statut: 'paye', montantPaye: null })]).encaisse).toBe(25_000)
  })
})

describe('filtres', () => {
  const lignes = [
    ligne({ id: 'a', statut: 'paye', type: 'formation' }),
    ligne({ id: 'b', statut: 'echec', type: 'evenement', personne: 'Awa Ndong', telephone: '+24166000000' }),
    ligne({ id: 'c', statut: 'a_regulariser', type: 'fia', reference: 'STUD_1764410000001_FFFFFFFFFFFF' }),
  ]
  const ids = (r: LignePaiementAdmin[]) => r.map((l) => l.id)

  it('par statut et par type', () => {
    expect(ids(filtrerPaiements(lignes, { statut: 'echec', type: 'tous', recherche: '' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'fia', recherche: '' }))).toEqual(['c'])
  })
  it('recherche sur le nom, le téléphone ou la référence, sans tenir compte de la casse ni des espaces', () => {
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: 'awa' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: '66 00 00' }))).toEqual(['b'])
    expect(ids(filtrerPaiements(lignes, { statut: 'tous', type: 'tous', recherche: 'ffff' }))).toEqual(['c'])
  })
})

describe('tri', () => {
  it('à régulariser d’abord, puis du plus récent au plus ancien', () => {
    const triees = trierPaiements([
      ligne({ id: 'vieux', creeLe: '2026-11-01T00:00:00.000Z' }),
      ligne({ id: 'recent', creeLe: '2026-11-29T00:00:00.000Z' }),
      ligne({ id: 'alerte', statut: 'a_regulariser', creeLe: '2026-10-01T00:00:00.000Z' }),
    ])
    expect(triees.map((l) => l.id)).toEqual(['alerte', 'recent', 'vieux'])
  })
})
```

- [ ] **Step 2 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/admin/paiements-regles.test.ts`
Expected: FAIL — `Failed to resolve import "./paiements-regles"`.

- [ ] **Step 3 : Écrire le module**

```ts
// ============================================
// Page admin Paiements — règles pures (sans E/S)
// ============================================
// Forme commune d'une ligne de paiement (les deux registres y sont ramenés),
// statut montré à l'admin, actions permises selon l'état, totaux et filtres.

import type { MobileMoneyMethod, PaymentStatus } from '@/lib/ebilling/rules'

/** Registre d'où vient la ligne : paiements d'inscription ou Formations IA. */
export type OriginePaiement = 'inscription' | 'fia'
export type TypePaiement = 'formation' | 'evenement' | 'fia'
export type StatutAffiche = 'en_attente' | 'paye' | 'a_regulariser' | 'echec' | 'rembourse'
export type ActionPaiement = 'reverifier' | 'regulariser' | 'classer' | 'rembourser'

export const TYPE_LABELS: Record<TypePaiement, string> = {
  formation: 'Formation en ligne',
  evenement: 'Événement',
  fia: 'Formation IA',
}

export const STATUT_LABELS: Record<StatutAffiche, string> = {
  en_attente: 'En attente',
  paye: 'Payé',
  a_regulariser: 'À régulariser',
  echec: 'Échec',
  rembourse: 'Remboursé',
}

export const METHODE_LABELS: Record<MobileMoneyMethod, string> = {
  airtel_money: 'Airtel Money',
  moov_money: 'Moov Money',
}

export interface LignePaiementAdmin {
  origine: OriginePaiement
  id: string
  type: TypePaiement
  personne: string
  telephone: string | null
  /** Titre de la formation ou de l'événement réglé. */
  objet: string
  /** Montant facturé, en FCFA. */
  montant: number
  /** Montant confirmé par le portail ; null tant que le paiement n'est pas confirmé. */
  montantPaye: number | null
  methode: MobileMoneyMethod | null
  statut: StatutAffiche
  reference: string
  /** Numéro de transaction de l'opérateur. */
  transaction: string | null
  creeLe: string
  confirmeLe: string | null
  notes: string | null
  /** Réponse brute du portail au moment de la confirmation. */
  reponse: Record<string, unknown> | null
}

/**
 * Statut montré à l'admin : un paiement reçu dont l'accès n'a pas été ouvert
 * est « à régulariser ».
 *
 * @example
 * statutAffiche('paye', true) // 'a_regulariser'
 */
export function statutAffiche(statut: PaymentStatus, aRegulariser: boolean): StatutAffiche {
  return statut === 'paye' && aRegulariser ? 'a_regulariser' : statut
}

/**
 * Actions proposées pour une ligne, dans l'ordre d'affichage.
 * WHY: un paiement remboursé est définitif ; on ne revérifie que ce qui peut
 * encore changer côté portail.
 */
export function actionsPermises(statut: StatutAffiche): ActionPaiement[] {
  if (statut === 'en_attente' || statut === 'echec') return ['reverifier']
  if (statut === 'a_regulariser') return ['regulariser', 'classer', 'rembourser']
  if (statut === 'paye') return ['rembourser']
  return []
}

export interface TotauxPaiements {
  /** Somme encaissée (paiements payés ou à régulariser), en FCFA. */
  encaisse: number
  enAttente: number
  aRegulariser: number
  echecs: number
}

export function calculerTotaux(lignes: LignePaiementAdmin[]): TotauxPaiements {
  const totaux: TotauxPaiements = { encaisse: 0, enAttente: 0, aRegulariser: 0, echecs: 0 }
  for (const l of lignes) {
    if (l.statut === 'paye' || l.statut === 'a_regulariser') totaux.encaisse += l.montantPaye ?? l.montant
    if (l.statut === 'en_attente') totaux.enAttente += 1
    if (l.statut === 'a_regulariser') totaux.aRegulariser += 1
    if (l.statut === 'echec') totaux.echecs += 1
  }
  return totaux
}

export interface FiltrePaiements {
  statut: StatutAffiche | 'tous'
  type: TypePaiement | 'tous'
  recherche: string
}

const compact = (texte: string) => texte.toLowerCase().replace(/\s+/g, '')

export function filtrerPaiements(lignes: LignePaiementAdmin[], filtre: FiltrePaiements): LignePaiementAdmin[] {
  const q = compact(filtre.recherche)
  return lignes.filter((l) => {
    if (filtre.statut !== 'tous' && l.statut !== filtre.statut) return false
    if (filtre.type !== 'tous' && l.type !== filtre.type) return false
    if (!q) return true
    return [l.personne, l.telephone ?? '', l.reference].some((champ) => compact(champ).includes(q))
  })
}

/** À régulariser d'abord, puis du plus récent au plus ancien. */
export function trierPaiements(lignes: LignePaiementAdmin[]): LignePaiementAdmin[] {
  const rang = (l: LignePaiementAdmin) => (l.statut === 'a_regulariser' ? 0 : 1)
  return [...lignes].sort((a, b) => rang(a) - rang(b) || b.creeLe.localeCompare(a.creeLe))
}
```

- [ ] **Step 4 : Relancer le test**

Run: `npx vitest run src/lib/admin/paiements-regles.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5 : Commit**

```bash
git add src/lib/admin/paiements-regles.ts src/lib/admin/paiements-regles.test.ts
git commit -m "feat(admin): add pure rules for the payments page"
```

---

### Task 3 : Règles d'accès et statut `revoked` côté élève

**Files:**
- Create: `src/lib/formations/acces-regles.ts`
- Test: `src/lib/formations/acces-regles.test.ts`
- Modify: `src/types/formation.ts:6`
- Modify: `src/lib/formations/enrollment-payment.ts` (commentaire de `submissionBlocker`)
- Modify: `src/components/formations/EnrollCTA.tsx:211-242`

- [ ] **Step 1 : Écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import { STATUTS_AVEC_PLACE, prendUnePlace } from './places'
import { submissionBlocker } from './enrollment-payment'
import { aAcces, motifInscription, peutInscrire, peutRetirer, validerInscriptionManuelle } from './acces-regles'

describe('accès', () => {
  it('ouvert seulement pour active et completed', () => {
    expect(aAcces('active')).toBe(true)
    expect(aAcces('completed')).toBe(true)
    for (const s of ['pending', 'rejected', 'revoked', null, undefined]) expect(aAcces(s)).toBe(false)
  })
})

describe('accès retiré', () => {
  it('ne garde pas de place et permet une nouvelle demande', () => {
    expect((STATUTS_AVEC_PLACE as readonly string[]).includes('revoked')).toBe(false)
    expect(prendUnePlace('revoked')).toBe(false)
    expect(submissionBlocker('revoked')).toBeNull()
  })
})

describe('inscription manuelle', () => {
  it('possible sans inscription, après un refus, un retrait ou une demande en attente', () => {
    for (const s of [null, undefined, 'pending', 'rejected', 'revoked']) expect(peutInscrire(s)).toBe(true)
  })
  it('refusée si l’accès est déjà ouvert', () => {
    expect(peutInscrire('active')).toBe(false)
    expect(peutInscrire('completed')).toBe(false)
  })
  it('motif offert : aucun montant ni mode', () => {
    expect(validerInscriptionManuelle({ motif: 'offert' })).toEqual({
      ok: true,
      paiement: { payment_method: null, payment_amount_fcfa: 0 },
    })
  })
  it('motif payé hors ligne : montant entier positif et mode exigés', () => {
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 25_000, mode: 'cash' })).toEqual({
      ok: true,
      paiement: { payment_method: 'cash', payment_amount_fcfa: 25_000 },
    })
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 0, mode: 'cash' }).ok).toBe(false)
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 12.5, mode: 'cash' }).ok).toBe(false)
    expect(validerInscriptionManuelle({ motif: 'hors_ligne', montant: 25_000 }).ok).toBe(false)
  })
  it('libellé du motif', () => {
    expect(motifInscription('offert')).toBe('Accès offert')
    expect(motifInscription('hors_ligne')).toBe('Payé hors ligne')
  })
})

describe('retrait', () => {
  it('seulement sur un accès ouvert', () => {
    expect(peutRetirer('active')).toBe(true)
    expect(peutRetirer('completed')).toBe(true)
    for (const s of ['pending', 'rejected', 'revoked', null]) expect(peutRetirer(s)).toBe(false)
  })
})
```

- [ ] **Step 2 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/formations/acces-regles.test.ts`
Expected: FAIL — `Failed to resolve import "./acces-regles"`.

- [ ] **Step 3 : Ajouter le statut au type**

Dans `src/types/formation.ts`, ligne 6 :

```ts
export type EnrollmentStatus = 'pending' | 'active' | 'rejected' | 'completed' | 'revoked'
```

- [ ] **Step 4 : Écrire le module**

```ts
// ============================================
// Accès à une formation en ligne — règles pures (sans E/S)
// ============================================
// Qui a accès, qui peut être inscrit à la main par un admin, quel accès peut
// être retiré. `revoked` : accès retiré par un admin (remboursement, erreur) ;
// la progression est conservée, la place est libérée.

export type MotifInscription = 'offert' | 'hors_ligne'
export type ModeHorsLigne = 'cash' | 'airtel_money'

const MOTIFS: Record<MotifInscription, string> = {
  offert: 'Accès offert',
  hors_ligne: 'Payé hors ligne',
}

export function motifInscription(motif: MotifInscription): string {
  return MOTIFS[motif]
}

/**
 * L'élève peut-il suivre la formation ?
 *
 * @example
 * aAcces('revoked') // false
 */
export function aAcces(status: string | null | undefined): boolean {
  return status === 'active' || status === 'completed'
}

/** Un admin peut ouvrir l'accès tant qu'il n'est pas déjà ouvert. */
export function peutInscrire(status: string | null | undefined): boolean {
  return !aAcces(status)
}

/** Un admin ne retire qu'un accès ouvert. */
export function peutRetirer(status: string | null | undefined): boolean {
  return aAcces(status)
}

export interface SaisieInscriptionManuelle {
  motif: MotifInscription
  montant?: number
  mode?: ModeHorsLigne
}

/**
 * Contrôle la saisie d'une inscription manuelle et retourne les colonnes de
 * paiement à enregistrer.
 * WHY: un accès offert est enregistré à 0 FCFA sans mode, pour qu'il ne gonfle
 * pas le chiffre d'affaires du tableau de bord.
 *
 * @example
 * validerInscriptionManuelle({ motif: 'offert' }) // { ok: true, paiement: { payment_method: null, payment_amount_fcfa: 0 } }
 */
export function validerInscriptionManuelle(
  saisie: SaisieInscriptionManuelle,
):
  | { ok: true; paiement: { payment_method: ModeHorsLigne | null; payment_amount_fcfa: number } }
  | { ok: false; error: string } {
  if (saisie.motif === 'offert') return { ok: true, paiement: { payment_method: null, payment_amount_fcfa: 0 } }
  if (!Number.isInteger(saisie.montant) || (saisie.montant ?? 0) <= 0) {
    return { ok: false, error: 'Indiquez le montant encaissé, en FCFA entiers.' }
  }
  if (saisie.mode !== 'cash' && saisie.mode !== 'airtel_money') {
    return { ok: false, error: 'Indiquez comment le paiement a été reçu.' }
  }
  return { ok: true, paiement: { payment_method: saisie.mode, payment_amount_fcfa: saisie.montant as number } }
}
```

- [ ] **Step 5 : Relancer le test**

Run: `npx vitest run src/lib/formations/acces-regles.test.ts`
Expected: PASS, 8 tests. (`submissionBlocker('revoked')` renvoie déjà `null` : la fonction ne bloque que `active`, `completed` et `pending`.)

- [ ] **Step 6 : Mettre à jour le commentaire de `submissionBlocker`**

Dans `src/lib/formations/enrollment-payment.ts`, remplacer :

```ts
 * Une nouvelle demande est-elle possible ? Oui sans inscription ou après un
 * refus ; non si l'accès est déjà ouvert ou si une demande attend déjà.
```

par :

```ts
 * Une nouvelle demande est-elle possible ? Oui sans inscription, après un
 * refus ou après un retrait d'accès par un admin (`revoked`) ; non si l'accès
 * est déjà ouvert ou si une demande attend déjà.
```

- [ ] **Step 7 : Message élève pour un accès retiré**

Dans `src/components/formations/EnrollCTA.tsx`, le bloc `refused` (vers la ligne 211) ne s'affiche que pour `rejected`. Le rendre commun aux deux statuts. Remplacer la condition `enrollmentStatus === 'rejected' && (` par :

```tsx
(enrollmentStatus === 'rejected' || enrollmentStatus === 'revoked') && (
```

Dans ce bloc, remplacer le texte

```tsx
{adminNote || 'Votre paiement n’a pas pu être confirmé.'} Vous pouvez envoyer une nouvelle demande.
```

par :

```tsx
{adminNote ||
  (enrollmentStatus === 'revoked'
    ? 'Votre accès à cette formation a été retiré.'
    : 'Votre paiement n’a pas pu être confirmé.')}{' '}
Vous pouvez envoyer une nouvelle demande.
```

et, sur le bouton (vers la ligne 242), remplacer `enrollmentStatus === 'rejected' ? 'Refaire ma demande'` par :

```tsx
enrollmentStatus === 'rejected' || enrollmentStatus === 'revoked' ? 'Refaire ma demande'
```

Si le bloc `refused` contient un titre « Demande refusée », l'afficher « Accès retiré » quand `enrollmentStatus === 'revoked'`.

- [ ] **Step 8 : Vérifier qu'aucun lecteur n'accorde l'accès à `revoked`**

Run: `grep -rnE "status *(!==?|not in) *'?(rejected|pending)" src --include='*.ts' --include='*.tsx' | grep -iv "reservation\|qcm\|live\|correction\|inbox"`
Expected: aucune ligne. Tous les contrôles d'accès du dépôt sont positifs (`active` / `completed`), donc `revoked` vaut « pas d'accès » sans autre changement. S'il sort une ligne qui traite « tout sauf rejected » comme un accès, la remplacer par `aAcces(status)`.

- [ ] **Step 9 : Typage et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/"`
Expected: aucune sortie.

```bash
git add src/lib/formations/acces-regles.ts src/lib/formations/acces-regles.test.ts src/types/formation.ts src/lib/formations/enrollment-payment.ts src/components/formations/EnrollCTA.tsx
git commit -m "feat(formations): add revoked enrollment status and access rules"
```

---

### Task 4 : Lecture des deux registres

**Files:**
- Create: `src/lib/admin/paiements.ts`

Pas de test unitaire : ce module ne fait que des lectures Supabase ; la mise en forme testable est dans `paiements-regles.ts`.

- [ ] **Step 1 : Écrire le module**

```ts
// ============================================
// Page admin Paiements — lecture des deux registres (serveur uniquement)
// ============================================
// paiements_mobile_money (inscriptions en ligne, réservations d'événement) et
// fia_paiements (Formations IA) sont ramenés à la forme commune
// `LignePaiementAdmin`. Lecture par le client service_role : l'appelant doit
// avoir vérifié le rôle admin.

import { createAdminClient } from '@/lib/supabase/admin'
import type { MobileMoneyMethod, PaymentStatus } from '@/lib/ebilling/rules'
import { statutAffiche, trierPaiements, type LignePaiementAdmin, type OriginePaiement } from './paiements-regles'

const COLONNES =
  'id, reference, montant, montant_paye, methode, statut, a_regulariser, notes, reference_psp, reponse_psp, date_confirmation, created_at'
/** Plafond de lignes lues par registre et par période. */
const LIMITE = 500
export const PERIODE_PAR_DEFAUT_JOURS = 30

interface LigneBrute {
  id: string
  reference: string
  montant: number
  montant_paye: number | null
  methode: MobileMoneyMethod | null
  statut: PaymentStatus
  a_regulariser: boolean
  notes: string | null
  reference_psp: string | null
  reponse_psp: Record<string, unknown> | null
  date_confirmation: string | null
  created_at: string
  cible_type?: 'formation_enrollment' | 'presentiel_reservation'
  cible_id?: string
  inscription_id?: string
}

interface Cible {
  personne: string
  telephone: string | null
  objet: string
}

const INCONNUE: Cible = { personne: '—', telephone: null, objet: 'Dossier introuvable' }

type Admin = ReturnType<typeof createAdminClient>

/**
 * Lignes d'un registre sur la période, plus tous les dossiers à régulariser
 * quelle que soit leur date (ils ne doivent jamais sortir de l'écran).
 */
async function lireRegistre(admin: Admin, table: string, colonnes: string, depuis: string): Promise<LigneBrute[]> {
  const [periode, alertes] = await Promise.all([
    admin.from(table).select(colonnes).gte('created_at', depuis).order('created_at', { ascending: false }).limit(LIMITE),
    admin.from(table).select(colonnes).eq('statut', 'paye').eq('a_regulariser', true).lt('created_at', depuis).limit(LIMITE),
  ])
  return [...(periode.data ?? []), ...(alertes.data ?? [])] as unknown as LigneBrute[]
}

async function ciblesFormations(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin
    .from('formation_enrollments')
    .select('id, phone, formations(titre), profiles!formation_enrollments_user_id_fkey(full_name, email)')
    .in('id', ids)
  for (const r of data ?? []) {
    const formation = r.formations as unknown as { titre?: string } | null
    const profil = r.profiles as unknown as { full_name?: string | null; email?: string | null } | null
    cibles.set(r.id as string, {
      personne: profil?.full_name || profil?.email || '—',
      telephone: (r.phone as string | null) ?? null,
      objet: formation?.titre ?? 'Formation supprimée',
    })
  }
  return cibles
}

async function ciblesEvenements(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data: resas } = await admin
    .from('presentiel_reservations')
    .select('id, prenom, nom, phone, session_id')
    .in('id', ids)
  const sessionIds = [...new Set((resas ?? []).map((r) => r.session_id as string))]
  const { data: sessions } = sessionIds.length
    ? await admin.from('presentiel_sessions').select('id, titre').in('id', sessionIds)
    : { data: [] as { id: string; titre: string }[] }
  const titres = new Map((sessions ?? []).map((s) => [s.id as string, s.titre as string]))
  for (const r of resas ?? []) {
    cibles.set(r.id as string, {
      personne: `${r.prenom ?? ''} ${r.nom ?? ''}`.trim() || '—',
      telephone: (r.phone as string | null) ?? null,
      objet: titres.get(r.session_id as string) ?? 'Événement supprimé',
    })
  }
  return cibles
}

async function ciblesFia(admin: Admin, ids: string[]): Promise<Map<string, Cible>> {
  const cibles = new Map<string, Cible>()
  if (ids.length === 0) return cibles
  const { data } = await admin
    .from('fia_inscriptions')
    .select('id, code_public, nom, prenom, telephone_whatsapp, fia_sessions(fia_formations(titre))')
    .in('id', ids)
  for (const r of data ?? []) {
    const session = r.fia_sessions as unknown as { fia_formations?: { titre?: string } | null } | null
    cibles.set(r.id as string, {
      personne: `${r.prenom ?? ''} ${r.nom ?? ''}`.trim() || '—',
      telephone: (r.telephone_whatsapp as string | null) ?? null,
      objet: `${session?.fia_formations?.titre ?? 'Formation IA'} (${r.code_public ?? '—'})`,
    })
  }
  return cibles
}

function versLigne(origine: OriginePaiement, brute: LigneBrute, cible: Cible): LignePaiementAdmin {
  return {
    origine,
    id: brute.id,
    type: origine === 'fia' ? 'fia' : brute.cible_type === 'presentiel_reservation' ? 'evenement' : 'formation',
    personne: cible.personne,
    telephone: cible.telephone,
    objet: cible.objet,
    montant: brute.montant,
    montantPaye: brute.montant_paye,
    methode: brute.methode,
    statut: statutAffiche(brute.statut, brute.a_regulariser),
    reference: brute.reference,
    transaction: brute.reference_psp,
    creeLe: brute.created_at,
    confirmeLe: brute.date_confirmation,
    notes: brute.notes,
    reponse: brute.reponse_psp,
  }
}

/**
 * Toutes les transactions Mobile Money de la période, triées (à régulariser
 * d'abord). L'appelant doit avoir vérifié le rôle admin.
 *
 * @example
 * const lignes = await lirePaiements(30)
 */
export async function lirePaiements(jours: number = PERIODE_PAR_DEFAUT_JOURS): Promise<LignePaiementAdmin[]> {
  const admin = createAdminClient()
  const depuis = new Date(Date.now() - jours * 24 * 3600 * 1000).toISOString()
  const [inscriptions, fia] = await Promise.all([
    lireRegistre(admin, 'paiements_mobile_money', `${COLONNES}, cible_type, cible_id`, depuis),
    lireRegistre(admin, 'fia_paiements', `${COLONNES}, inscription_id`, depuis),
  ])

  const idsDe = (type: LigneBrute['cible_type']) =>
    [...new Set(inscriptions.filter((l) => l.cible_type === type).map((l) => l.cible_id as string))]
  const [formations, evenements, dossiersFia] = await Promise.all([
    ciblesFormations(admin, idsDe('formation_enrollment')),
    ciblesEvenements(admin, idsDe('presentiel_reservation')),
    ciblesFia(admin, [...new Set(fia.map((l) => l.inscription_id as string))]),
  ])

  return trierPaiements([
    ...inscriptions.map((l) =>
      versLigne(
        'inscription',
        l,
        (l.cible_type === 'presentiel_reservation' ? evenements : formations).get(l.cible_id as string) ?? INCONNUE,
      ),
    ),
    ...fia.map((l) => versLigne('fia', l, dossiersFia.get(l.inscription_id as string) ?? INCONNUE)),
  ])
}
```

- [ ] **Step 2 : Typage**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/"`
Expected: aucune sortie.

- [ ] **Step 3 : Commit**

```bash
git add src/lib/admin/paiements.ts
git commit -m "feat(admin): read both payment ledgers into one list"
```

---

### Task 5 : Actions serveur sur un paiement

**Files:**
- Create: `src/lib/admin/paiements-actions.ts`
- Create: `src/lib/admin/paiements-actions-regles.ts`
- Test: `src/lib/admin/paiements-actions-regles.test.ts`

Le fichier `'use server'` ne peut exporter que des fonctions asynchrones : le contrôle du motif et la traduction des erreurs SQL, purs, vivent dans un fichier voisin pour être testés.

- [ ] **Step 1 : Écrire le test des règles**

```ts
import { describe, expect, it } from 'vitest'
import { lireMotif, messageErreurSql } from './paiements-actions-regles'

describe('motif', () => {
  it('obligatoire, nettoyé, limité à 300 caractères', () => {
    expect(lireMotif('  Montant contrôlé dans le portail  ')).toBe('Montant contrôlé dans le portail')
    expect(lireMotif('')).toBeNull()
    expect(lireMotif('   ')).toBeNull()
    expect(lireMotif(undefined)).toBeNull()
    expect(lireMotif('x'.repeat(400))).toHaveLength(300)
  })
})

describe('erreurs SQL', () => {
  it('traduit les exceptions des fonctions', () => {
    expect(messageErreurSql('CIBLE_INTROUVABLE')).toBe('Le dossier réglé par ce paiement est introuvable.')
    expect(messageErreurSql('ERROR: RESERVATION_ANNULEE')).toMatch(/annulée/)
  })
  it('message générique sinon, sans détail technique', () => {
    expect(messageErreurSql('duplicate key value violates…')).toBe('Action impossible pour le moment. Réessayez.')
    expect(messageErreurSql(null)).toBe('Action impossible pour le moment. Réessayez.')
  })
})
```

- [ ] **Step 2 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/admin/paiements-actions-regles.test.ts`
Expected: FAIL — import introuvable.

- [ ] **Step 3 : Écrire les règles**

```ts
// ============================================
// Actions admin sur un paiement — contrôles purs (sans E/S)
// ============================================

const MOTIF_MAX = 300

export const DEJA_TRAITE = 'Ce paiement a déjà été traité. Actualisez la page.'

/** Motif saisi par l'admin : obligatoire, nettoyé ; null s'il est vide. */
export function lireMotif(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null
  const motif = valeur.trim().slice(0, MOTIF_MAX)
  return motif || null
}

/**
 * Message montré à l'admin pour une erreur d'une fonction SQL.
 * WHY: le texte Postgres n'est jamais affiché tel quel.
 */
export function messageErreurSql(message: string | null | undefined): string {
  const texte = message ?? ''
  if (texte.includes('CIBLE_INTROUVABLE')) return 'Le dossier réglé par ce paiement est introuvable.'
  if (texte.includes('RESERVATION_ANNULEE')) {
    return 'Cette réservation a été annulée et sa place libérée : classez le paiement sans suite ou marquez-le remboursé.'
  }
  return 'Action impossible pour le moment. Réessayez.'
}
```

- [ ] **Step 4 : Relancer le test**

Run: `npx vitest run src/lib/admin/paiements-actions-regles.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5 : Écrire les actions**

```ts
'use server'

// ============================================
// Actions admin sur un paiement Mobile Money
// ============================================
// Revérifier auprès du portail, régulariser (ouvrir l'accès), classer sans
// suite, marquer remboursé. Chaque action vérifie le rôle admin elle-même.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { PortailError } from '@/lib/ebilling/client'
import { depotFia } from '@/lib/ebilling/fia-paiement'
import { verifierLigne, type Depot, type LignePaiement } from '@/lib/ebilling/flux'
import { depotInscriptions } from '@/lib/ebilling/paiement-cible'
import type { StatutPublic } from '@/lib/ebilling/rules'
import { DEJA_TRAITE, lireMotif, messageErreurSql } from './paiements-actions-regles'
import type { OriginePaiement } from './paiements-regles'

export type ResultatPaiement = { success: true; message: string } | { success: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const depotDe = (origine: OriginePaiement): Depot<LignePaiement> =>
  (origine === 'fia' ? depotFia : depotInscriptions) as Depot<LignePaiement>

const estOrigine = (valeur: unknown): valeur is OriginePaiement => valeur === 'inscription' || valeur === 'fia'

function revalider(): void {
  revalidatePath('/admin/paiements')
  revalidatePath('/admin/formations/inscriptions')
  revalidatePath('/admin/evenements')
}

const RESULTATS_VERIFICATION: Record<StatutPublic, string> = {
  success: 'Paiement confirmé : l’accès est ouvert.',
  a_verifier: 'Paiement reçu, mais l’accès n’a pas été ouvert : il est maintenant « à régulariser ».',
  failed: 'Le portail indique que ce paiement n’a pas abouti.',
  pending: 'Toujours en attente côté portail.',
}

/**
 * Interroge le portail tout de suite pour un paiement en attente ou en échec.
 *
 * @example
 * await reverifierPaiement('inscription', paiementId)
 */
export async function reverifierPaiement(origine: OriginePaiement, paiementId: string): Promise<ResultatPaiement> {
  await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }

  const admin = createAdminClient()
  const depot = depotDe(origine)
  const { data } = await admin.from(depot.table).select(depot.colonnes).eq('id', paiementId).maybeSingle()
  const ligne = data as unknown as LignePaiement | null
  if (!ligne) return { success: false, error: 'Paiement introuvable.' }

  try {
    const statut = await verifierLigne(admin, depot, ligne)
    revalider()
    return { success: true, message: RESULTATS_VERIFICATION[statut] }
  } catch (error) {
    // WHY: un portail muet ne dit rien du paiement ; le statut reste inchangé.
    console.error(`[admin-paiements] revérification: ${error instanceof PortailError ? error.kind : 'erreur interne'}`)
    return { success: false, error: 'Le portail ne répond pas. Réessayez dans un instant.' }
  }
}

async function regulariser(
  origine: OriginePaiement,
  paiementId: string,
  motifBrut: string,
  ouvrir: boolean,
): Promise<ResultatPaiement> {
  const { userId } = await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }
  const motif = lireMotif(motifBrut)
  if (!motif) return { success: false, error: 'Indiquez un motif.' }

  const admin = createAdminClient()
  const { data, error } = await admin.rpc('admin_regulariser_paiement', {
    p_origine: origine,
    p_paiement_id: paiementId,
    p_admin: userId,
    p_motif: `${ouvrir ? 'Régularisé' : 'Classé sans suite'} : ${motif}`,
    p_ouvrir: ouvrir,
  })
  if (error) return { success: false, error: messageErreurSql(error.message) }
  if (data !== 'ok') return { success: false, error: DEJA_TRAITE }

  let message = ouvrir ? 'Accès ouvert.' : 'Paiement classé sans suite.'
  if (ouvrir && origine === 'inscription') {
    // Même message WhatsApp que lors d'une confirmation automatique.
    const depot = depotDe(origine)
    const { data: relue } = await admin.from(depot.table).select(depot.colonnes).eq('id', paiementId).maybeSingle()
    if (relue) await depot.apresConfirmation?.(admin, relue as unknown as LignePaiement)
    message = 'Accès ouvert. La personne est prévenue sur WhatsApp si son numéro est connu.'
  }
  revalider()
  return { success: true, message }
}

/**
 * Ouvre l'accès d'un paiement « à régulariser », après contrôle par l'admin.
 *
 * @example
 * await regulariserPaiement('inscription', paiementId, 'Montant vérifié dans le portail')
 */
export async function regulariserPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motif: string,
): Promise<ResultatPaiement> {
  return regulariser(origine, paiementId, motif, true)
}

/** Lève le signalement « à régulariser » sans toucher au dossier. */
export async function classerPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motif: string,
): Promise<ResultatPaiement> {
  return regulariser(origine, paiementId, motif, false)
}

/**
 * Note qu'un paiement a été remboursé (le remboursement se fait hors de
 * Studia) et retire l'accès, la réservation ou le dossier qu'il réglait.
 *
 * @example
 * await rembourserPaiement('inscription', paiementId, 'Double paiement')
 */
export async function rembourserPaiement(
  origine: OriginePaiement,
  paiementId: string,
  motifBrut: string,
): Promise<ResultatPaiement> {
  const { userId } = await requireAdmin()
  if (!estOrigine(origine) || !UUID_RE.test(paiementId)) return { success: false, error: 'Paiement introuvable.' }
  const motif = lireMotif(motifBrut)
  if (!motif) return { success: false, error: 'Indiquez un motif.' }

  const { data, error } = await createAdminClient().rpc('admin_rembourser_paiement', {
    p_origine: origine,
    p_paiement_id: paiementId,
    p_admin: userId,
    p_motif: motif,
  })
  if (error) return { success: false, error: messageErreurSql(error.message) }
  if (data !== 'ok') return { success: false, error: DEJA_TRAITE }
  revalider()
  revalidatePath('/formations/presentiel')
  return { success: true, message: 'Paiement marqué remboursé. L’accès correspondant est retiré.' }
}
```

- [ ] **Step 6 : Typage, lint et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/admin`
Expected: aucune sortie.

```bash
git add src/lib/admin/paiements-actions.ts src/lib/admin/paiements-actions-regles.ts src/lib/admin/paiements-actions-regles.test.ts
git commit -m "feat(admin): add server actions to recheck, settle and refund payments"
```

---

### Task 6 : Ouvrir et retirer un accès

**Files:**
- Modify: `src/lib/formations/admin-actions.ts` (ajout en fin de section « Validation des inscriptions », après `decideEnrollment`)

- [ ] **Step 1 : Ajouter les imports**

En tête de `src/lib/formations/admin-actions.ts`, ajouter :

```ts
import { createAdminClient } from '@/lib/supabase/admin'
import {
  motifInscription,
  peutInscrire,
  peutRetirer,
  validerInscriptionManuelle,
  type ModeHorsLigne,
  type MotifInscription,
} from '@/lib/formations/acces-regles'
import { estErreurComplet, etatPlaces, MESSAGE_COMPLET, STATUTS_AVEC_PLACE } from '@/lib/formations/places'
```

`lirePlacesMax` est déjà importé de `places` : fusionner les deux lignes d'import en une seule.

- [ ] **Step 2 : Ajouter les trois actions après `decideEnrollment`**

```ts
// ── Accès ouverts ou retirés à la main ──────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface CompteTrouve {
  id: string
  nom: string
  email: string
}

/**
 * Comptes existants dont le nom, l'e-mail ou le téléphone contient la saisie
 * (formulaire « Inscrire quelqu'un »). 8 résultats au plus.
 *
 * @example
 * await chercherComptes('awa') // [{ id, nom: 'Awa Ndong', email: 'awa@…' }]
 */
export async function chercherComptes(saisie: string): Promise<CompteTrouve[]> {
  const { ok } = await assertAdmin()
  if (!ok) return []
  // WHY: virgule, parenthèses et % ont un sens dans un filtre `or` PostgREST.
  const q = saisie.replace(/[,()%*\\]/g, ' ').trim().slice(0, 60)
  if (q.length < 2) return []
  const { data } = await createAdminClient()
    .from('profiles')
    .select('id, full_name, email')
    .or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
    .order('full_name')
    .limit(8)
  return (data ?? []).map((p) => ({
    id: p.id as string,
    nom: (p.full_name as string | null) || 'Sans nom',
    email: (p.email as string | null) ?? '',
  }))
}

/**
 * Ouvre l'accès d'un compte à une formation, sans passer par une demande :
 * accès offert, ou paiement reçu hors ligne. Refusé si l'accès est déjà
 * ouvert ou si la formation est complète.
 *
 * @example
 * await grantEnrollment({ userId, formationId, motif: 'hors_ligne', montant: 25000, mode: 'cash', notifier: true })
 */
export async function grantEnrollment(input: {
  userId: string
  formationId: string
  motif: MotifInscription
  montant?: number
  mode?: ModeHorsLigne
  note?: string
  notifier: boolean
}): Promise<{ success: boolean; error?: string; notified?: boolean }> {
  const { ok, user } = await assertAdmin()
  if (!ok || !user) return { success: false, error: 'Accès admin requis' }
  if (!UUID_RE.test(input.userId) || !UUID_RE.test(input.formationId)) {
    return { success: false, error: 'Compte ou formation introuvable.' }
  }
  const saisie = validerInscriptionManuelle(input)
  if (!saisie.ok) return { success: false, error: saisie.error }

  // WHY: client service_role — l'admin écrit l'inscription d'un autre compte.
  const admin = createAdminClient()
  const [{ data: formation }, { data: profil }, { data: existante }] = await Promise.all([
    admin.from('formations').select('id, titre, slug, places_max').eq('id', input.formationId).maybeSingle(),
    admin.from('profiles').select('id, full_name, phone').eq('id', input.userId).maybeSingle(),
    admin
      .from('formation_enrollments')
      .select('id, status, phone')
      .eq('formation_id', input.formationId)
      .eq('user_id', input.userId)
      .maybeSingle(),
  ])
  if (!formation || !profil) return { success: false, error: 'Compte ou formation introuvable.' }
  if (!peutInscrire(existante?.status as string | undefined)) {
    return { success: false, error: 'Cette personne a déjà accès à cette formation.' }
  }

  if (typeof formation.places_max === 'number') {
    const { count } = await admin
      .from('formation_enrollments')
      .select('id', { count: 'exact', head: true })
      .eq('formation_id', input.formationId)
      .in('status', [...STATUTS_AVEC_PLACE])
      .neq('user_id', input.userId)
    if (etatPlaces(formation.places_max, count)?.complet) return { success: false, error: MESSAGE_COMPLET }
  }

  const phone = (existante?.phone as string | null) ?? (profil.phone as string | null) ?? null
  const note = cleanMessage(input.note)
  const { error } = await admin.from('formation_enrollments').upsert(
    {
      formation_id: input.formationId,
      user_id: input.userId,
      status: 'active',
      phone,
      ...saisie.paiement,
      payment_reference: null,
      admin_note: [motifInscription(input.motif), note].filter(Boolean).join(' — '),
      granted_at: new Date().toISOString(),
      granted_by: user.id,
      requested_at: new Date().toISOString(),
    },
    { onConflict: 'formation_id,user_id' },
  )
  if (error) {
    if (estErreurComplet(error.message)) return { success: false, error: MESSAGE_COMPLET }
    console.error('[inscription-manuelle] enregistrement:', error.code)
    return { success: false, error: 'Inscription impossible pour le moment. Réessayez.' }
  }

  let notified = false
  if (input.notifier && phone) {
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
    notified = await sendWhatsApp(
      phone,
      `🎉 Votre accès est ouvert !\nVotre formation *${formation.titre}* est disponible.\n▶️ Commencez ici : ${baseUrl}/formations/${formation.slug}/suivre\n— Studia Academy`,
    )
  }

  revalidatePath('/admin/formations/inscriptions')
  revalidatePath(`/admin/users/${input.userId}`)
  if (formation.slug) revalidatePath(`/formations/en-ligne/${formation.slug}`)
  return { success: true, notified }
}

/**
 * Retire un accès ouvert. La progression est conservée ; l'élève voit le
 * motif sur la fiche de la formation et peut refaire une demande. Aucun
 * message n'est envoyé : l'admin prévient la personne lui-même.
 *
 * @example
 * await revokeEnrollment(enrollmentId, 'Paiement remboursé')
 */
export async function revokeEnrollment(
  enrollmentId: string,
  motif: string,
): Promise<{ success: boolean; error?: string }> {
  const { ok } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }
  if (!UUID_RE.test(enrollmentId)) return { success: false, error: 'Inscription introuvable.' }
  const note = cleanMessage(motif)
  if (!note) return { success: false, error: 'Indiquez un motif.' }

  const admin = createAdminClient()
  const { data: enr } = await admin
    .from('formation_enrollments')
    .select('id, status, user_id, formations(slug)')
    .eq('id', enrollmentId)
    .maybeSingle()
  if (!enr) return { success: false, error: 'Inscription introuvable.' }
  if (!peutRetirer(enr.status as string)) {
    return { success: false, error: 'Cet accès n’est pas ouvert. Actualisez la page.' }
  }

  // WHY: le filtre sur le statut lu évite un double retrait si deux admins cliquent en même temps.
  const { data: maj, error } = await admin
    .from('formation_enrollments')
    .update({ status: 'revoked', admin_note: note })
    .eq('id', enrollmentId)
    .eq('status', enr.status)
    .select('id')
  if (error) return { success: false, error: 'Retrait impossible pour le moment. Réessayez.' }
  if (!maj?.length) return { success: false, error: 'Cet accès n’est pas ouvert. Actualisez la page.' }

  const slug = (enr.formations as unknown as { slug?: string } | null)?.slug
  revalidatePath('/admin/formations/inscriptions')
  revalidatePath(`/admin/users/${enr.user_id as string}`)
  if (slug) revalidatePath(`/formations/en-ligne/${slug}`)
  return { success: true }
}
```

- [ ] **Step 3 : Vérifier la colonne `profiles.phone`**

Run: `grep -n "phone" src/types/database.ts | head -3`
Expected: `phone: string | null` dans l'interface du profil. Si la colonne manque en base (erreur `42703` au premier essai réel), retirer `phone` du `select` et du filtre `or`, et prendre le numéro seulement dans l'inscription existante.

- [ ] **Step 4 : Typage, lint et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/formations/admin-actions.ts`
Expected: aucune sortie.

```bash
git add src/lib/formations/admin-actions.ts
git commit -m "feat(formations): let admins grant and revoke course access"
```

---

### Task 7 : Page Paiements

**Files:**
- Create: `src/components/admin/PaiementsManager.tsx`
- Create: `src/app/(admin)/admin/paiements/page.tsx`
- Modify: `src/components/layout/admin-sidebar.tsx`

- [ ] **Step 1 : Écrire le composant**

```tsx
'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle, Clock, Loader2, RefreshCw, Search, Undo2, Wallet, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn, formatNumber } from '@/lib/utils'
import {
  classerPaiement,
  regulariserPaiement,
  rembourserPaiement,
  reverifierPaiement,
  type ResultatPaiement,
} from '@/lib/admin/paiements-actions'
import {
  METHODE_LABELS,
  STATUT_LABELS,
  TYPE_LABELS,
  actionsPermises,
  calculerTotaux,
  filtrerPaiements,
  type ActionPaiement,
  type FiltrePaiements,
  type LignePaiementAdmin,
  type StatutAffiche,
  type TypePaiement,
} from '@/lib/admin/paiements-regles'

const PAR_PAGE = 50
const PERIODES = [7, 30, 90, 365]

const STATUT_STYLES: Record<StatutAffiche, string> = {
  en_attente: 'bg-amber-50 text-amber-700',
  paye: 'bg-green-50 text-green-700',
  a_regulariser: 'bg-red-50 text-red-700',
  echec: 'bg-gray-100 text-gray-600',
  rembourse: 'bg-blue-50 text-blue-700',
}

const ACTION_LABELS: Record<ActionPaiement, string> = {
  reverifier: 'Revérifier',
  regulariser: 'Ouvrir l’accès',
  classer: 'Classer sans suite',
  rembourser: 'Marquer remboursé',
}

const AIDE_MOTIF: Partial<Record<ActionPaiement, string>> = {
  regulariser: 'Ce que vous avez contrôlé avant d’ouvrir l’accès (montant reçu, dossier).',
  classer: 'Pourquoi aucun accès n’est à ouvrir (déjà réglé autrement, doublon…).',
  rembourser: 'Motif du remboursement. L’accès, la réservation ou le dossier lié sera retiré.',
}

const fcfa = (n: number) => `${formatNumber(n)} FCFA`
const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Libreville' })
    : '—'

/**
 * Suivi des paiements Mobile Money : totaux, filtres, détail d'une ligne et
 * actions (revérifier, ouvrir l'accès, classer, marquer remboursé).
 *
 * @example
 * <PaiementsManager lignes={lignes} jours={30} />
 */
export function PaiementsManager({ lignes, jours }: { lignes: LignePaiementAdmin[]; jours: number }) {
  const router = useRouter()
  const [filtre, setFiltre] = useState<FiltrePaiements>({ statut: 'tous', type: 'tous', recherche: '' })
  const [page, setPage] = useState(0)
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [action, setAction] = useState<ActionPaiement | null>(null)
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  const totaux = useMemo(() => calculerTotaux(lignes), [lignes])
  const visibles = useMemo(() => filtrerPaiements(lignes, filtre), [lignes, filtre])
  const pages = Math.max(1, Math.ceil(visibles.length / PAR_PAGE))
  const courante = Math.min(page, pages - 1)
  const tranche = visibles.slice(courante * PAR_PAGE, (courante + 1) * PAR_PAGE)

  const changerFiltre = (suite: Partial<FiltrePaiements>) => {
    setFiltre((f) => ({ ...f, ...suite }))
    setPage(0)
  }

  const fermerAction = () => {
    setAction(null)
    setMotif('')
  }

  const executer = async (ligne: LignePaiementAdmin, quoi: ActionPaiement) => {
    setOccupe(true)
    setRetour(null)
    let resultat: ResultatPaiement
    if (quoi === 'reverifier') resultat = await reverifierPaiement(ligne.origine, ligne.id)
    else if (quoi === 'regulariser') resultat = await regulariserPaiement(ligne.origine, ligne.id, motif)
    else if (quoi === 'classer') resultat = await classerPaiement(ligne.origine, ligne.id, motif)
    else resultat = await rembourserPaiement(ligne.origine, ligne.id, motif)
    setOccupe(false)
    setRetour({ ok: resultat.success, texte: resultat.success ? resultat.message : resultat.error })
    if (resultat.success) {
      fermerAction()
      router.refresh()
    }
  }

  const tuiles = [
    { label: `Encaissé (${jours} j)`, valeur: fcfa(totaux.encaisse), icon: Wallet, style: 'text-green-700' },
    { label: 'En attente', valeur: String(totaux.enAttente), icon: Clock, style: 'text-amber-700' },
    { label: 'À régulariser', valeur: String(totaux.aRegulariser), icon: AlertTriangle, style: 'text-red-700' },
    { label: 'Échecs', valeur: String(totaux.echecs), icon: XCircle, style: 'text-gray-600' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Paiements</h1>
          <p className="text-sm text-gray-500">Transactions Mobile Money des formations, événements et Formations IA.</p>
        </div>
        <label className="text-sm text-gray-600">
          Période{' '}
          <select
            value={jours}
            onChange={(e) => router.push(`/admin/paiements?jours=${e.target.value}`)}
            className="ml-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm"
          >
            {PERIODES.map((p) => (
              <option key={p} value={p}>
                {p === 365 ? '12 derniers mois' : `${p} derniers jours`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tuiles.map((t) => (
          <div key={t.label} className="rounded-2xl border bg-white p-4">
            <p className="flex items-center gap-1.5 text-xs text-gray-500">
              <t.icon className={cn('h-4 w-4', t.style)} />
              {t.label}
            </p>
            <p className={cn('mt-1 text-xl font-bold', t.style)}>{t.valeur}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            aria-label="Rechercher un paiement"
            placeholder="Nom, téléphone ou référence"
            value={filtre.recherche}
            onChange={(e) => changerFiltre({ recherche: e.target.value })}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filtrer par statut"
          value={filtre.statut}
          onChange={(e) => changerFiltre({ statut: e.target.value as StatutAffiche | 'tous' })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="tous">Tous les statuts</option>
          {(Object.keys(STATUT_LABELS) as StatutAffiche[]).map((s) => (
            <option key={s} value={s}>
              {STATUT_LABELS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrer par type"
          value={filtre.type}
          onChange={(e) => changerFiltre({ type: e.target.value as TypePaiement | 'tous' })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="tous">Tous les types</option>
          {(Object.keys(TYPE_LABELS) as TypePaiement[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      {retour && (
        <p
          role="status"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-sm',
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700',
          )}
        >
          {retour.texte}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-white">
        {tranche.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Aucun paiement ne correspond.</p>
        ) : (
          <ul className="divide-y">
            {tranche.map((l) => {
              const cle = `${l.origine}:${l.id}`
              const detail = ouverte === cle
              const actions = actionsPermises(l.statut)
              return (
                <li key={cle}>
                  <button
                    type="button"
                    aria-expanded={detail}
                    onClick={() => {
                      setOuverte(detail ? null : cle)
                      fermerAction()
                    }}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 sm:grid-cols-[1.4fr_1.4fr_auto_auto]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">{l.personne}</span>
                      <span className="block truncate text-xs text-gray-500">{date(l.creeLe)}</span>
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className="block truncate text-sm text-gray-700">{l.objet}</span>
                      <span className="block text-xs text-gray-500">{TYPE_LABELS[l.type]}</span>
                    </span>
                    <span className="text-right text-sm font-semibold text-gray-900">{fcfa(l.montant)}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUT_STYLES[l.statut])}>
                      {STATUT_LABELS[l.statut]}
                    </span>
                  </button>

                  {detail && (
                    <div className="space-y-3 border-t bg-gray-50 px-4 py-4 text-sm">
                      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                        {[
                          ['Objet', `${l.objet} — ${TYPE_LABELS[l.type]}`],
                          ['Téléphone', l.telephone ?? '—'],
                          ['Montant facturé', fcfa(l.montant)],
                          ['Montant payé', l.montantPaye === null ? '—' : fcfa(l.montantPaye)],
                          ['Opérateur', l.methode ? METHODE_LABELS[l.methode] : '—'],
                          ['Confirmé le', date(l.confirmeLe)],
                          ['Référence', l.reference],
                          ['Transaction', l.transaction ?? '—'],
                        ].map(([nom, valeur]) => (
                          <div key={nom} className="flex justify-between gap-3">
                            <dt className="text-gray-500">{nom}</dt>
                            <dd className="break-all text-right font-medium text-gray-900">{valeur}</dd>
                          </div>
                        ))}
                      </dl>
                      {l.notes && <p className="whitespace-pre-line rounded-lg bg-white p-3 text-xs text-gray-700">{l.notes}</p>}
                      {l.reponse && (
                        <details className="text-xs text-gray-600">
                          <summary className="cursor-pointer">Réponse du portail</summary>
                          <pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3">{JSON.stringify(l.reponse, null, 2)}</pre>
                        </details>
                      )}

                      {action && action !== 'reverifier' ? (
                        <div className="space-y-2 rounded-xl border bg-white p-3">
                          <label htmlFor={`motif-${cle}`} className="text-sm font-semibold text-gray-900">
                            {ACTION_LABELS[action]} — motif *
                          </label>
                          <p className="text-xs text-gray-500">{AIDE_MOTIF[action]}</p>
                          <Textarea id={`motif-${cle}`} rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant={action === 'rembourser' ? 'destructive' : 'default'}
                              disabled={occupe || !motif.trim()}
                              onClick={() => executer(l, action)}
                            >
                              {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmer'}
                            </Button>
                            <Button size="sm" variant="ghost" disabled={occupe} onClick={fermerAction}>
                              Annuler
                            </Button>
                          </div>
                        </div>
                      ) : (
                        actions.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {actions.map((a) => (
                              <Button
                                key={a}
                                size="sm"
                                variant={a === 'regulariser' ? 'default' : 'outline'}
                                disabled={occupe}
                                onClick={() => (a === 'reverifier' ? executer(l, a) : setAction(a))}
                              >
                                {a === 'reverifier' &&
                                  (occupe ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />)}
                                {a === 'regulariser' && <CheckCircle className="mr-1 h-4 w-4" />}
                                {a === 'rembourser' && <Undo2 className="mr-1 h-4 w-4" />}
                                {ACTION_LABELS[a]}
                              </Button>
                            ))}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-600">
          <span>
            {visibles.length} paiements — page {courante + 1} sur {pages}
          </span>
          <span className="flex gap-2">
            <Button size="sm" variant="outline" disabled={courante === 0} onClick={() => setPage(courante - 1)}>
              Précédent
            </Button>
            <Button size="sm" variant="outline" disabled={courante >= pages - 1} onClick={() => setPage(courante + 1)}>
              Suivant
            </Button>
          </span>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2 : Écrire la page**

```tsx
export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/auth/require-admin'
import { PaiementsManager } from '@/components/admin/PaiementsManager'
import { PERIODE_PAR_DEFAUT_JOURS, lirePaiements } from '@/lib/admin/paiements'

export const metadata: Metadata = { title: 'Paiements | Admin Studia Academy' }

const PERIODES_PERMISES = [7, 30, 90, 365]

export default async function AdminPaiementsPage({
  searchParams,
}: {
  searchParams: Promise<{ jours?: string }>
}) {
  // WHY: la page lit les registres de paiement avec le service_role : elle
  // vérifie le rôle elle-même, pas seulement le layout.
  await requireAdmin()
  const { jours: brut } = await searchParams
  const demande = Number(brut)
  const jours = PERIODES_PERMISES.includes(demande) ? demande : PERIODE_PAR_DEFAUT_JOURS

  return <PaiementsManager lignes={await lirePaiements(jours)} jours={jours} />
}
```

- [ ] **Step 3 : Ajouter l'entrée dans la barre latérale**

Dans `src/components/layout/admin-sidebar.tsx`, ajouter `Wallet` à l'import `lucide-react` existant, puis insérer juste après l'objet `Inscriptions` (celui dont `href` vaut `/admin/formations/inscriptions`) :

```tsx
    {
      title: 'Paiements',
      href: '/admin/paiements',
      icon: Wallet,
    },
```

- [ ] **Step 4 : Typage et lint**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/admin/PaiementsManager.tsx "src/app/(admin)/admin/paiements" src/components/layout/admin-sidebar.tsx`
Expected: aucune sortie.

- [ ] **Step 5 : Vérifier à l'écran**

Démarrer l'aperçu (`studia-dev` dans `.claude/launch.json`) et ouvrir `/admin/paiements` avec un compte admin. Si la base locale est éteinte, la page ne peut pas être chargée : le noter dans le compte rendu au lieu de le masquer. Sinon vérifier : les quatre tuiles, les trois filtres, l'ouverture d'une ligne, le formulaire de motif (bouton « Confirmer » inactif tant que le motif est vide), l'entrée « Paiements » dans la barre latérale.

- [ ] **Step 6 : Commit**

```bash
git add src/components/admin/PaiementsManager.tsx "src/app/(admin)/admin/paiements/page.tsx" src/components/layout/admin-sidebar.tsx
git commit -m "feat(admin): add the payments page"
```

---

### Task 8 : Inscrire quelqu'un et retirer un accès depuis Inscriptions

**Files:**
- Create: `src/components/admin/InscrireQuelquUn.tsx`
- Modify: `src/app/(admin)/admin/formations/inscriptions/page.tsx`
- Modify: `src/components/formations/AdminEnrollmentsManager.tsx`

- [ ] **Step 1 : Écrire le formulaire**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { chercherComptes, grantEnrollment, type CompteTrouve } from '@/lib/formations/admin-actions'
import type { ModeHorsLigne, MotifInscription } from '@/lib/formations/acces-regles'

export interface FormationChoix {
  id: string
  titre: string
  prix: number
}

/**
 * Formulaire d'inscription manuelle : un admin ouvre l'accès d'un compte
 * existant à une formation (offert ou payé hors ligne).
 *
 * @example
 * <InscrireQuelquUn formations={formations} compte={{ id, nom, email }} />
 */
export function InscrireQuelquUn({
  formations,
  compte: compteImpose,
}: {
  formations: FormationChoix[]
  /** Compte déjà choisi (fiche utilisateur) : la recherche est masquée. */
  compte?: CompteTrouve
}) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [resultats, setResultats] = useState<CompteTrouve[]>([])
  const [compte, setCompte] = useState<CompteTrouve | null>(compteImpose ?? null)
  const [formationId, setFormationId] = useState('')
  const [motif, setMotif] = useState<MotifInscription>('offert')
  const [montant, setMontant] = useState('')
  const [mode, setMode] = useState<ModeHorsLigne>('cash')
  const [note, setNote] = useState('')
  const [notifier, setNotifier] = useState(true)
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  // Recherche de compte, déclenchée 300 ms après la dernière frappe.
  useEffect(() => {
    if (compteImpose || compte || recherche.trim().length < 2) return
    let annule = false
    const timer = setTimeout(async () => {
      const trouves = await chercherComptes(recherche)
      if (!annule) setResultats(trouves)
    }, 300)
    return () => {
      annule = true
      clearTimeout(timer)
    }
  }, [recherche, compte, compteImpose])

  const choisirFormation = (id: string) => {
    setFormationId(id)
    const formation = formations.find((f) => f.id === id)
    if (formation && !montant) setMontant(String(formation.prix || ''))
  }

  const fermer = () => {
    setOuvert(false)
    setRecherche('')
    setResultats([])
    setCompte(compteImpose ?? null)
    setFormationId('')
    setMotif('offert')
    setMontant('')
    setNote('')
  }

  const envoyer = async () => {
    if (!compte || !formationId) return
    setOccupe(true)
    setRetour(null)
    const res = await grantEnrollment({
      userId: compte.id,
      formationId,
      motif,
      montant: motif === 'hors_ligne' ? Number(montant) : undefined,
      mode: motif === 'hors_ligne' ? mode : undefined,
      note,
      notifier,
    })
    setOccupe(false)
    if (!res.success) {
      setRetour({ ok: false, texte: res.error || 'Inscription impossible. Réessayez.' })
      return
    }
    const nom = compte.nom
    fermer()
    setRetour({
      ok: true,
      texte: !notifier
        ? `Accès ouvert pour ${nom}.`
        : res.notified
          ? `Accès ouvert pour ${nom}. Un message WhatsApp est parti.`
          : `Accès ouvert pour ${nom}. Aucun message WhatsApp n’est parti : prévenez la personne vous-même.`,
    })
    router.refresh()
  }

  const champ = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm'

  return (
    <div className="space-y-3">
      {!ouvert && (
        <Button size="sm" onClick={() => setOuvert(true)}>
          <UserPlus className="mr-1 h-4 w-4" />
          Inscrire quelqu’un
        </Button>
      )}

      {retour && (
        <p
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {retour.texte}
        </p>
      )}

      {ouvert && (
        <div className="space-y-3 rounded-2xl border bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900">Inscrire quelqu’un à une formation</h2>
            <button type="button" aria-label="Fermer" onClick={fermer} className="text-gray-400 hover:text-gray-600">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inscrire-compte" className="text-sm text-gray-700">Personne *</label>
            {compte ? (
              <p className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm">
                <span>
                  <strong>{compte.nom}</strong> <span className="text-gray-500">{compte.email}</span>
                </span>
                {!compteImpose && (
                  <button type="button" onClick={() => setCompte(null)} className="text-xs font-medium text-[#e97e42] underline">
                    Changer
                  </button>
                )}
              </p>
            ) : (
              <>
                <Input
                  id="inscrire-compte"
                  placeholder="Nom, e-mail ou téléphone d’un compte existant"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                />
                {recherche.trim().length >= 2 && (
                  <ul className="divide-y rounded-lg border">
                    {resultats.length === 0 ? (
                      <li className="px-3 py-2 text-sm text-gray-500">Aucun compte trouvé.</li>
                    ) : (
                      resultats.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => setCompte(r)}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
                          >
                            <strong>{r.nom}</strong> <span className="text-gray-500">{r.email}</span>
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inscrire-formation" className="text-sm text-gray-700">Formation *</label>
            <select id="inscrire-formation" value={formationId} onChange={(e) => choisirFormation(e.target.value)} className={champ}>
              <option value="">Choisir une formation</option>
              {formations.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.titre}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm text-gray-700">Motif *</legend>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" name="inscrire-motif" checked={motif === 'offert'} onChange={() => setMotif('offert')} />
                Offert
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name="inscrire-motif" checked={motif === 'hors_ligne'} onChange={() => setMotif('hors_ligne')} />
                Payé hors ligne
              </label>
            </div>
          </fieldset>

          {motif === 'hors_ligne' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="inscrire-montant" className="text-sm text-gray-700">Montant encaissé (FCFA) *</label>
                <Input id="inscrire-montant" type="number" inputMode="numeric" min={1} step={1} value={montant} onChange={(e) => setMontant(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="inscrire-mode" className="text-sm text-gray-700">Reçu par *</label>
                <select id="inscrire-mode" value={mode} onChange={(e) => setMode(e.target.value as ModeHorsLigne)} className={champ}>
                  <option value="cash">Espèces</option>
                  <option value="airtel_money">Transfert Airtel Money</option>
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="inscrire-note" className="text-sm text-gray-700">Note (facultative)</label>
            <Textarea id="inscrire-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={notifier} onChange={(e) => setNotifier(e.target.checked)} />
            Prévenir la personne sur WhatsApp
          </label>

          <Button onClick={envoyer} disabled={occupe || !compte || !formationId || (motif === 'hors_ligne' && !montant)}>
            {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Ouvrir l’accès'}
          </Button>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2 : Passer les formations à la page Inscriptions**

Dans `src/app/(admin)/admin/formations/inscriptions/page.tsx`, après le calcul de `rows`, ajouter :

```tsx
  const { data: catalogue } = await supabase
    .from('formations')
    .select('id, titre, prix_fcfa')
    .eq('is_published', true)
    .order('titre')
  const formations = (catalogue ?? []).map((f) => ({
    id: f.id as string,
    titre: f.titre as string,
    prix: Number(f.prix_fcfa ?? 0),
  }))
```

et remplacer le `return` par :

```tsx
  return <AdminEnrollmentsManager initial={rows} formations={formations} />
```

- [ ] **Step 3 : Brancher le formulaire et le retrait dans le gestionnaire**

Dans `src/components/formations/AdminEnrollmentsManager.tsx` :

a) Imports — remplacer la ligne `import { decideEnrollment } …` par :

```tsx
import { decideEnrollment, revokeEnrollment } from '@/lib/formations/admin-actions'
import { peutRetirer } from '@/lib/formations/acces-regles'
import { InscrireQuelquUn, type FormationChoix } from '@/components/admin/InscrireQuelquUn'
```

et ajouter `Ban` à l'import `lucide-react`.

b) Signature — remplacer `export function AdminEnrollmentsManager({ initial }: { initial: EnrollmentRow[] }) {` par :

```tsx
export function AdminEnrollmentsManager({
  initial,
  formations,
}: {
  initial: EnrollmentRow[]
  formations: FormationChoix[]
}) {
```

c) État — après `const [refusing, setRefusing] = useState<string | null>(null)`, ajouter :

```tsx
  const [retrait, setRetrait] = useState<string | null>(null)
```

d) Action — après la fonction `decide`, ajouter :

```tsx
  const retirer = async (r: EnrollmentRow) => {
    setBusy(r.id)
    setNotice(null)
    const res = await revokeEnrollment(r.id, note)
    setBusy(null)
    if (!res.success) {
      setNotice({ kind: 'error', text: res.error || 'Retrait impossible. Réessayez.' })
      return
    }
    setRetrait(null)
    setNote('')
    setNotice({ kind: 'warn', text: `Accès retiré pour ${r.user_name}. Aucun message n’est envoyé : prévenez la personne vous-même.` })
    router.refresh()
  }
```

e) Libellé de statut — dans la fonction qui rend le badge (celle qui contient `if (s === 'rejected') return …Refusé…`, vers la ligne 82), ajouter juste avant cette ligne :

```tsx
    if (s === 'revoked') return <span className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full"><Ban className="w-3 h-3" />Accès retiré</span>
```

f) Motif visible — la condition `r.status === 'rejected' && r.admin_note` (vers la ligne 158) devient :

```tsx
(r.status === 'rejected' || r.status === 'revoked' || r.status === 'active') && r.admin_note
```

g) Formulaire — juste sous le titre de la page (au-dessus des boutons de filtre), insérer :

```tsx
      <InscrireQuelquUn formations={formations} />
```

h) Bouton et saisie du motif — dans la colonne d'actions d'une ligne, après le bloc `{(r.status === 'pending' || r.status === 'rejected') && refusing !== r.id && ( … )}`, ajouter :

```tsx
                  {peutRetirer(r.status) && retrait !== r.id && (
                    <Button size="sm" variant="outline" disabled={busy === r.id}
                      onClick={() => { setRetrait(r.id); setRefusing(null); setNote('') }}>
                      <Ban className="w-4 h-4 mr-1" />Retirer l’accès
                    </Button>
                  )}
                  {retrait === r.id && (
                    <div className="space-y-2">
                      <Textarea rows={2} aria-label="Motif du retrait" placeholder="Motif du retrait (visible par l’élève)"
                        value={note} onChange={(e) => setNote(e.target.value)} />
                      <div className="flex gap-2">
                        <Button size="sm" variant="destructive" onClick={() => retirer(r)} disabled={busy === r.id || !note.trim()}>
                          {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirmer le retrait'}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRetrait(null)} disabled={busy === r.id}>Annuler</Button>
                      </div>
                    </div>
                  )}
```

- [ ] **Step 4 : Typage et lint**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/admin/InscrireQuelquUn.tsx src/components/formations/AdminEnrollmentsManager.tsx "src/app/(admin)/admin/formations/inscriptions"`
Expected: aucune sortie.

- [ ] **Step 5 : Vérifier à l'écran**

Ouvrir `/admin/formations/inscriptions` (filtre « Toutes »). Vérifier : le bouton « Inscrire quelqu'un » ouvre le formulaire ; la recherche propose des comptes après deux caractères ; « Payé hors ligne » affiche montant et mode, le montant se préremplit avec le prix de la formation ; une inscription active montre « Retirer l'accès », dont la confirmation reste inactive sans motif. Si la base locale est éteinte, le noter.

- [ ] **Step 6 : Commit**

```bash
git add src/components/admin/InscrireQuelquUn.tsx src/components/formations/AdminEnrollmentsManager.tsx "src/app/(admin)/admin/formations/inscriptions/page.tsx"
git commit -m "feat(admin): enroll someone manually and revoke access from the enrollments page"
```

---

### Task 9 : Bloc « Accès » sur la fiche utilisateur

**Files:**
- Create: `src/components/admin/AccesUtilisateur.tsx`
- Modify: `src/app/(admin)/admin/users/[id]/page.tsx`

- [ ] **Step 1 : Écrire le composant**

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { revokeEnrollment, type CompteTrouve } from '@/lib/formations/admin-actions'
import { peutRetirer } from '@/lib/formations/acces-regles'
import { InscrireQuelquUn, type FormationChoix } from '@/components/admin/InscrireQuelquUn'

export interface AccesLigne {
  id: string
  formation: string
  status: string
  note: string | null
}

const LIBELLES: Record<string, string> = {
  pending: 'Demande en attente',
  active: 'Accès ouvert',
  completed: 'Formation terminée',
  rejected: 'Demande refusée',
  revoked: 'Accès retiré',
}

/**
 * Accès aux formations en ligne d'un compte : liste, retrait d'un accès
 * ouvert, inscription manuelle à une autre formation.
 *
 * @example
 * <AccesUtilisateur compte={{ id, nom, email }} acces={acces} formations={formations} />
 */
export function AccesUtilisateur({
  compte,
  acces,
  formations,
}: {
  compte: CompteTrouve
  acces: AccesLigne[]
  formations: FormationChoix[]
}) {
  const router = useRouter()
  const [retrait, setRetrait] = useState<string | null>(null)
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const retirer = async (id: string) => {
    setOccupe(true)
    setErreur(null)
    const res = await revokeEnrollment(id, motif)
    setOccupe(false)
    if (!res.success) return setErreur(res.error || 'Retrait impossible. Réessayez.')
    setRetrait(null)
    setMotif('')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {acces.length === 0 ? (
        <p className="text-sm text-gray-500">Aucune inscription à une formation en ligne.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {acces.map((a) => (
            <li key={a.id} className="space-y-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-900">{a.formation}</span>
                  <span className="block text-xs text-gray-500">
                    {LIBELLES[a.status] ?? a.status}
                    {a.note ? ` — ${a.note}` : ''}
                  </span>
                </span>
                {peutRetirer(a.status) && retrait !== a.id && (
                  <Button size="sm" variant="outline" onClick={() => { setRetrait(a.id); setMotif('') }}>
                    <Ban className="mr-1 h-4 w-4" />
                    Retirer l’accès
                  </Button>
                )}
              </div>
              {retrait === a.id && (
                <div className="space-y-2">
                  <Textarea rows={2} aria-label="Motif du retrait" placeholder="Motif du retrait (visible par l’élève)"
                    value={motif} onChange={(e) => setMotif(e.target.value)} />
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={occupe || !motif.trim()} onClick={() => retirer(a.id)}>
                      {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmer le retrait'}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={occupe} onClick={() => setRetrait(null)}>Annuler</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <InscrireQuelquUn formations={formations} compte={compte} />
    </div>
  )
}
```

- [ ] **Step 2 : Lire les données dans la page**

Dans `src/app/(admin)/admin/users/[id]/page.tsx`, la page appelle déjà `requireAdmin()` et dispose de `createAdminClient` et de l'utilisateur chargé (variable `u`, avec `u.nom` ; repérer le champ e-mail dans `ProfilUtilisateur`, `src/lib/admin/users-data.ts:309`). Après le chargement du profil, ajouter :

```tsx
  const admin = createAdminClient()
  const [{ data: inscriptions }, { data: catalogue }] = await Promise.all([
    admin
      .from('formation_enrollments')
      .select('id, status, admin_note, formations(titre)')
      .eq('user_id', id)
      .order('requested_at', { ascending: false }),
    admin.from('formations').select('id, titre, prix_fcfa').eq('is_published', true).order('titre'),
  ])
  const acces = (inscriptions ?? []).map((i) => ({
    id: i.id as string,
    formation: (i.formations as unknown as { titre?: string } | null)?.titre ?? 'Formation supprimée',
    status: i.status as string,
    note: (i.admin_note as string | null) ?? null,
  }))
  const formationsChoix = (catalogue ?? []).map((f) => ({
    id: f.id as string,
    titre: f.titre as string,
    prix: Number(f.prix_fcfa ?? 0),
  }))
```

(`id` est le paramètre de route déjà lu par la page. Si la page crée déjà un `admin`, réutiliser le sien.)

- [ ] **Step 3 : Afficher le bloc**

Ajouter l'import :

```tsx
import { AccesUtilisateur } from '@/components/admin/AccesUtilisateur'
```

La page définit un composant de section (vers la ligne 57, `<section className="rounded-2xl border bg-white p-5 …">`) utilisé pour chaque bloc. Insérer un bloc du même type, juste avant celui des formations suivies, en reprenant exactement la façon dont les blocs voisins passent leur titre :

```tsx
<AccesUtilisateur
  compte={{ id, nom: u.nom || 'Sans nom', email: u.email ?? '' }}
  acces={acces}
  formations={formationsChoix}
/>
```

avec pour titre de section « Accès aux formations ».

- [ ] **Step 4 : Typage et lint**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/admin/AccesUtilisateur.tsx "src/app/(admin)/admin/users/[id]/page.tsx"`
Expected: aucune sortie. Si `u.email` n'existe pas sous ce nom, utiliser le champ e-mail réel de `ProfilUtilisateur`.

- [ ] **Step 5 : Vérifier à l'écran**

Ouvrir la fiche d'un utilisateur : le bloc « Accès aux formations » liste ses inscriptions avec leur état ; « Retirer l'accès » n'apparaît que sur un accès ouvert ; « Inscrire quelqu'un » n'affiche pas la recherche (personne déjà choisie). Si la base locale est éteinte, le noter.

- [ ] **Step 6 : Commit**

```bash
git add src/components/admin/AccesUtilisateur.tsx "src/app/(admin)/admin/users/[id]/page.tsx"
git commit -m "feat(admin): manage course access from the user page"
```

---

### Task 10 : Vérification d'ensemble et livraison

- [ ] **Step 1 : Suite complète**

Run: `npx vitest run 2>&1 | tail -5`
Expected: tous les fichiers passent, dont `paiements-regles`, `paiements-actions-regles` et `acces-regles`.

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src`
Expected: aucune erreur.

- [ ] **Step 2 : Relire la spécification**

Ouvrir `docs/superpowers/specs/2026-11-29-admin-paiements-acces-design.md` et pointer, pour chaque action (revérifier, régulariser, classer, rembourser, inscrire, retirer), l'écran et la fonction qui la réalisent. Vérifier qu'aucun texte d'interface ne nomme le prestataire de paiement :

Run: `grep -rniE "ebilling|e-billing|billing ?easy" src/components src/app | grep -v "@/lib/ebilling"`
Expected: aucune ligne.

- [ ] **Step 3 : Pousser et ouvrir la PR**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feature/admin-paiements-acces
gh pr create --repo FranckSowax/studiaacademy --base main --head feature/admin-paiements-acces --title "feat(admin): gestion des paiements, des inscriptions et des accès"
```

Description en français : Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Dans « Risques », écrire en premier : **la migration `20261214120000_admin_paiements_acces.sql` doit être appliquée avant la fusion**, sinon la page Paiements et le retrait d'accès échouent. Y lister aussi ce qui n'a pas pu être vérifié à l'écran.

- [ ] **Step 4 : Ne pas fusionner**

La fusion déclenche le déploiement : attendre que le propriétaire confirme avoir appliqué la migration et donne son accord.

---

## Couverture de la spécification

| Exigence | Tâche |
|---|---|
| Page Paiements : liste unique, totaux, filtres, tri, pagination | 2, 4, 7 |
| Revérifier | 5, 7 |
| Régulariser (les trois types de dossier), message WhatsApp | 1, 5, 7 |
| Classer sans suite | 1, 5, 7 |
| Marquer remboursé et retirer l'accès lié | 1, 5, 7 |
| Statut `revoked` : pas d'accès, place libérée, nouvelle demande possible, motif visible | 1, 3 |
| Inscrire quelqu'un (comptes existants, offert / hors ligne, places, WhatsApp) | 3, 6, 8 |
| Retirer un accès, motif obligatoire, sans message | 3, 6, 8, 9 |
| Bloc « Accès » de la fiche utilisateur | 9 |
| Entrée « Paiements » dans la barre latérale | 7 |
| Réservé aux admins, auteur et date enregistrés | 1, 5, 6 |
| Effet unique en cas de double clic | 1 (`where statut = …`), 6 (`.eq('status', …)`) |
| Messages d'erreur (portail muet, déjà traité, WhatsApp non parti) | 5, 6, 8 |
