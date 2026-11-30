# Offrir une formation : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un bouton « Offrir cette formation » sur les fiches payantes : l'acheteur saisit de 1 à 10 bénéficiaires, paie le total en Mobile Money, et chaque bénéficiaire reçoit par e-mail et WhatsApp un lien personnel pour activer son cadeau.

**Architecture:** Deux tables (`cadeaux`, `cadeaux_beneficiaires`). Le paiement est une ligne du registre existant `paiements_mobile_money` avec une nouvelle cible `cadeau` : contrôle du montant, réconciliation et page Paiements en découlent. Les messages partent du crochet « après confirmation » du paiement. Le lien porte un jeton dont la base ne garde que l'empreinte ; l'activation réclame le bénéficiaire par une mise à jour conditionnelle, puis crée l'inscription ou la réservation.

**Tech Stack:** Next.js 16 (App Router), Supabase/Postgres, TypeScript strict, Vitest 3, Zod 4, Tailwind.

**Spécification :** `docs/superpowers/specs/2026-11-30-offrir-formation-design.md` — la lire en entier avant de commencer.

---

## À savoir avant de commencer

- **Dépôt** `/Users/user/Downloads/studiaacademy-main`, branche `feature/offrir-formation` (déjà créée). Pas d'`origin` : pousser par `git push https://github.com/FranckSowax/studiaacademy.git <branche>`. Ne jamais fusionner : la fusion déploie en production. La migration est appliquée à la main par le propriétaire avant la fusion.
- **Commandes** : `npx vitest run <chemin>`, `npx tsc --noEmit -p .` (ignorer `.next/`), `npx eslint <chemins>`.
- **Style** : guillemets simples, sans point-virgule ; textes et commentaires en français ; JSDoc avec `@example` sur les exports publics ; `// WHY:` pour les choix non évidents. Pas d'appel impur (`Date.now()`, `new Date()` sans argument) dans le corps d'un composant.
- **Vocabulaire** : ne jamais nommer le prestataire de paiement dans l'interface ; écrire « Mobile Money ».
- **Pas de base locale** : rien ne se vérifie à l'écran ni contre Postgres sur ce poste. Le dire dans le compte rendu.
- **Commits** : Conventional Commits en anglais, terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

**Existant à connaître**

- **Paiement** — `src/lib/ebilling/flux.ts` : `Depot` (dont `montantAttendu`, `apresConfirmation`, `retour`), `lancerLigne`, `verifierLigne`, `reconcilierDepot`. `src/lib/ebilling/paiement-cible.ts` : `depotInscriptions` (table `paiements_mobile_money`), type `CibleType`, `startTargetPayment(...)`. `src/lib/ebilling/client.ts` : `cheminPortail(reference)`, `isPaiementIntegreDisponible()`. `src/lib/ebilling/rules.ts` : `isAmountPayable`, `MONTANT_MIN`, `MONTANT_MAX`.
- **Fonctions SQL existantes** : `confirmer_paiement_mobile_money` (`supabase/migrations/20261212120000_paiements_mobile_money.sql`), `admin_regulariser_paiement` et `admin_rembourser_paiement` (`supabase/migrations/20261214120000_admin_paiements_acces.sql`). Toutes trois distinguent la cible par `if v_type = 'formation_enrollment' … else …` : une cible inconnue tombe aujourd'hui dans la branche « réservation ».
- **Places d'un événement** : fonctions `reserve_presentiel_seat(p_session_id uuid) returns boolean` (vrai si une place a été prise) et `release_presentiel_seat(p_session_id uuid)`, créées hors du dossier de migrations. Voir leur usage dans `src/app/api/evenements/inscription/route.ts`.
- **Inscription en ligne** : `src/app/api/formations/inscription/route.ts` (contrôles, places limitées avec `STATUTS_AVEC_PLACE`, `etatPlaces`, `MESSAGE_COMPLET`, `estErreurComplet`) ; règles d'accès `src/lib/formations/acces-regles.ts` (`aAcces`).
- **Réservation d'événement** : `src/app/api/evenements/inscription/route.ts` (une réservation active par numéro et par événement ; colonnes `session_id, user_id, prenom, nom, email, phone, status, payment_method, payment_amount_fcfa, payment_reference, decided_at`).
- **Envois** : `sendEmail({ to, subject, text, html? })` et `isEmailConfigured()` (`src/lib/email/send.ts`) ; `sendWhatsApp(phone, message)`, `normalizePhone`, `isValidPhone` (`src/lib/whatsapp`). Tous deux rendent un booléen et ne lèvent pas.
- **Limite de fréquence** : `consumeRateLimit(cle, regle)`, `clientIpFrom(headers)`, `RATE_LIMITS` (`src/lib/security/rate-limit.ts`).
- **Admin** : `requireAdmin()` (`src/lib/auth/require-admin.ts`) ; page Paiements `src/lib/admin/paiements.ts` + `paiements-regles.ts` (`TypePaiement`, `TYPE_LABELS`) ; barre latérale `src/components/layout/admin-sidebar.tsx`.
- **Fiches publiques** : `src/app/formations/en-ligne/[slug]/page.tsx` (rend `EnrollCTA`), `src/components/formations/SessionCard.tsx` (événements), `src/components/paiement/VerificationPaiement.tsx` (page de retour après paiement).

## Fichiers

| Fichier | Action |
|---|---|
| `supabase/migrations/20261217120000_cadeaux.sql` | créer |
| `src/lib/cadeaux/regles.ts` (+ test) | créer |
| `src/lib/cadeaux/jeton.ts` (+ test) | créer |
| `src/lib/cadeaux/messages.ts` (+ test) | créer |
| `src/lib/cadeaux/commande.ts` | créer |
| `src/lib/cadeaux/envoi.ts` | créer |
| `src/lib/cadeaux/activation.ts`, `activation-actions.ts` | créer |
| `src/lib/cadeaux/admin.ts`, `admin-actions.ts` | créer |
| `src/lib/ebilling/flux.ts`, `paiement-cible.ts` | modifier |
| `src/lib/admin/paiements.ts`, `paiements-regles.ts`, `paiements-actions.ts` | modifier |
| `src/app/api/cadeaux/route.ts` | créer |
| `src/app/cadeau/[jeton]/page.tsx` | créer |
| `src/app/(admin)/admin/cadeaux/page.tsx` | créer |
| `src/components/cadeaux/OffrirFormation.tsx`, `ActiverCadeau.tsx`, `AdminCadeaux.tsx` | créer |
| `src/app/formations/en-ligne/[slug]/page.tsx`, `src/components/formations/SessionCard.tsx` | modifier |
| `src/components/paiement/VerificationPaiement.tsx` | modifier |
| `src/components/layout/admin-sidebar.tsx` | modifier |

---

### Task 1 : Migration

**Files:**
- Create: `supabase/migrations/20261217120000_cadeaux.sql`

- [ ] **Step 1 : Tables et fonctions nouvelles**

Commencer le fichier par :

```sql
-- ============================================================
-- Studia Academy — offrir une formation
--
-- 1. cadeaux, cadeaux_beneficiaires : un achat et ses bénéficiaires.
--    Écrites et lues par le serveur seul (service_role).
-- 2. paiements_mobile_money accepte la cible « cadeau ».
-- 3. retenir_places_cadeau / annuler_cadeau : places d'un événement retenues
--    à la commande, libérées si le paiement n'aboutit pas.
-- 4. Les trois fonctions de paiement existantes apprennent la cible « cadeau ».
--
-- Idempotent. Aucune donnée existante n'est modifiée ni supprimée.
-- Prérequis : 20261214120000_admin_paiements_acces.sql.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Tables
-- ------------------------------------------------------------
create table if not exists public.cadeaux (
  id                uuid primary key default gen_random_uuid(),
  cible_type        text not null check (cible_type in ('formation', 'evenement')),
  formation_id      uuid,
  session_id        uuid,
  acheteur_nom      text not null check (char_length(btrim(acheteur_nom)) between 1 and 120),
  acheteur_phone    text not null,
  acheteur_email    text,
  message           text check (message is null or char_length(message) <= 500),
  -- Figés à la commande, en FCFA entiers.
  prix_unitaire     integer not null check (prix_unitaire > 0),
  nb_beneficiaires  integer not null check (nb_beneficiaires between 1 and 10),
  montant           integer not null check (montant > 0),
  statut            text not null default 'en_attente_paiement'
    check (statut in ('en_attente_paiement', 'paye', 'annule')),
  -- Bilan hebdomadaire envoyé à l'acheteur (tâche 8 bis).
  paye_le           timestamptz,
  dernier_bilan_le  timestamptz,
  bilans_clos       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((cible_type = 'formation' and formation_id is not null and session_id is null)
      or (cible_type = 'evenement' and session_id is not null and formation_id is null))
);

create index if not exists cadeaux_statut_idx on public.cadeaux (statut, created_at desc);

create table if not exists public.cadeaux_beneficiaires (
  id                uuid primary key default gen_random_uuid(),
  cadeau_id         uuid not null references public.cadeaux (id) on delete cascade,
  prenom            text not null check (char_length(btrim(prenom)) between 1 and 60),
  nom               text not null check (char_length(btrim(nom)) between 1 and 60),
  email             text,
  phone             text,
  -- Empreinte SHA-256 du jeton du lien ; le jeton lui-même n'est jamais stocké.
  jeton_hash        text unique check (jeton_hash is null or jeton_hash ~ '^[a-f0-9]{64}$'),
  statut            text not null default 'en_attente'
    check (statut in ('en_attente', 'envoye', 'active', 'annule')),
  email_envoye      boolean,
  whatsapp_envoye   boolean,
  envoye_le         timestamptz,
  active_le         timestamptz,
  active_par        uuid references auth.users (id) on delete set null,
  enrollment_id     uuid,
  reservation_id    uuid,
  created_at        timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create index if not exists cadeaux_beneficiaires_cadeau_idx on public.cadeaux_beneficiaires (cadeau_id);

alter table public.cadeaux enable row level security;
alter table public.cadeaux_beneficiaires enable row level security;
revoke all on public.cadeaux from anon, authenticated;
revoke all on public.cadeaux_beneficiaires from anon, authenticated;

drop trigger if exists cadeaux_updated_at on public.cadeaux;
create trigger cadeaux_updated_at
  before update on public.cadeaux
  for each row execute function public.update_updated_at_column();

-- ------------------------------------------------------------
-- 2. Le registre des paiements accepte la cible « cadeau »
-- ------------------------------------------------------------
alter table public.paiements_mobile_money
  drop constraint if exists paiements_mobile_money_cible_type_check;
alter table public.paiements_mobile_money
  add constraint paiements_mobile_money_cible_type_check
  check (cible_type in ('formation_enrollment', 'presentiel_reservation', 'cadeau'));

-- ------------------------------------------------------------
-- 3. Places d'un événement offert
-- ------------------------------------------------------------
-- Retient p_nb places, ou aucune : si une seule manque, celles déjà prises
-- sont rendues et la fonction répond false.
create or replace function public.retenir_places_cadeau(p_session_id uuid, p_nb integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prises integer := 0;
begin
  if p_nb is null or p_nb < 1 or p_nb > 10 then return false; end if;
  for i in 1..p_nb loop
    if public.reserve_presentiel_seat(p_session_id) is not true then
      for j in 1..v_prises loop
        perform public.release_presentiel_seat(p_session_id);
      end loop;
      return false;
    end if;
    v_prises := v_prises + 1;
  end loop;
  return true;
end;
$$;

revoke all on function public.retenir_places_cadeau(uuid, integer) from public, anon, authenticated;
grant execute on function public.retenir_places_cadeau(uuid, integer) to service_role;

-- Annule un cadeau encore impayé : ses bénéficiaires sont annulés et, pour un
-- événement, ses places sont rendues. Sans effet s'il est déjà payé ou annulé.
-- Retour : true si le cadeau vient d'être annulé.
create or replace function public.annuler_cadeau(p_cadeau_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_session uuid;
  v_nb integer;
begin
  update public.cadeaux
  set statut = 'annule'
  where id = p_cadeau_id and statut = 'en_attente_paiement'
  returning cible_type, session_id, nb_beneficiaires into v_type, v_session, v_nb;
  if v_type is null then return false; end if;

  update public.cadeaux_beneficiaires set statut = 'annule'
  where cadeau_id = p_cadeau_id and statut in ('en_attente', 'envoye');

  if v_type = 'evenement' then
    for i in 1..v_nb loop
      perform public.release_presentiel_seat(v_session);
    end loop;
  end if;
  return true;
end;
$$;

revoke all on function public.annuler_cadeau(uuid) from public, anon, authenticated;
grant execute on function public.annuler_cadeau(uuid) to service_role;
```

Vérifier dans `supabase/migrations/20261212120000_paiements_mobile_money.sql` le nom réel de la contrainte sur `cible_type` : elle est écrite en ligne dans le `create table`, Postgres la nomme donc `paiements_mobile_money_cible_type_check`. Si un autre nom apparaît, l'utiliser.

- [ ] **Step 2 : Apprendre la cible « cadeau » aux trois fonctions existantes**

Ajouter à la suite, dans le même fichier, une redéfinition (`create or replace function`) de chacune des trois fonctions. **Copier son corps actuel tel quel** depuis le fichier indiqué, sans rien reformuler, puis y insérer la branche décrite. Garder signatures, `security definer`, `set search_path`, et recopier les `revoke` / `grant` qui suivent chaque fonction.

**a) `confirmer_paiement_mobile_money`** (depuis `20261212120000_paiements_mobile_money.sql`). La structure `if v_type = 'formation_enrollment' then … else … end if;` devient `if … then … elsif v_type = 'cadeau' then … else … end if;` avec, pour la nouvelle branche :

```sql
  elsif v_type = 'cadeau' then
    update public.cadeaux
    set statut = 'paye'
    where id = v_cible and statut = 'en_attente_paiement'
    returning id into v_ouvert;
    if v_ouvert is null then
      select statut into v_statut from public.cadeaux where id = v_cible;
    end if;
```

Le bloc final existant (`if v_ouvert is null then … a_regulariser …`) s'applique alors aussi au cadeau : un paiement arrivé après l'annulation est signalé « à régulariser ». Ne pas le modifier.

**b) `admin_regulariser_paiement`** (depuis `20261214120000_admin_paiements_acces.sql`). Dans la partie « inscription » (après `if not p_ouvrir then return 'ok'; end if;`), insérer avant `if v_type = 'formation_enrollment' then` :

```sql
  if v_type = 'cadeau' then
    select statut into v_statut from public.cadeaux where id = v_cible;
    if v_statut is null then raise exception 'CIBLE_INTROUVABLE'; end if;
    -- Un cadeau annulé a rendu ses places : il ne se rouvre pas d'ici.
    if v_statut = 'annule' then raise exception 'CADEAU_ANNULE'; end if;
    update public.cadeaux set statut = 'paye' where id = v_cible and statut = 'en_attente_paiement';
    return 'ok';
  end if;
```

**c) `admin_rembourser_paiement`** (même fichier). Dans la partie « inscription », après le calcul de `v_autre` et le `if v_sans_acces or v_autre then return 'ok_sans_retrait'; end if;`, insérer avant `if v_type = 'formation_enrollment' then` :

```sql
  if v_type = 'cadeau' then
    -- Les liens non activés sont désactivés ; les cadeaux déjà activés ne sont
    -- pas retirés d'office : leur nombre est noté pour que l'équipe décide.
    declare
      v_annules integer;
      v_actives integer;
      v_evenement uuid;
    begin
      with maj as (
        update public.cadeaux_beneficiaires set statut = 'annule'
        where cadeau_id = v_cible and statut in ('en_attente', 'envoye')
        returning 1
      )
      select count(*) into v_annules from maj;
      select count(*) into v_actives from public.cadeaux_beneficiaires
      where cadeau_id = v_cible and statut = 'active';
      select session_id into v_evenement from public.cadeaux
      where id = v_cible and cible_type = 'evenement';
      if v_evenement is not null then
        for i in 1..v_annules loop
          perform public.release_presentiel_seat(v_evenement);
        end loop;
      end if;
      update public.paiements_mobile_money
      set notes = concat_ws(E'\n', notes,
        v_annules || ' lien(s) désactivé(s), ' || v_actives || ' cadeau(x) déjà activé(s) à traiter')
      where id = p_paiement_id;
    end;
    return 'ok';
  end if;
```

- [ ] **Step 3 : Relecture**

Pas de base locale : relire le fichier en entier. Vérifier que chaque fonction recopiée est identique à l'originale hors de la branche ajoutée (`diff` mental section par section), que chaque `create or replace` est suivi de ses `revoke` / `grant`, et que les variables utilisées dans les branches (`v_ouvert`, `v_statut`, `v_sans_acces`, `v_autre`) existent bien dans le `declare` de la fonction concernée.

- [ ] **Step 4 : Commit**

```bash
git add supabase/migrations/20261217120000_cadeaux.sql
git commit -m "feat(cadeaux): add gift tables and teach the payment functions the gift target"
```

---

### Task 2 : Règles pures, jeton, messages

**Files:**
- Create: `src/lib/cadeaux/regles.ts`, `regles.test.ts`, `jeton.ts`, `jeton.test.ts`, `messages.ts`, `messages.test.ts`

- [ ] **Step 1 : Tests**

`src/lib/cadeaux/regles.test.ts` :

```ts
import { describe, expect, it } from 'vitest'
import { BENEFICIAIRES_MAX, CommandeCadeauSchema, etatLien, totalCadeau, verifierCommande } from './regles'

const beneficiaire = (over: Record<string, unknown> = {}) => ({
  prenom: 'Awa',
  nom: 'Ndong',
  email: 'awa@exemple.test',
  phone: '+24177123456',
  ...over,
})
const commande = (over: Record<string, unknown> = {}) => ({
  cible: { type: 'formation', id: '11111111-1111-4111-8111-111111111111' },
  acheteur: { nom: 'Jean Client', phone: '+24166000000', email: 'jean@exemple.test' },
  beneficiaires: [beneficiaire()],
  message: 'Bon anniversaire !',
  ...over,
})

describe('saisie d’un cadeau', () => {
  it('accepte une commande complète', () => {
    expect(CommandeCadeauSchema.safeParse(commande()).success).toBe(true)
  })
  it('refuse tout champ de prix ou de montant', () => {
    expect(CommandeCadeauSchema.safeParse(commande({ montant: 100 })).success).toBe(false)
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: [beneficiaire({ prix: 1 })] })).success).toBe(false)
  })
  it(`de 1 à ${BENEFICIAIRES_MAX} bénéficiaires`, () => {
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: [] })).success).toBe(false)
    const trop = Array.from({ length: BENEFICIAIRES_MAX + 1 }, (_, i) => beneficiaire({ email: `p${i}@exemple.test`, phone: undefined }))
    expect(CommandeCadeauSchema.safeParse(commande({ beneficiaires: trop })).success).toBe(false)
  })
  it('mot personnel limité à 500 caractères', () => {
    expect(CommandeCadeauSchema.safeParse(commande({ message: 'x'.repeat(501) })).success).toBe(false)
  })
})

describe('contrôles de la commande', () => {
  const lire = (c: Record<string, unknown>) => CommandeCadeauSchema.parse(c)

  it('chaque bénéficiaire a un e-mail ou un numéro', () => {
    const r = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ email: undefined, phone: undefined })] })))
    expect(r).toEqual({ ok: false, error: 'Indiquez un e-mail ou un numéro WhatsApp pour chaque bénéficiaire.' })
  })
  it('numéros normalisés ; un numéro invalide est refusé', () => {
    const ok = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ phone: '077 12 34 56', email: undefined })] })))
    expect(ok.ok && ok.beneficiaires[0].phone).toBe('24177123456')
    const ko = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ phone: '123', email: undefined })] })))
    expect(ko.ok).toBe(false)
  })
  it('pas deux fois le même e-mail ni le même numéro', () => {
    const memeEmail = verifierCommande(
      lire(commande({ beneficiaires: [beneficiaire({ phone: undefined }), beneficiaire({ email: 'AWA@exemple.test', phone: undefined, prenom: 'Bis' })] })),
    )
    expect(memeEmail).toEqual({ ok: false, error: 'Deux bénéficiaires ont les mêmes coordonnées.' })
    const memeNumero = verifierCommande(
      lire(commande({ beneficiaires: [beneficiaire({ email: undefined }), beneficiaire({ email: undefined, phone: '077123456', prenom: 'Bis' })] })),
    )
    expect(memeNumero.ok).toBe(false)
  })
  it('e-mails mis en minuscules, textes nettoyés', () => {
    const r = verifierCommande(lire(commande({ beneficiaires: [beneficiaire({ email: ' Awa@Exemple.test ', prenom: '  Awa ' })] })))
    expect(r.ok && r.beneficiaires[0]).toMatchObject({ email: 'awa@exemple.test', prenom: 'Awa' })
  })
})

describe('total', () => {
  it('prix × nombre, dans les bornes du Mobile Money', () => {
    expect(totalCadeau(95_000, 5)).toEqual({ ok: true, montant: 475_000 })
  })
  it('au-delà de 500 000 FCFA : dit combien de bénéficiaires au plus', () => {
    expect(totalCadeau(95_000, 6)).toEqual({
      ok: false,
      error: 'Le Mobile Money accepte jusqu’à 500 000 FCFA par paiement : 5 bénéficiaires au plus pour cette formation.',
    })
  })
  it('prix nul ou non entier : refusé', () => {
    expect(totalCadeau(0, 1).ok).toBe(false)
    expect(totalCadeau(1000.5, 1).ok).toBe(false)
  })
})

describe('état d’un lien', () => {
  const base = { statut: 'envoye', cadeauStatut: 'paye', dateEvenement: null } as const
  it('activable quand le cadeau est payé et le lien envoyé', () => {
    expect(etatLien(base, '2026-12-01')).toBe('activable')
  })
  it('déjà activé, annulé, ou cadeau non payé', () => {
    expect(etatLien({ ...base, statut: 'active' }, '2026-12-01')).toBe('deja_active')
    expect(etatLien({ ...base, statut: 'annule' }, '2026-12-01')).toBe('indisponible')
    expect(etatLien({ ...base, cadeauStatut: 'en_attente_paiement' }, '2026-12-01')).toBe('indisponible')
    expect(etatLien({ ...base, cadeauStatut: 'annule' }, '2026-12-01')).toBe('indisponible')
  })
  it('événement passé : expiré ; le jour même reste activable', () => {
    expect(etatLien({ ...base, dateEvenement: '2026-11-30' }, '2026-12-01')).toBe('expire')
    expect(etatLien({ ...base, dateEvenement: '2026-12-01' }, '2026-12-01')).toBe('activable')
  })
})
```

`src/lib/cadeaux/jeton.test.ts` :

```ts
import { describe, expect, it } from 'vitest'
import { JETON_RE, empreinteJeton, nouveauJeton } from './jeton'

describe('jeton d’un cadeau', () => {
  it('64 caractères hexadécimaux, différent à chaque tirage', () => {
    const a = nouveauJeton()
    expect(JETON_RE.test(a.jeton)).toBe(true)
    expect(nouveauJeton().jeton).not.toBe(a.jeton)
  })
  it('l’empreinte est celle du jeton, et n’est pas le jeton', () => {
    const { jeton, empreinte } = nouveauJeton()
    expect(empreinte).toBe(empreinteJeton(jeton))
    expect(empreinte).not.toBe(jeton)
    expect(empreinte).toMatch(/^[a-f0-9]{64}$/)
  })
  it('un jeton mal formé n’a pas d’empreinte', () => {
    expect(empreinteJeton('../../etc')).toBeNull()
    expect(empreinteJeton('')).toBeNull()
  })
})
```

`src/lib/cadeaux/messages.test.ts` :

```ts
import { describe, expect, it } from 'vitest'
import { messageAcheteur, messageBeneficiaire } from './messages'

const CADEAU = { titre: 'Excel pour les pros', acheteur: 'Jean Client', message: 'Bon anniversaire <b>Awa</b> !', evenement: null }
const LIEN = 'https://www.studia.academy/cadeau/' + 'a'.repeat(64)

describe('message au bénéficiaire', () => {
  it('dit qui offre quoi, reprend le mot personnel et le lien', () => {
    const m = messageBeneficiaire({ ...CADEAU, prenom: 'Awa', lien: LIEN })
    expect(m.sujet).toBe('Jean Client vous offre une formation Studia Academy')
    for (const texte of [m.texte, m.whatsapp]) {
      expect(texte).toContain('Awa')
      expect(texte).toContain('Excel pour les pros')
      expect(texte).toContain('Bon anniversaire <b>Awa</b> !')
      expect(texte).toContain(LIEN)
    }
  })
  it('le mot personnel est échappé dans la version HTML', () => {
    const m = messageBeneficiaire({ ...CADEAU, prenom: 'Awa', lien: LIEN })
    expect(m.html).toContain('Bon anniversaire &lt;b&gt;Awa&lt;/b&gt; !')
    expect(m.html).not.toContain('<b>Awa</b>')
  })
  it('sans mot personnel : aucune ligne vide à sa place ; événement : la date est rappelée', () => {
    const m = messageBeneficiaire({ ...CADEAU, message: null, evenement: 'samedi 6 décembre 2026, Libreville', prenom: 'Awa', lien: LIEN })
    expect(m.texte).toContain('samedi 6 décembre 2026, Libreville')
    expect(m.texte).not.toMatch(/\n{3,}/)
  })
})

describe('récapitulatif à l’acheteur', () => {
  it('liste les bénéficiaires et le total', () => {
    const m = messageAcheteur({ titre: 'Excel pour les pros', acheteur: 'Jean Client', montant: 190_000, beneficiaires: ['Awa Ndong', 'Paul Obiang'] })
    expect(m.sujet).toBe('Votre cadeau est envoyé')
    expect(m.texte).toContain('Awa Ndong')
    expect(m.texte).toContain('Paul Obiang')
    expect(m.texte).toMatch(/190[\s  ]000 FCFA/)
  })
})
```

- [ ] **Step 2 : Lancer, tout doit échouer**

Run: `npx vitest run src/lib/cadeaux`
Expected: FAIL — modules introuvables.

- [ ] **Step 3 : `regles.ts`**

```ts
// ============================================
// Offrir une formation — règles pures (sans E/S)
// ============================================
// Saisie d'une commande, contrôles, total, état d'un lien.

import { z } from 'zod'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { MONTANT_MAX, isAmountPayable } from '@/lib/ebilling/rules'

export const BENEFICIAIRES_MAX = 10
export const MESSAGE_MAX = 500

const texte = (max: number) => z.string().trim().min(1).max(max)
const optionnel = (max: number) => z.string().trim().max(max).optional()

/**
 * Corps accepté par la commande d'un cadeau.
 * WHY: `strictObject` partout — aucun champ de prix ou de montant n'est
 * accepté, le serveur relit le prix en base.
 */
export const CommandeCadeauSchema = z.strictObject({
  cible: z.strictObject({ type: z.enum(['formation', 'evenement']), id: z.uuid() }),
  acheteur: z.strictObject({ nom: texte(120), phone: texte(30), email: optionnel(200) }),
  beneficiaires: z
    .array(z.strictObject({ prenom: texte(60), nom: texte(60), email: optionnel(200), phone: optionnel(30) }))
    .min(1)
    .max(BENEFICIAIRES_MAX),
  message: optionnel(MESSAGE_MAX),
})
export type CommandeCadeau = z.infer<typeof CommandeCadeauSchema>

export interface BeneficiaireValide {
  prenom: string
  nom: string
  email: string | null
  phone: string | null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Contrôles qui dépassent la forme : moyen de contact, numéros valides,
 * doublons. Retourne les coordonnées nettoyées (e-mail en minuscules, numéro
 * normalisé).
 *
 * @example
 * const r = verifierCommande(CommandeCadeauSchema.parse(corps))
 * if (!r.ok) return refuse(r.error)
 */
export function verifierCommande(
  commande: CommandeCadeau,
):
  | { ok: true; acheteur: { nom: string; phone: string; email: string | null }; beneficiaires: BeneficiaireValide[] }
  | { ok: false; error: string } {
  const acheteurPhone = normalizePhone(commande.acheteur.phone)
  if (!isValidPhone(acheteurPhone)) return { ok: false, error: 'Votre numéro WhatsApp est invalide.' }
  const acheteurEmail = commande.acheteur.email?.toLowerCase() || null
  if (acheteurEmail && !EMAIL.test(acheteurEmail)) return { ok: false, error: 'Votre adresse e-mail est invalide.' }

  const beneficiaires: BeneficiaireValide[] = []
  const vus = new Set<string>()
  for (const b of commande.beneficiaires) {
    const email = b.email?.toLowerCase() || null
    const phone = b.phone ? normalizePhone(b.phone) : null
    if (!email && !phone) return { ok: false, error: 'Indiquez un e-mail ou un numéro WhatsApp pour chaque bénéficiaire.' }
    if (email && !EMAIL.test(email)) return { ok: false, error: `L’adresse e-mail de ${b.prenom} est invalide.` }
    if (phone && !isValidPhone(phone)) return { ok: false, error: `Le numéro WhatsApp de ${b.prenom} est invalide.` }
    for (const cle of [email, phone]) {
      if (!cle) continue
      if (vus.has(cle)) return { ok: false, error: 'Deux bénéficiaires ont les mêmes coordonnées.' }
      vus.add(cle)
    }
    beneficiaires.push({ prenom: b.prenom, nom: b.nom, email, phone })
  }
  return { ok: true, acheteur: { nom: commande.acheteur.nom, phone: acheteurPhone, email: acheteurEmail }, beneficiaires }
}

/**
 * Total d'un cadeau, ou pourquoi il ne peut pas être payé.
 *
 * @example
 * totalCadeau(95_000, 5) // { ok: true, montant: 475000 }
 */
export function totalCadeau(prix: number, nb: number): { ok: true; montant: number } | { ok: false; error: string } {
  if (!Number.isInteger(prix) || prix <= 0 || !Number.isInteger(nb) || nb < 1) {
    return { ok: false, error: 'Cette formation ne peut pas être offerte en ligne.' }
  }
  const montant = prix * nb
  if (isAmountPayable(montant)) return { ok: true, montant }
  const max = Math.floor(MONTANT_MAX / prix)
  return {
    ok: false,
    error:
      max >= 1
        ? `Le Mobile Money accepte jusqu’à 500 000 FCFA par paiement : ${max} bénéficiaire${max > 1 ? 's' : ''} au plus pour cette formation.`
        : 'Le prix de cette formation dépasse ce que le Mobile Money accepte en un paiement.',
  }
}

export type StatutBeneficiaire = 'en_attente' | 'envoye' | 'active' | 'annule'
export type StatutCadeau = 'en_attente_paiement' | 'paye' | 'annule'
export type EtatLien = 'activable' | 'deja_active' | 'expire' | 'indisponible'

/**
 * Ce que le lien d'un bénéficiaire permet aujourd'hui.
 * WHY: `indisponible` répond comme une page introuvable — un lien désactivé
 * ne dit rien de ce qu'il était.
 */
export function etatLien(
  lien: { statut: StatutBeneficiaire; cadeauStatut: StatutCadeau; dateEvenement: string | null },
  aujourdhui: string,
): EtatLien {
  if (lien.statut === 'active') return 'deja_active'
  if (lien.statut !== 'envoye' || lien.cadeauStatut !== 'paye') return 'indisponible'
  if (lien.dateEvenement && lien.dateEvenement.slice(0, 10) < aujourdhui) return 'expire'
  return 'activable'
}
```

Vérifier que `z.uuid()` existe dans la version de Zod du dépôt (`^4.x`) ; sinon `z.string().uuid()`. Vérifier que `normalizePhone('077 12 34 56')` rend bien `24177123456` et `normalizePhone('+24177123456')` de même : si le format rendu diffère, adapter la valeur attendue du test, pas la fonction.

- [ ] **Step 4 : `jeton.ts`**

```ts
// ============================================
// Jeton du lien d'un cadeau — serveur uniquement
// ============================================

import { createHash, randomBytes } from 'node:crypto'

export const JETON_RE = /^[a-f0-9]{64}$/

/**
 * Empreinte d'un jeton, ou null s'il est mal formé.
 * WHY: la base ne garde que l'empreinte — une lecture de la table ne donne
 * aucun lien utilisable.
 */
export function empreinteJeton(jeton: string): string | null {
  return JETON_RE.test(jeton) ? createHash('sha256').update(jeton).digest('hex') : null
}

/**
 * Nouveau jeton (32 octets aléatoires) et son empreinte.
 *
 * @example
 * const { jeton, empreinte } = nouveauJeton() // jeton → lien, empreinte → base
 */
export function nouveauJeton(): { jeton: string; empreinte: string } {
  const jeton = randomBytes(32).toString('hex')
  return { jeton, empreinte: createHash('sha256').update(jeton).digest('hex') }
}
```

- [ ] **Step 5 : `messages.ts`**

```ts
// ============================================
// Offrir une formation — contenu des messages (règles pures)
// ============================================

const echapper = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`

export interface ContenuMessage {
  sujet: string
  /** Version texte de l'e-mail. */
  texte: string
  /** Version HTML de l'e-mail : toute valeur saisie y est échappée. */
  html: string
  whatsapp: string
}

/**
 * Message envoyé à un bénéficiaire.
 * WHY: le mot personnel est saisi par un inconnu — il est repris comme du
 * texte, échappé dans le HTML, jamais interprété.
 *
 * @example
 * messageBeneficiaire({ prenom: 'Awa', acheteur: 'Jean', titre: 'Excel', message: null, evenement: null, lien })
 */
export function messageBeneficiaire(p: {
  prenom: string
  acheteur: string
  titre: string
  message: string | null
  /** Date et lieu, pour un événement ; null pour une formation en ligne. */
  evenement: string | null
  lien: string
}): ContenuMessage {
  const lignes = [
    `Bonjour ${p.prenom},`,
    `${p.acheteur} vous offre la formation « ${p.titre} » chez Studia Academy.`,
    p.evenement ? `Rendez-vous : ${p.evenement}.` : null,
    p.message ? `Son mot pour vous : ${p.message}` : null,
    `Activez votre cadeau ici : ${p.lien}`,
    '— Studia Academy',
  ].filter((l): l is string => l !== null)
  const texte = lignes.join('\n\n')
  const html = lignes
    .map((l) => `<p>${echapper(l).replace(echapper(p.lien), `<a href="${echapper(p.lien)}">${echapper(p.lien)}</a>`)}</p>`)
    .join('')
  return { sujet: `${p.acheteur} vous offre une formation Studia Academy`, texte, html, whatsapp: `🎁 ${texte}` }
}

/** Récapitulatif envoyé à l'acheteur une fois les cadeaux partis. */
export function messageAcheteur(p: { acheteur: string; titre: string; montant: number; beneficiaires: string[] }): ContenuMessage {
  const lignes = [
    `Bonjour ${p.acheteur},`,
    `Votre paiement de ${fcfa(p.montant)} est confirmé. La formation « ${p.titre} » a été offerte à :`,
    p.beneficiaires.map((b) => `• ${b}`).join('\n'),
    'Chacun a reçu son lien pour activer son cadeau. Merci !',
    '— Studia Academy',
  ]
  const texte = lignes.join('\n\n')
  return {
    sujet: 'Votre cadeau est envoyé',
    texte,
    html: lignes.map((l) => `<p>${echapper(l).replace(/\n/g, '<br>')}</p>`).join(''),
    whatsapp: `🎁 ${texte}`,
  }
}
```

- [ ] **Step 6 : Relancer, typage, commit**

Run: `npx vitest run src/lib/cadeaux ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux`
Expected: tous les tests passent (4 + 4 + 3 + 3 dans `regles`, 3 dans `jeton`, 4 dans `messages`), aucune erreur.

```bash
git add src/lib/cadeaux
git commit -m "feat(cadeaux): add pure rules, token and message content for gifts"
```

---

### Task 3 : La cible « cadeau » dans le paiement

**Files:**
- Modify: `src/lib/ebilling/flux.ts`, `src/lib/ebilling/paiement-cible.ts`
- Create: `src/lib/cadeaux/envoi.ts`

- [ ] **Step 1 : Un crochet « après échec » dans le déroulé commun**

Dans `src/lib/ebilling/flux.ts` :

a) Ajouter à l'interface `Depot`, sous `apresConfirmation` :

```ts
  /**
   * Appelé quand une ligne en attente passe en échec (refus, expiration,
   * facture non créée, remplacement). Ne doit pas lever.
   */
  apresEchec?(admin: Admin, ligne: L): Promise<void>
```

b) L'appeler aux quatre endroits où une ligne `en_attente` passe à `echec` — dans `verifierLigne` (branche `echec` / `expirer`), et dans `lancerLigne` (ligne existante remplacée ; facture non créée). À chaque fois, seulement si la mise à jour a bien touché la ligne : ajouter `.select('id')` à la mise à jour et tester `data?.length`, puis :

```ts
    if (maj.data?.length) await depot.apresEchec?.(admin, ligne).catch(() => undefined)
```

(`ligne` est la ligne lue ; dans `lancerLigne`, c'est `existante` pour le remplacement et `ligne` pour la facture non créée.) Aucun autre comportement de ces fonctions ne change. Lancer `npx vitest run src/lib/ebilling` : les tests existants passent toujours.

- [ ] **Step 2 : Envoi des messages**

`src/lib/cadeaux/envoi.ts` :

```ts
// ============================================
// Offrir une formation — envoi des messages (serveur uniquement)
// ============================================
// Après la confirmation du paiement : un lien par bénéficiaire, par e-mail et
// WhatsApp selon ce qui a été saisi, puis le récapitulatif à l'acheteur.

import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { dateEvenement } from '@/lib/events/rules'
import { sendWhatsApp } from '@/lib/whatsapp'
import { nouveauJeton } from './jeton'
import { messageAcheteur, messageBeneficiaire } from './messages'

type Admin = ReturnType<typeof createAdminClient>

const siteUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')

export interface CadeauComplet {
  id: string
  cible_type: 'formation' | 'evenement'
  formation_id: string | null
  session_id: string | null
  acheteur_nom: string
  acheteur_phone: string
  acheteur_email: string | null
  message: string | null
  prix_unitaire: number
  nb_beneficiaires: number
  montant: number
  statut: 'en_attente_paiement' | 'paye' | 'annule'
}

export interface CibleCadeau {
  titre: string
  /** Chemin de la fiche publique. */
  chemin: string
  /** Formation en ligne : slug ; sert au lien après activation. */
  slug: string | null
  /** Événement : date ISO de début, et rappel « date, lieu » prêt à afficher. */
  dateDebut: string | null
  rappel: string | null
}

/** Ce qu'un cadeau offre : titre et fiche de la formation ou de l'événement. */
export async function lireCible(admin: Admin, cadeau: Pick<CadeauComplet, 'cible_type' | 'formation_id' | 'session_id'>): Promise<CibleCadeau | null> {
  if (cadeau.cible_type === 'formation') {
    const { data } = await admin.from('formations').select('titre, slug').eq('id', cadeau.formation_id as string).maybeSingle()
    if (!data) return null
    return { titre: data.titre as string, chemin: `/formations/en-ligne/${data.slug}`, slug: data.slug as string, dateDebut: null, rappel: null }
  }
  const { data } = await admin
    .from('presentiel_sessions')
    .select('titre, date_debut, lieu, ville')
    .eq('id', cadeau.session_id as string)
    .maybeSingle()
  if (!data) return null
  const lieu = (data.lieu as string | null) || (data.ville as string | null) || 'Libreville'
  return {
    titre: data.titre as string,
    chemin: '/formations/presentiel',
    slug: null,
    dateDebut: data.date_debut as string,
    rappel: `${dateEvenement(data.date_debut as string)}, ${lieu}`,
  }
}

interface LigneBeneficiaire {
  id: string
  prenom: string
  nom: string
  email: string | null
  phone: string | null
}

/**
 * Envoie son lien à un bénéficiaire et enregistre le résultat de chaque canal.
 * Tire un nouveau jeton : un lien déjà envoyé cesse de fonctionner.
 * Retourne true si au moins un canal a accepté le message.
 */
export async function envoyerLien(admin: Admin, cadeau: CadeauComplet, cible: CibleCadeau, b: LigneBeneficiaire): Promise<boolean> {
  const { jeton, empreinte } = nouveauJeton()
  // WHY: l'empreinte est écrite AVANT l'envoi — un message parti avec un lien
  // que la base ne connaît pas serait un cadeau perdu.
  const { error } = await admin
    .from('cadeaux_beneficiaires')
    .update({ jeton_hash: empreinte })
    .eq('id', b.id)
    .in('statut', ['en_attente', 'envoye'])
  if (error) {
    console.error(`[cadeaux] jeton non enregistré: ${error.code ?? ''}`)
    return false
  }
  const contenu = messageBeneficiaire({
    prenom: b.prenom,
    acheteur: cadeau.acheteur_nom,
    titre: cible.titre,
    message: cadeau.message,
    evenement: cible.rappel,
    lien: `${siteUrl()}/cadeau/${jeton}`,
  })
  const [email, whatsapp] = await Promise.all([
    b.email && isEmailConfigured() ? sendEmail({ to: b.email, subject: contenu.sujet, text: contenu.texte, html: contenu.html }) : Promise.resolve(null),
    b.phone ? sendWhatsApp(b.phone, contenu.whatsapp) : Promise.resolve(null),
  ])
  await admin
    .from('cadeaux_beneficiaires')
    .update({ statut: 'envoye', email_envoye: email, whatsapp_envoye: whatsapp, envoye_le: new Date().toISOString() })
    .eq('id', b.id)
    .in('statut', ['en_attente', 'envoye'])
  return email === true || whatsapp === true
}

/**
 * Suite d'un paiement confirmé : envoie chaque lien, puis le récapitulatif à
 * l'acheteur. Ne lève jamais. N'envoie qu'aux bénéficiaires encore
 * « en attente » : un second appel ne renvoie rien.
 *
 * @example
 * await envoyerCadeau(admin, cadeauId)
 */
export async function envoyerCadeau(admin: Admin, cadeauId: string): Promise<void> {
  try {
    const { data } = await admin.from('cadeaux').select('*').eq('id', cadeauId).maybeSingle()
    const cadeau = data as unknown as CadeauComplet | null
    if (!cadeau || cadeau.statut !== 'paye') return
    const cible = await lireCible(admin, cadeau)
    if (!cible) return
    const { data: lignes } = await admin
      .from('cadeaux_beneficiaires')
      .select('id, prenom, nom, email, phone')
      .eq('cadeau_id', cadeauId)
      .eq('statut', 'en_attente')
    const beneficiaires = (lignes ?? []) as LigneBeneficiaire[]
    if (beneficiaires.length === 0) return
    for (const b of beneficiaires) await envoyerLien(admin, cadeau, cible, b)

    const recap = messageAcheteur({
      acheteur: cadeau.acheteur_nom,
      titre: cible.titre,
      montant: cadeau.montant,
      beneficiaires: beneficiaires.map((b) => `${b.prenom} ${b.nom}`),
    })
    await Promise.all([
      cadeau.acheteur_email && isEmailConfigured()
        ? sendEmail({ to: cadeau.acheteur_email, subject: recap.sujet, text: recap.texte, html: recap.html })
        : Promise.resolve(false),
      sendWhatsApp(cadeau.acheteur_phone, recap.whatsapp),
    ])
  } catch {
    console.error(`[cadeaux] envoi impossible pour ${cadeauId}`)
  }
}
```

Vérifier que `dateEvenement` est bien exporté par `src/lib/events/rules.ts` (il est utilisé ainsi dans `paiement-cible.ts`).

- [ ] **Step 3 : Brancher la cible dans `paiement-cible.ts`**

a) `export type CibleType = 'formation_enrollment' | 'presentiel_reservation' | 'cadeau'`. `TABLES` ne concerne que les deux premières : le typer `Record<Exclude<CibleType, 'cadeau'>, string>` et adapter son seul usage.

b) `montantAttendu` : en tête,

```ts
    if (ligne.cible_type === 'cadeau') {
      const { data } = await admin.from('cadeaux').select('montant').eq('id', ligne.cible_id).maybeSingle()
      return typeof data?.montant === 'number' ? data.montant : null
    }
```

c) `apresConfirmation` : remplacer `apresConfirmation: notifier` par une fonction qui appelle `envoyerCadeau(admin, ligne.cible_id)` pour un cadeau, et `notifier(admin, ligne)` sinon.

d) Ajouter le crochet d'échec :

```ts
  async apresEchec(admin, ligne) {
    // WHY: un cadeau dont le paiement n'aboutit pas est annulé et rend ses
    // places ; l'acheteur recommence une commande. La fonction SQL ne fait
    // rien si le cadeau est déjà payé ou annulé.
    if (ligne.cible_type !== 'cadeau') return
    const { error } = await admin.rpc('annuler_cadeau', { p_cadeau_id: ligne.cible_id })
    if (error) console.error(`[cadeaux] annulation impossible: ${error.code ?? ''}`)
  },
```

e) `retour` : pour un cadeau, rendre la fiche de ce qui est offert (`lireCible` de `@/lib/cadeaux/envoi`, champ `chemin`), ou `/formations` si elle est introuvable.

f) `notifier` ne doit jamais recevoir un cadeau : y ajouter en tête `if (ligne.cible_type === 'cadeau') return`.

- [ ] **Step 4 : Vérifier et commit**

Run: `npx vitest run src/lib/ebilling src/lib/cadeaux 2>&1 | tail -4 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/ebilling src/lib/cadeaux`
Expected: tout passe.

```bash
git add src/lib/ebilling/flux.ts src/lib/ebilling/paiement-cible.ts src/lib/cadeaux/envoi.ts
git commit -m "feat(cadeaux): plug the gift target into the payment flow"
```

---

### Task 4 : Commande

**Files:**
- Create: `src/lib/cadeaux/commande.ts`, `src/app/api/cadeaux/route.ts`

- [ ] **Step 1 : `commande.ts`**

Exporter `commanderCadeau(commande: CommandeCadeau): Promise<{ ok: true; redirection: string } | { ok: false; status: number; error: string }>`. Serveur uniquement, client `createAdminClient()`. Déroulé, dans cet ordre :

1. `verifierCommande(commande)` → 400 avec son message si refusée.
2. Lire la cible **en base** :
   - `formation` : `formations` (`id, titre, slug, prix_fcfa, is_published`) ; refuser (404 « Formation introuvable. ») si absente ou non publiée ; prix = `Number(prix_fcfa ?? 0)`.
   - `evenement` : `presentiel_sessions` (`id, titre, date_debut, prix_fcfa, is_published`) ; refuser si absent, non publié, ou si `date_debut` est passée de plus de 24 h (410 « Cet événement est terminé. », même règle que la route d'inscription).
   - prix ≤ 0 → 400 « Cette formation est gratuite : inutile de l’offrir, partagez simplement son lien. »
3. `totalCadeau(prix, beneficiaires.length)` → 400 avec son message si refusé.
4. Événement : `admin.rpc('retenir_places_cadeau', { p_session_id, p_nb })`. Erreur → 500 « Réservation indisponible pour le moment. ». Résultat différent de `true` → 409 « Il ne reste pas assez de places pour cet événement. »
5. Insérer `cadeaux` (statut par défaut) puis `cadeaux_beneficiaires` (une ligne par bénéficiaire, `jeton_hash` nul). Si une insertion échoue : pour un événement, rendre les places (`release_presentiel_seat` autant de fois que de bénéficiaires) ; supprimer le cadeau s'il a été créé ; 500 « Commande impossible pour le moment. »
6. `startTargetPayment({ cibleType: 'cadeau', cibleId: cadeau.id, montant, description: `Cadeau — ${titre}`, payerPhone: acheteur.phone, payerName: acheteur.nom, payerEmail: acheteur.email })`.
   - Échec : `admin.rpc('annuler_cadeau', { p_cadeau_id })` (rend les places), puis 502 avec le message du paiement (400 si `motif === 'montant'`).
   - Succès : `{ ok: true, redirection: cheminPortail(reference) }`.

JSDoc avec `@example`, et un `// WHY:` sur l'ordre « places retenues avant l'insertion, rendues à chaque échec ».

- [ ] **Step 2 : Route**

`src/app/api/cadeaux/route.ts` — `POST`, `dynamic = 'force-dynamic'`, `runtime = 'nodejs'`, `maxDuration = 60` :

```ts
import { NextRequest, NextResponse } from 'next/server'
import { commanderCadeau } from '@/lib/cadeaux/commande'
import { CommandeCadeauSchema } from '@/lib/cadeaux/regles'
import { isPaiementIntegreDisponible } from '@/lib/ebilling/client'
import { clientIpFrom, consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * POST /api/cadeaux — commande d'une formation offerte.
 * Corps : { cible: { type, id }, acheteur, beneficiaires[], message? }.
 * Aucun prix n'est accepté : le serveur le relit en base.
 * Réponse : { redirection } vers la page qui ouvre le paiement.
 */
export async function POST(request: NextRequest) {
  if (!isPaiementIntegreDisponible()) {
    return NextResponse.json({ error: 'Le paiement en ligne n’est pas disponible pour le moment.' }, { status: 503 })
  }
  const parsed = CommandeCadeauSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Vérifiez les informations saisies.' }, { status: 400 })

  const ip = clientIpFrom(request.headers)
  if (!(await consumeRateLimit(`cadeau:ip:${ip}`, RATE_LIMITS.siteRequestPerIp))) {
    return NextResponse.json({ error: 'Trop de demandes. Réessayez dans une heure ou écrivez-nous sur WhatsApp.' }, { status: 429 })
  }

  const resultat = await commanderCadeau(parsed.data)
  if (!resultat.ok) return NextResponse.json({ error: resultat.error }, { status: resultat.status })
  return NextResponse.json({ redirection: resultat.redirection })
}
```

- [ ] **Step 3 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux src/app/api/cadeaux`
Expected: aucune erreur.

```bash
git add src/lib/cadeaux/commande.ts src/app/api/cadeaux/route.ts
git commit -m "feat(cadeaux): order a gift and start its payment"
```

---

### Task 5 : Activation

**Files:**
- Create: `src/lib/cadeaux/activation.ts`, `src/lib/cadeaux/activation-actions.ts`

- [ ] **Step 1 : Lecture d'un cadeau par son jeton**

Dans `activation.ts` (serveur uniquement), exporter :

```ts
export interface CadeauPourBeneficiaire {
  etat: EtatLien // de ./regles
  type: 'formation' | 'evenement'
  prenom: string
  nom: string
  phone: string | null
  acheteur: string
  message: string | null
  titre: string
  /** Événement : « date, lieu ». */
  rappel: string | null
  /** Où aller une fois le cadeau activé. */
  suite: string
}

export async function lireCadeauParJeton(jeton: string): Promise<CadeauPourBeneficiaire | null>
```

- `empreinteJeton(jeton)` nulle → `null`.
- Lire `cadeaux_beneficiaires` par `jeton_hash`, puis son `cadeaux`, puis `lireCible`. Introuvable à l'une de ces étapes → `null`.
- `etat = etatLien({ statut, cadeauStatut, dateEvenement: cible.dateDebut }, aujourdhuiLibreville())` — importer `aujourdhuiLibreville` de `@/lib/formateur/sessions`. Si `etat === 'indisponible'` → rendre `null` (la page répond « introuvable »).
- `suite` : formation → `/formations/${slug}/suivre` ; événement → `/formations/presentiel`.
- Ne rendre aucune autre donnée (ni e-mail, ni coordonnées de l'acheteur, ni identifiants).

- [ ] **Step 2 : Activation**

Dans `activation.ts`, deux fonctions qui rendent `{ ok: true; suite: string } | { ok: false; error: string }` :

**`activerCadeauFormation(jeton: string, userId: string)`**

1. Relire le bénéficiaire et le cadeau par l'empreinte ; `etatLien` doit être `activable`, et le cadeau de type `formation`. Sinon : « Ce cadeau a déjà été activé. » pour `deja_active`, « Ce lien n’est plus valable. » sinon.
2. Lire l'inscription existante (`formation_enrollments` pour `formation_id` + `userId`). Si `aAcces(status)` → refuser, **sans rien consommer** : « Vous avez déjà accès à cette formation. Écrivez-nous pour offrir ce cadeau à quelqu’un d’autre. »
3. **Réclamer le lien** : `update cadeaux_beneficiaires set statut = 'active', active_le = now, active_par = userId where id = … and statut = 'envoye'`, avec `.select('id')`. Aucune ligne touchée → « Ce cadeau a déjà été activé. »
4. Ouvrir l'accès : `upsert` dans `formation_enrollments` (`onConflict: 'formation_id,user_id'`) avec `status: 'active'`, `payment_method: 'mobile_money'`, `payment_amount_fcfa: cadeau.prix_unitaire`, `payment_reference: null`, `payment_proof_path: null`, `admin_note: `Offert par ${cadeau.acheteur_nom}``, `granted_at`, `granted_by: null`, `requested_at`, `phone` : celui du bénéficiaire. `.select('id').single()`.
5. Si l'étape 4 échoue : **rendre le lien** (`update … set statut = 'envoye', active_le = null, active_par = null where id = … and statut = 'active'`), puis `MESSAGE_COMPLET` si `estErreurComplet(error.message)`, sinon « Activation impossible pour le moment. Réessayez. »
6. Enregistrer `enrollment_id` sur le bénéficiaire, `revalidatePath` de la fiche et de `/admin/formations/inscriptions`, rendre `{ ok: true, suite }`.

`// WHY:` à écrire sur l'étape 3 : la mise à jour conditionnelle rend le lien à usage unique — deux activations simultanées ne passent pas toutes les deux ; l'étape 5 le rend si l'accès n'a pas pu être ouvert.

**`activerCadeauEvenement(jeton: string, saisie: { prenom: string; nom: string; phone: string })`**

1. Comme ci-dessus, type `evenement`.
2. Nettoyer la saisie : prénom et nom non vides, 60 caractères au plus ; `normalizePhone` + `isValidPhone`, sinon « Numéro WhatsApp invalide. »
3. Refuser si ce numéro a déjà une réservation non annulée pour cet événement (même requête que la route d'inscription) : « Ce numéro a déjà une réservation pour cet événement. » Rien n'est consommé.
4. Réclamer le lien (comme l'étape 3 ci-dessus, `active_par` nul).
5. Créer la réservation : `presentiel_reservations` avec `session_id`, `user_id: null`, `prenom`, `nom`, `email` du bénéficiaire, `phone`, `status: 'confirmed'`, `payment_method: 'mobile_money'`, `payment_amount_fcfa: cadeau.prix_unitaire`, `decided_at`. **Ne pas appeler `reserve_presentiel_seat`** : la place a été retenue à la commande.
6. Échec → rendre le lien, « Activation impossible pour le moment. Réessayez. »
7. Enregistrer `reservation_id`, mettre à jour prénom/nom/phone du bénéficiaire avec la saisie, `revalidatePath('/admin/evenements')`, rendre `{ ok: true, suite: '/formations/presentiel' }`.

- [ ] **Step 3 : Actions serveur**

`src/lib/cadeaux/activation-actions.ts` (`'use server'`) :

- `activerMonCadeau(jeton: string)` : lit le compte connecté (`createClient().auth.getUser()`) ; sans compte → `{ ok: false, error: 'Connectez-vous pour activer votre cadeau.' }` ; limite de fréquence `cadeau:activation:ip:<ip>` avec une règle `{ limit: 20, windowSeconds: 3600 }` (lire l'IP par `headers()` de `next/headers` et `clientIpFrom`) ; appelle `activerCadeauFormation`.
- `activerMaPlace(jeton: string, saisie: { prenom: string; nom: string; phone: string })` : même limite de fréquence ; appelle `activerCadeauEvenement`.

Les deux rendent le résultat tel quel. Aucune ne fait confiance à une donnée du navigateur autre que le jeton et, pour l'événement, la saisie nettoyée.

- [ ] **Step 4 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux`
Expected: aucune erreur.

```bash
git add src/lib/cadeaux/activation.ts src/lib/cadeaux/activation-actions.ts
git commit -m "feat(cadeaux): activate a gift from its personal link"
```

---

### Task 6 : Bouton et formulaire « Offrir cette formation »

**Files:**
- Create: `src/components/cadeaux/OffrirFormation.tsx`
- Modify: `src/app/formations/en-ligne/[slug]/page.tsx`, `src/components/formations/SessionCard.tsx`, `src/components/paiement/VerificationPaiement.tsx`

- [ ] **Step 1 : Composant**

`OffrirFormation.tsx` (client). Propriétés : `cible: { type: 'formation' | 'evenement'; id: string }`, `titre: string`, `prixFcfa: number`, `className?: string`.

- Un bouton secondaire « 🎁 Offrir cette formation » (icône `Gift` de `lucide-react`, pas d'emoji dans le code) qui ouvre un panneau sous le bouton (pas de fenêtre modale : la fiche d'événement en a déjà une).
- État : acheteur (`nom`, `phone`, `email`), liste de bénéficiaires (au départ un, vide), `message`, `envoi`, `erreur`.
- « Ajouter un bénéficiaire » tant qu'il y en a moins de `BENEFICIAIRES_MAX` **et** que `totalCadeau(prixFcfa, nb + 1).ok` ; sinon afficher le message de `totalCadeau`. « Retirer » sur chaque ligne à partir de deux.
- Chaque champ a un `<label>` relié par `htmlFor` ; les identifiants sont préfixés par `cible.id` et l'index.
- Sous la liste : « Total : N × prix = montant FCFA », calculé par `totalCadeau` pour l'affichage seulement — **le total n'est pas envoyé**.
- Mention : « Chaque bénéficiaire reçoit son lien par e-mail et WhatsApp dès que votre paiement est confirmé. »
- Envoi : `fetch('/api/cadeaux', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cible, acheteur, beneficiaires, message: message || undefined }) })`. Champs facultatifs vides : ne pas les envoyer (une chaîne vide échouerait au schéma strict pour un e-mail). Réponse avec `redirection` → `window.location.assign(redirection)`. Sinon afficher `error` dans un `<p role="alert">`.
- Bouton d'envoi : « Payer {montant} FCFA et offrir », désactivé pendant l'envoi et tant qu'un prénom, un nom ou un moyen de contact manque.
- Reprendre les classes des champs et boutons de `SessionCard.tsx` / `EnrollCTA.tsx` pour rester dans le style.

- [ ] **Step 2 : Placer le bouton**

- `src/app/formations/en-ligne/[slug]/page.tsx` : sous `<EnrollCTA … />`, si `prix_fcfa > 0` et `isPaiementIntegreDisponible()` (déjà importé pour `paiementIntegre`), rendre `<OffrirFormation cible={{ type: 'formation', id: f.id }} titre={f.titre} prixFcfa={f.prix_fcfa} className="mt-3" />`. Reprendre les noms réels des variables de la page.
- `src/components/formations/SessionCard.tsx` : pour un événement payant, non complet, et quand `paiementIntegre` est vrai, rendre le composant sous le bouton « S'inscrire » de la carte, avec `cible={{ type: 'evenement', id: session.id }}`.

- [ ] **Step 3 : Page de retour après paiement**

`VerificationPaiement.tsx` affiche « Merci ! Votre inscription est validée. » pour tout paiement confirmé. Pour un cadeau ce texte est faux. La route de statut rend `{ status, retour }` ; lui faire rendre aussi `cadeau: true` quand la ligne a pour cible `cadeau` :

- dans `src/lib/ebilling/suivi.ts`, `suivrePaiement` ajoute `cadeau: boolean` à son résultat (la ligne lue porte `cible_type` pour le dépôt des inscriptions ; faux pour l'autre dépôt) ;
- dans `VerificationPaiement.tsx`, quand `cadeau` est vrai : titre « Paiement confirmé », texte « Merci ! Vos cadeaux sont en route : chaque bénéficiaire reçoit son lien par e-mail et WhatsApp. », bouton « Retour à la formation ».

- [ ] **Step 4 : Vérifier et commit**

Run: `npx vitest run src/lib/ebilling 2>&1 | tail -3 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/cadeaux src/components/paiement src/components/formations/SessionCard.tsx "src/app/formations/en-ligne" src/lib/ebilling`
Expected: aucune erreur dans les fichiers touchés.

```bash
git add src/components/cadeaux/OffrirFormation.tsx "src/app/formations/en-ligne/[slug]/page.tsx" src/components/formations/SessionCard.tsx src/components/paiement/VerificationPaiement.tsx src/lib/ebilling/suivi.ts
git commit -m "feat(cadeaux): gift button and form on course and event pages"
```

---

### Task 7 : Page du bénéficiaire

**Files:**
- Create: `src/app/cadeau/[jeton]/page.tsx`, `src/components/cadeaux/ActiverCadeau.tsx`

- [ ] **Step 1 : Page**

Composant serveur, `dynamic = 'force-dynamic'`, `metadata` avec `robots: { index: false }` et un titre neutre (« Votre cadeau | Studia Academy »).

- `const cadeau = await lireCadeauParJeton(jeton)` ; `null` → `notFound()`.
- Lire le compte connecté (`createClient().auth.getUser()`), seulement pour savoir s'il y en a un.
- Carte centrée, dans le style de `src/app/paiement/verification/page.tsx` : icône cadeau, « {prenom}, {acheteur} vous offre », le titre de la formation, le rappel de date pour un événement, et le mot personnel dans un bloc cité — rendu comme **texte** (`{cadeau.message}`), jamais avec `dangerouslySetInnerHTML`.
- Selon `cadeau.etat` :
  - `deja_active` : « Ce cadeau a déjà été activé. » et un lien vers `cadeau.suite` ;
  - `expire` : « Cet événement est passé : ce cadeau ne peut plus être activé. Écrivez-nous sur WhatsApp. » ;
  - `activable` : `<ActiverCadeau … />`.

- [ ] **Step 2 : Composant d'activation**

`ActiverCadeau.tsx` (client). Propriétés : `jeton`, `type`, `connecte: boolean`, `prenom`, `nom`, `phone: string | null`, `suite: string`.

- **Formation, non connecté** : deux liens, « Me connecter » et « Créer mon compte », et la phrase « Connectez-vous, puis rouvrez ce lien pour activer votre cadeau. ». Regarder comment `EnrollCTA.tsx` renvoie un visiteur non connecté vers la connexion : si un paramètre de retour existe (`next`, `redirect`…) et est honoré par la page de connexion, l'utiliser avec `/cadeau/<jeton>` ; sinon s'en tenir à la phrase ci-dessus. Ne pas inventer un paramètre que la page de connexion ignore.
- **Formation, connecté** : bouton « Activer mon cadeau » → `activerMonCadeau(jeton)` dans `useTransition`. Succès : message « Cadeau activé ! » et lien « Commencer la formation » vers `suite`. Échec : le message dans `<p role="alert">`.
- **Événement** : trois champs préremplis (prénom, nom, numéro WhatsApp), bouton « Confirmer ma place » → `activerMaPlace(jeton, saisie)`. Succès : « Votre place est confirmée. » et le rappel.
- Le jeton n'est jamais écrit dans le journal du navigateur ni dans une adresse autre que la page courante.

- [ ] **Step 3 : Vérifier et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/app/cadeau src/components/cadeaux`
Expected: aucune erreur.

```bash
git add "src/app/cadeau/[jeton]/page.tsx" src/components/cadeaux/ActiverCadeau.tsx
git commit -m "feat(cadeaux): recipient page to activate a gift"
```

---

### Task 8 : Admin

**Files:**
- Create: `src/lib/cadeaux/admin.ts`, `src/lib/cadeaux/admin-actions.ts`, `src/components/cadeaux/AdminCadeaux.tsx`, `src/app/(admin)/admin/cadeaux/page.tsx`
- Modify: `src/lib/admin/paiements.ts`, `src/lib/admin/paiements-regles.ts`, `src/lib/admin/paiements-actions.ts`, `src/lib/admin/paiements-actions-regles.ts`, `src/components/layout/admin-sidebar.tsx`

- [ ] **Step 1 : Le cadeau dans la page Paiements**

- `paiements-regles.ts` : `TypePaiement` gagne `'cadeau'`, `TYPE_LABELS.cadeau = 'Cadeau'`. Mettre à jour les tests qui énumèrent les types s'il y en a.
- `paiements.ts` : `LigneBrute.cible_type` accepte `'cadeau'` ; une fonction `ciblesCadeaux(admin, ids)` lit `cadeaux` (`id, acheteur_nom, acheteur_phone, cible_type, formation_id, session_id, nb_beneficiaires`) et rend, par cadeau : `personne` = nom de l'acheteur, `telephone` = son numéro, `objet` = `« {titre} » offert à {nb} personne(s)` (titre lu par `lireCible`). `versLigne` donne le type `cadeau` à ces lignes. **Lire le fichier avant de le modifier** : il a évolué récemment, suivre sa structure actuelle.
- `paiements-actions-regles.ts` : `messageErreurSql` traduit `CADEAU_ANNULE` par « Ce cadeau a été annulé et ses places rendues : classez le paiement sans suite ou marquez-le remboursé. » Ajouter le cas au test existant.
- `paiements-actions.ts` : après une régularisation réussie d'un paiement dont la cible est un cadeau, les messages doivent partir. L'action appelle déjà `depot.apresConfirmation` pour l'origine « inscription » : vérifier que ce chemin passe bien par `envoyerCadeau` (tâche 3) et adapter le message de succès — « Paiement régularisé : les cadeaux sont envoyés aux bénéficiaires. » quand la cible est un cadeau.

- [ ] **Step 2 : Lecture et actions de la page Cadeaux**

`src/lib/cadeaux/admin.ts` — `lireCadeaux()` : les 200 cadeaux les plus récents (payés ou en attente), chacun avec titre de la cible, acheteur, montant, statut, date, et ses bénéficiaires (`id, prenom, nom, email, phone, statut, email_envoye, whatsapp_envoye, envoye_le, active_le`). Une requête pour les cadeaux, une pour leurs bénéficiaires (`.in('cadeau_id', ids)`), les titres par `lireCible` mis en cache par cible. L'appelant vérifie le rôle admin.

`src/lib/cadeaux/admin-actions.ts` (`'use server'`), chaque action commence par `await requireAdmin()` et valide les identifiants (UUID) :

- `renvoyerLien(beneficiaireId)` : refuse si le bénéficiaire est `active` ou `annule`, ou si son cadeau n'est pas `paye` ; sinon `envoyerLien(admin, cadeau, cible, beneficiaire)`. Rend `{ ok: true, message }` — « Messages renvoyés. L’ancien lien ne fonctionne plus. » — ou, si aucun canal n'a accepté, `{ ok: false, error: 'Aucun message n’est parti : vérifiez les coordonnées.' }`.
- `corrigerBeneficiaire(beneficiaireId, saisie: { prenom, nom, email?, phone? })` : mêmes contrôles que `verifierCommande` pour un bénéficiaire (au moins un moyen de contact, e-mail et numéro valides) ; refuse si `active` ou `annule` ; met à jour ; ne renvoie rien tout seul (l'admin clique ensuite sur « Renvoyer »).
- `revalidatePath('/admin/cadeaux')` après chaque action réussie.

- [ ] **Step 3 : Écran**

`src/app/(admin)/admin/cadeaux/page.tsx` : `await requireAdmin()`, puis `<AdminCadeaux cadeaux={await lireCadeaux()} />`.

`AdminCadeaux.tsx` (client), dans le style de `src/components/admin/PaiementsManager.tsx` : titre « Cadeaux », une ligne par cadeau (date, acheteur, formation, « N bénéficiaire(s) », montant, statut), dépliable. Dépliée : la liste des bénéficiaires avec leur état (« En attente du paiement », « Lien envoyé », « Activé le … », « Annulé »), le résultat de chaque canal (« E-mail : parti / non parti / — », idem WhatsApp), et pour un bénéficiaire non activé d'un cadeau payé : « Renvoyer » et « Corriger » (formulaire en ligne de quatre champs). Les actions tournent dans `useTransition`, tous les boutons sont désactivés pendant qu'une action est en cours, le retour s'affiche dans un bandeau `role="status"`.

`admin-sidebar.tsx` : entrée « Cadeaux » (`/admin/cadeaux`, icône `Gift`) juste après « Paiements ».

- [ ] **Step 4 : Vérifier et commit**

Run: `npx vitest run src/lib/admin src/lib/cadeaux 2>&1 | tail -4 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux src/lib/admin src/components/cadeaux "src/app/(admin)/admin/cadeaux" src/components/layout/admin-sidebar.tsx`
Expected: tout passe.

```bash
git add src/lib/cadeaux/admin.ts src/lib/cadeaux/admin-actions.ts src/components/cadeaux/AdminCadeaux.tsx "src/app/(admin)/admin/cadeaux/page.tsx" src/lib/admin src/components/layout/admin-sidebar.tsx
git commit -m "feat(cadeaux): admin view of gifts, resend and fix recipients"
```

---

### Task 8 bis : Bilan hebdomadaire envoyé à l'acheteur

Ajout demandé après la rédaction du plan ; voir la section « Bilan envoyé à l'acheteur » de la spécification.

**Files:**
- Create: `src/lib/cadeaux/bilan-regles.ts`, `src/lib/cadeaux/bilan-regles.test.ts`, `src/lib/cadeaux/bilan.ts`
- Modify: `supabase/migrations/20261217120000_cadeaux.sql` (colonnes déjà prévues à la tâche 1 ; fonctions de paiement), `src/app/api/studia-live/jobs/sync/route.ts`, `src/components/cadeaux/OffrirFormation.tsx`, `src/app/cadeau/[jeton]/page.tsx`

- [ ] **Step 1 : Dater le paiement**

Dans la migration, les deux endroits où un cadeau passe à `paye` (branche `cadeau` de `confirmer_paiement_mobile_money` et de `admin_regulariser_paiement`) écrivent aussi `paye_le = now()` : `set statut = 'paye', paye_le = now()`.

- [ ] **Step 2 : Test des règles**

`src/lib/cadeaux/bilan-regles.test.ts` :

```ts
import { describe, expect, it } from 'vitest'
import { bilanAEnvoyer, contenuBilan, type LigneBilan } from './bilan-regles'

const J = (n: number) => new Date(Date.UTC(2026, 11, 1 + n, 8)).toISOString()
const ligne = (over: Partial<LigneBilan> = {}): LigneBilan => ({
  nom: 'Awa Ndong',
  type: 'formation',
  activeLe: J(0),
  leconsFaites: 3,
  leconsTotal: 10,
  leconsDepuis: 2,
  derniereActivite: J(5),
  dernierQuiz: null,
  termineLe: null,
  ...over,
})
const cadeau = { payeLe: J(0), dernierBilanLe: null as string | null, clos: false }

describe('faut-il envoyer un bilan ?', () => {
  it('pas avant sept jours après le paiement', () => {
    expect(bilanAEnvoyer(cadeau, [ligne()], J(6))).toBe('attendre')
    expect(bilanAEnvoyer(cadeau, [ligne()], J(7))).toBe('hebdomadaire')
  })
  it('sept jours après le dernier bilan, seulement s’il y a du nouveau', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(10) })], J(13))).toBe('attendre')
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(10) })], J(14))).toBe('hebdomadaire')
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(5), leconsDepuis: 0 })], J(14))).toBe('attendre')
  })
  it('une activation depuis le dernier bilan compte comme du nouveau', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    expect(bilanAEnvoyer(c, [ligne({ activeLe: J(9), derniereActivite: null, leconsDepuis: 0 })], J(14))).toBe('hebdomadaire')
  })
  it('bilan final quand tous ceux qui ont activé ont terminé, sans attendre la semaine', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    const lignes = [ligne({ termineLe: J(9), leconsFaites: 10 }), ligne({ nom: 'Paul', activeLe: null, leconsFaites: 0, derniereActivite: null })]
    expect(bilanAEnvoyer(c, lignes, J(10))).toBe('final')
  })
  it('personne n’a activé : pas de bilan final', () => {
    expect(bilanAEnvoyer(cadeau, [ligne({ activeLe: null, derniereActivite: null, leconsDepuis: 0 })], J(30))).toBe('attendre')
  })
  it('clos, ou plus de six mois après le paiement : plus rien', () => {
    expect(bilanAEnvoyer({ ...cadeau, clos: true }, [ligne()], J(14))).toBe('clore')
    expect(bilanAEnvoyer(cadeau, [ligne()], J(190))).toBe('clore')
  })
  it('événement : la confirmation de la place est un fait nouveau, puis bilan final', () => {
    const place = ligne({ type: 'evenement', leconsFaites: 0, leconsTotal: 0, leconsDepuis: 0, derniereActivite: null, termineLe: J(3) })
    expect(bilanAEnvoyer(cadeau, [place], J(4))).toBe('final')
  })
})

describe('contenu du bilan', () => {
  it('récapitule chaque bénéficiaire', () => {
    const b = contenuBilan({
      acheteur: 'Jean Client',
      titre: 'Excel pour les pros',
      final: false,
      lignes: [ligne(), ligne({ nom: 'Paul Obiang', activeLe: null, leconsFaites: 0, leconsDepuis: 0, derniereActivite: null })],
    })
    expect(b.sujet).toBe('Bilan de la semaine — Excel pour les pros')
    expect(b.texte).toContain('Awa Ndong')
    expect(b.texte).toContain('3 leçons sur 10 (30 %)')
    expect(b.texte).toContain('2 leçons terminées cette semaine')
    expect(b.texte).toContain('Paul Obiang : cadeau pas encore activé')
  })
  it('bilan final et valeurs saisies échappées dans le HTML', () => {
    const b = contenuBilan({
      acheteur: 'Jean',
      titre: 'Excel <pro>',
      final: true,
      lignes: [ligne({ nom: 'Awa <b>', termineLe: J(9), leconsFaites: 10, dernierQuiz: 80 })],
    })
    expect(b.sujet).toBe('Bilan final — Excel <pro>')
    expect(b.texte).toContain('Formation terminée')
    expect(b.texte).toContain('dernier quiz : 80 %')
    expect(b.html).toContain('Awa &lt;b&gt;')
    expect(b.html).not.toContain('<b>')
  })
})
```

Run: `npx vitest run src/lib/cadeaux/bilan-regles.test.ts` → FAIL (module introuvable).

- [ ] **Step 3 : `bilan-regles.ts`**

Règles pures. Exporter :

```ts
export interface LigneBilan {
  nom: string
  type: 'formation' | 'evenement'
  /** null : cadeau pas encore activé. */
  activeLe: string | null
  leconsFaites: number
  leconsTotal: number
  /** Leçons terminées depuis le dernier bilan (ou depuis le paiement). */
  leconsDepuis: number
  derniereActivite: string | null
  /** Dernier score de quiz, en pourcentage. */
  dernierQuiz: number | null
  /** Formation terminée le… ; pour un événement : place confirmée le… */
  termineLe: string | null
}

export const INTERVALLE_JOURS = 7
export const DUREE_MAX_JOURS = 183

export type DecisionBilan = 'attendre' | 'hebdomadaire' | 'final' | 'clore'

export function bilanAEnvoyer(
  cadeau: { payeLe: string; dernierBilanLe: string | null; clos: boolean },
  lignes: LigneBilan[],
  maintenant: string,
): DecisionBilan

export function contenuBilan(p: { acheteur: string; titre: string; final: boolean; lignes: LigneBilan[] }): { sujet: string; texte: string; html: string }
```

`bilanAEnvoyer`, dans cet ordre :
1. `clos`, ou plus de `DUREE_MAX_JOURS` depuis `payeLe` → `'clore'`.
2. Soit `actives` les lignes dont `activeLe` n'est pas nul. Si `actives` n'est pas vide et que toutes ont un `termineLe` → `'final'`.
3. Référence = `dernierBilanLe ?? payeLe`. Moins de `INTERVALLE_JOURS` jours écoulés depuis la référence → `'attendre'`.
4. Fait nouveau = une ligne dont `activeLe`, `derniereActivite` ou `termineLe` est postérieur à la référence, ou dont `leconsDepuis > 0`. Au premier bilan (`dernierBilanLe` nul), toute ligne activée compte comme un fait nouveau. Aucun → `'attendre'` ; sinon `'hebdomadaire'`.

`contenuBilan` : sujet `Bilan de la semaine — {titre}` ou `Bilan final — {titre}` ; une ligne par bénéficiaire :
- non activé : `{nom} : cadeau pas encore activé` ;
- événement activé : `{nom} : place confirmée` ;
- formation : `{nom} : {faites} leçons sur {total} ({pourcent} %)`, puis, séparés par ` · `, `{n} leçon(s) terminée(s) cette semaine` si `leconsDepuis > 0`, `dernière activité le {date}` si connue, `dernier quiz : {n} %` si connu, `Formation terminée le {date}` si terminée. Pourcentage arrondi à l'entier, 0 si `total` vaut 0. Accorder « leçon » au singulier pour 1.
Le texte commence par `Bonjour {acheteur},` et finit par `— Studia Academy`. Le HTML reprend les mêmes lignes en `<p>`, **toute valeur échappée** (reprendre la fonction `echapper` de `messages.ts` en l'exportant de là plutôt que de la recopier). Dates au format « 4 décembre 2026 », fuseau `Africa/Libreville`.

Run: `npx vitest run src/lib/cadeaux/bilan-regles.test.ts` → PASS, 9 tests. Si une valeur attendue du test contredit la règle écrite ci-dessus, c'est la règle écrite qui fait foi : corriger le test et le signaler.

- [ ] **Step 4 : `bilan.ts`**

Serveur uniquement. `export async function envoyerBilansCadeaux(admin, maintenant: Date = new Date()): Promise<{ envoyes: number; clos: number }>` :

1. Lire les cadeaux `statut = 'paye'`, `bilans_clos = false`, `acheteur_email` non nul, `paye_le` non nul — 50 au plus, les plus anciens `dernier_bilan_le` d'abord (`nullsFirst`).
2. Pour chacun : ses bénéficiaires non annulés ; la cible (`lireCible`).
   - Formation : nombre de leçons (`formation_lessons`, `count` par `formation_id`) ; pour chaque bénéficiaire activé (`active_par` non nul) : ses `lesson_completions` (`completed_at`) et son dernier `formation_quiz_results` (`score`, `created_at`) pour cette formation ; son inscription (`formation_enrollments.completed_at`, `status`). `termineLe` = `completed_at` si le statut est `completed`.
   - Événement : `termineLe` = `active_le` (place confirmée).
3. `bilanAEnvoyer(...)` :
   - `'attendre'` : rien.
   - `'clore'` : `bilans_clos = true`.
   - `'hebdomadaire'` / `'final'` : `sendEmail` avec `contenuBilan`. **Seulement si l'envoi réussit**, écrire `dernier_bilan_le = maintenant` (et `bilans_clos = true` pour un final).
4. Ne lève jamais : `try/catch` par cadeau, journal d'un message court sans adresse ni nom.

Si `isEmailConfigured()` est faux : ne rien faire et rendre des zéros.

Avant d'écrire les requêtes, vérifier les noms réels des colonnes de `lesson_completions` et `formation_quiz_results` dans `src/lib/admin/users-data.ts` (qui les lit déjà) et l'échelle de `score` (si ce n'est pas un pourcentage, convertir ou ne pas l'afficher).

- [ ] **Step 5 : Déclencher pendant la tâche nocturne**

Dans `src/app/api/studia-live/jobs/sync/route.ts`, après l'authentification de la tâche et **avant** le contrôle « liaison Studia Live non configurée » (les bilans ne dépendent pas de Studia Live), appeler `envoyerBilansCadeaux(createAdminClient())` dans un `try/catch` et joindre son résultat à la réponse sous la clé `bilans` (ou `null` en cas d'échec). Adapter le test existant de cette route si sa forme de réponse est vérifiée.

- [ ] **Step 6 : Dire les choses aux deux parties**

- `OffrirFormation.tsx` : sous le champ e-mail de l'acheteur, « Facultatif. Avec votre e-mail, vous recevez chaque semaine un bilan de la progression de vos bénéficiaires. »
- `src/app/cadeau/[jeton]/page.tsx` : pour une formation en ligne à l'état `activable`, sous le bouton, « {acheteur} recevra chaque semaine un bilan de votre progression dans cette formation. » — seulement si l'acheteur a laissé un e-mail : `lireCadeauParJeton` rend pour cela un booléen `bilanPrevu` (jamais l'adresse elle-même).

- [ ] **Step 7 : Vérifier et commit**

Run: `npx vitest run src/lib/cadeaux src/lib/studia-live 2>&1 | tail -4 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux src/app/api/studia-live src/components/cadeaux src/app/cadeau`
Expected: tout passe.

```bash
git add src/lib/cadeaux/bilan-regles.ts src/lib/cadeaux/bilan-regles.test.ts src/lib/cadeaux/bilan.ts src/lib/cadeaux/messages.ts src/lib/cadeaux/activation.ts supabase/migrations/20261217120000_cadeaux.sql src/app/api/studia-live/jobs/sync/route.ts src/components/cadeaux/OffrirFormation.tsx "src/app/cadeau/[jeton]/page.tsx"
git commit -m "feat(cadeaux): weekly progress report e-mailed to the buyer"
```

---

### Task 9 : Vérification d'ensemble et PR

- [ ] **Step 1 : Suite complète**

Run: `npx vitest run 2>&1 | tail -5 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/cadeaux src/components/cadeaux src/app/cadeau src/app/api/cadeaux "src/app/(admin)/admin/cadeaux" src/lib/ebilling src/lib/admin 2>&1 | grep -E "error|✖"`
Expected: tous les tests passent, aucune erreur dans les fichiers du lot.

- [ ] **Step 2 : Contrôles ciblés**

- `grep -rn "dangerouslySetInnerHTML" src/app/cadeau src/components/cadeaux` → aucune ligne.
- `grep -rniE "ebilling|billing ?easy" src/components/cadeaux src/app/cadeau` → aucune ligne hors chemins d'import.
- `grep -rn "montant\|prix" src/app/api/cadeaux/route.ts` → le corps de la requête ne porte aucun prix.
- Dans la migration : chaque fonction redéfinie a ses `revoke` / `grant`.

- [ ] **Step 3 : Relire la spécification**

Pour chaque section de `docs/superpowers/specs/2026-11-30-offrir-formation-design.md`, pointer le fichier qui la réalise ; noter tout écart.

- [ ] **Step 4 : Pousser et ouvrir la PR**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feature/offrir-formation
gh pr create --repo FranckSowax/studiaacademy --base main --head feature/offrir-formation --title "feat(cadeaux): offrir une formation"
```

Description en français : Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Dans « Risques », en premier : **la migration `20261217120000_cadeaux.sql` doit être appliquée avant la fusion** — elle redéfinit trois fonctions de paiement existantes ; lister ce qui n'a pas été vérifié (aucun écran, aucune exécution SQL). **Ne pas fusionner.**

---

## Couverture de la spécification

| Exigence | Tâche |
|---|---|
| Bouton « Offrir » sur les fiches payantes, formulaire, 1 à 10 bénéficiaires, mot personnel | 2, 6 |
| Prix relu en base, total dans les bornes, doublons refusés, limite de fréquence | 2, 4 |
| Places d'un événement retenues à la commande, rendues à l'échec | 1, 3, 4 |
| Paiement par le registre existant, cible `cadeau` | 1, 3 |
| Messages après confirmation seulement ; résultat de chaque canal enregistré | 3 |
| Montant insuffisant → à régulariser, rien n'est envoyé ; régularisation → envoi | 1, 3, 8 |
| Remboursement : liens non activés désactivés, cadeaux activés notés | 1 |
| Jeton : 32 octets, empreinte seule en base, renvoi = nouveau lien | 2, 3, 8 |
| Page du bénéficiaire ; lien inconnu ou désactivé = introuvable | 5, 7 |
| Activation en ligne : compte connecté, déjà inscrit non consommé, places limitées | 5, 7 |
| Activation en présentiel : sans compte, numéro unique, événement passé | 2, 5, 7 |
| Lien à usage unique | 5 |
| Admin : type « Cadeau » dans Paiements ; page Cadeaux, renvoyer, corriger | 8 |
| Mot personnel jamais interprété | 2, 7, 9 |
| Page de retour après paiement adaptée au cadeau | 6 |
| Bilan hebdomadaire et final à l'acheteur, sans envoi inutile, arrêt à six mois | 8 bis |
| Bénéficiaire informé du bilan avant d'activer | 8 bis |
