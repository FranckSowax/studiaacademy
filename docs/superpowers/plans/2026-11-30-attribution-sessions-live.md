# Attribution des sessions Studia Live aux formateurs : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permettre à un admin d'Academy de voir toutes les sessions Studia Live de la section Studia Academy et de donner la main sur l'une d'elles à un formateur désigné, qui la retrouve dans son espace.

**Architecture:** Studia Live gagne deux échanges signés (lister toutes les sessions de la section, changer l'animateur d'une session en préparation). Academy les appelle depuis le serveur, garde une copie locale des attributions (qui, quand, par qui) et l'affiche à l'admin (onglet « Attribution ») et au formateur (carte « Mes sessions »).

**Tech Stack:** Studia Live — Next.js 14, Supabase (schéma `live`), Vitest 2. Academy — Next.js 16, Supabase, Vitest 3, Tailwind.

**Spécification :** `docs/superpowers/specs/2026-11-30-attribution-sessions-live-design.md`

---

## À savoir avant de commencer

**Deux dépôts, dans cet ordre.**

| | Studia Live | Academy |
|---|---|---|
| Dossier | `/Users/user/Downloads/studialive-attribution` | `/Users/user/Downloads/studiaacademy-main` |
| Branche | `feat/attribution-formateur` (copie de travail de `origin/main`, déjà créée) | `feature/attribution-sessions-live` (déjà créée) |
| Dépôt distant | `origin` = `https://github.com/FranckSowax/studialive.git` | pas d'`origin` : pousser par `git push https://github.com/FranckSowax/studiaacademy.git <branche>` |
| Tests | `npx vitest run <chemin>` | `npx vitest run <chemin>` |
| Typage | `npx tsc --noEmit` | `npx tsc --noEmit -p .` (ignorer `.next/`) |
| Style | guillemets doubles, points-virgules | guillemets simples, sans point-virgule |

- **Dépendances de Studia Live** : la copie de travail n'a pas de `node_modules`. Lancer `npm ci` dans `/Users/user/Downloads/studialive-attribution` avant le premier test.
- **Ne jamais fusionner** : une fusion déclenche un déploiement dans chacun des deux dépôts. Ouvrir les PR et s'arrêter.
- **Migration Academy** : appliquée à la main par le propriétaire, avant la fusion d'Academy.
- **Signature des échanges** : en-têtes `X-Studia-Timestamp` et `X-Studia-Signature` = HMAC-SHA256 hexadécimal de `${timestamp}.${corps}` avec le secret partagé. Côté Studia Live, `signatureValide(request, corpsBrut, plateforme)` (`src/lib/academyEntree.ts`). Côté Academy, `appelSigne` (`src/lib/studia-live/pilotage.ts`).
- **Section d'une session** : `plateforme` peut être absente sur une ancienne session ; elle vaut alors Studia Academy (`plateformeDeSession`, `src/lib/plateformes.ts`).
- **Formateur désigné** dans Academy : ligne de `collaborators` avec `role = 'formateur'` et `is_active = true`. Colonnes utiles : `id, user_id, full_name, email, role, is_active`. `user_id` peut être nul tant que la personne ne s'est pas connectée ; sa fiche se retrouve alors par son e-mail confirmé (voir `ficheFormateur`, `src/lib/studia-live/formateur.ts`).
- **Messages de commit** : Conventional Commits en anglais, terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Textes d'interface et commentaires en français.

## Fichiers

**Studia Live**

| Fichier | Action | Rôle |
|---|---|---|
| `src/lib/attribution.ts` (+ `.test.ts`) | créer | lister toutes les sessions d'une section ; changer l'animateur |
| `src/lib/ticketFormateur.ts` | modifier | `compteFormateur` : retrouver ou créer le compte d'une adresse |
| `src/lib/pilotageRoutes.ts` | modifier | deux points d'entrée signés |
| `src/app/api/integrations/studia-academy/sessions/toutes/route.ts` | créer | `GET` |
| `src/app/api/integrations/studia-academy/sessions/[id]/formateur/route.ts` | créer | `POST` |

**Academy**

| Fichier | Action | Rôle |
|---|---|---|
| `supabase/migrations/20261215120000_live_sessions_attributions.sql` | créer | table locale |
| `src/lib/studia-live/pilotage.ts` | modifier | exporter `appelSigne`, nouveaux codes d'erreur |
| `src/lib/studia-live/attribution-api.ts` (+ `.test.ts`) | créer | les deux appels signés et leur décodage |
| `src/lib/studia-live/attribution-regles.ts` (+ `.test.ts`) | créer | règles pures |
| `src/lib/studia-live/attributions.ts` | créer | lecture/écriture de la table locale, sessions d'un formateur |
| `src/lib/studia-live/attribution-actions.ts` | créer | action serveur « attribuer » |
| `src/components/admin/LiveAttribution.tsx` | créer | onglet admin |
| `src/app/(admin)/admin/studia-live/attribution/page.tsx` | créer | page de l'onglet |
| `src/components/admin/LiveSessionsList.tsx` | modifier | lien vers l'onglet |
| `src/components/studia-live/CarteMesSessions.tsx` | créer | carte du formateur |
| `src/app/(professeur)/professeur/page.tsx` | modifier | afficher la carte |

---

# Partie A — Studia Live

Toutes les commandes de cette partie se lancent dans `/Users/user/Downloads/studialive-attribution`.

### Task A1 : Retrouver ou créer le compte d'un formateur

**Files:**
- Modify: `src/lib/ticketFormateur.ts` (ajout en fin de fichier)
- Test: `src/lib/attribution.test.ts` (créé ici, complété en A2)

- [ ] **Step 1 : Installer les dépendances**

Run: `npm ci`
Expected: installation sans erreur. Puis `npx vitest run src/lib/ticketFormateur.test.ts` → PASS (l'existant fonctionne).

- [ ] **Step 2 : Écrire le test**

Créer `src/lib/attribution.test.ts` :

```ts
/** Attribution d'une session à un formateur : compte, section, état, signature. */
import { describe, expect, it, vi } from "vitest";

import { compteFormateur } from "./ticketFormateur";

type Compte = { id: string; email: string; app_metadata: Record<string, unknown>; user_metadata?: Record<string, unknown> };

/** Authentification en mémoire, comme Supabase : un lien magique crée le compte s'il manque. */
export function authMemoire(comptes: Compte[], options: { creationEnPanne?: boolean } = {}) {
  const createUser = vi.fn(
    async (p: { email: string; app_metadata: Record<string, unknown>; user_metadata?: Record<string, unknown> }) => {
      if (options.creationEnPanne) return { data: { user: null }, error: { code: "unexpected_failure", status: 500 } };
      if (comptes.some((c) => c.email === p.email)) return { data: { user: null }, error: { code: "email_exists", status: 422 } };
      const user = { id: `u-${comptes.length + 1}`, email: p.email, app_metadata: p.app_metadata, user_metadata: p.user_metadata };
      comptes.push(user);
      return { data: { user }, error: null };
    },
  );
  const generateLink = vi.fn(async ({ email }: { email: string }) => {
    let user = comptes.find((c) => c.email === email);
    if (!user) comptes.push((user = { id: `u-${comptes.length + 1}`, email, app_metadata: {} }));
    return { data: { user, properties: { hashed_token: "jeton", verification_type: "magiclink" } }, error: null };
  });
  const getUserById = vi.fn(async (id: string) => ({ data: { user: comptes.find((c) => c.id === id) ?? null }, error: null }));
  return { auth: { admin: { createUser, generateLink, getUserById } } };
}

describe("compte du formateur", () => {
  it("crée le compte à la première attribution, limité à la plateforme", async () => {
    const comptes: Compte[] = [];
    const admin = authMemoire(comptes);
    const r = await compteFormateur(admin as never, { email: "awa@exemple.test", prenom: "Awa" }, "academy");
    expect(r).toEqual({ ok: true, id: "u-1", nom: "Awa" });
    expect(comptes[0].app_metadata).toEqual({ plateformes: ["academy"] });
  });

  it("retrouve un compte existant de la même plateforme", async () => {
    const comptes: Compte[] = [
      { id: "u-9", email: "awa@exemple.test", app_metadata: { plateformes: ["academy"] }, user_metadata: { prenom: "Awa N." } },
    ];
    const r = await compteFormateur(authMemoire(comptes) as never, { email: "awa@exemple.test", prenom: "Awa" }, "academy");
    expect(r).toEqual({ ok: true, id: "u-9", nom: "Awa N." });
    expect(comptes).toHaveLength(1);
  });

  it("refuse un compte Studia Live à mot de passe ou d'une autre plateforme, sans le modifier", async () => {
    const interne: Compte[] = [{ id: "u-1", email: "chef@exemple.test", app_metadata: {} }];
    expect(await compteFormateur(authMemoire(interne) as never, { email: "chef@exemple.test", prenom: "Chef" }, "academy")).toEqual({
      ok: false,
      refus: "compte_studia_live",
    });
    expect(interne[0].app_metadata).toEqual({});

    const sup: Compte[] = [{ id: "u-2", email: "sup@exemple.test", app_metadata: { plateformes: ["sup"] } }];
    expect(await compteFormateur(authMemoire(sup) as never, { email: "sup@exemple.test", prenom: "Sup" }, "academy")).toEqual({
      ok: false,
      refus: "autre_plateforme",
    });
  });

  it("panne de création : indisponible, aucun lien demandé", async () => {
    const admin = authMemoire([], { creationEnPanne: true });
    expect(await compteFormateur(admin as never, { email: "x@exemple.test", prenom: "X" }, "academy")).toEqual({
      ok: false,
      refus: "indisponible",
    });
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: FAIL — `compteFormateur` n'est pas exporté par `./ticketFormateur`.

- [ ] **Step 4 : Écrire `compteFormateur`**

À la fin de `src/lib/ticketFormateur.ts` :

```ts
/**
 * Compte Studia Live d'un formateur, pour lui confier une session : créé s'il
 * n'existe pas (comme à une première entrée), refusé s'il existe sans avoir
 * été créé par cette plateforme. Les droits d'un compte existant ne sont
 * jamais modifiés ici, et aucun jeton de connexion n'est rendu.
 */
export async function compteFormateur(
  admin: SupabaseClient,
  formateur: { email: string; prenom: string },
  plateforme: Plateforme,
): Promise<{ ok: true; id: string; nom: string | null } | { ok: false; refus: RefusCompte }> {
  const creation = await admin.auth.admin.createUser({
    email: formateur.email,
    email_confirm: true,
    app_metadata: { plateformes: [plateforme] },
    user_metadata: { prenom: formateur.prenom },
  });
  const nouveau = !creation.error && creation.data.user;
  const dejaPris = creation.error?.code === "email_exists" || creation.error?.status === 422;
  if (!nouveau && !dejaPris) return { ok: false, refus: "indisponible" };

  // WHY: l'API d'administration n'a pas de recherche par e-mail ; generateLink rend le compte.
  // On ne l'appelle que si le compte existe à coup sûr, sinon il le créerait sans plateforme.
  let utilisateur = nouveau || null;
  if (!utilisateur) {
    const lien = await admin.auth.admin.generateLink({ type: "magiclink", email: formateur.email });
    if (lien.error || !lien.data?.user) return { ok: false, refus: "indisponible" };
    utilisateur = lien.data.user;
  }
  const refus = refusPourCompte(utilisateur, plateforme);
  if (refus) return { ok: false, refus };

  const meta = (utilisateur.user_metadata ?? {}) as Record<string, unknown>;
  const nom = [meta.full_name, meta.name, meta.prenom].find((v) => typeof v === "string") as string | undefined;
  return { ok: true, id: utilisateur.id, nom: nom ?? null };
}
```

- [ ] **Step 5 : Relancer le test**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 6 : Commit**

```bash
git add src/lib/ticketFormateur.ts src/lib/attribution.test.ts
git commit -m "feat(attribution): find or create a trainer account for a platform"
```

---

### Task A2 : Lister toutes les sessions et changer l'animateur

**Files:**
- Create: `src/lib/attribution.ts`
- Test: `src/lib/attribution.test.ts` (ajouts)

- [ ] **Step 1 : Ajouter les tests**

Ajouter à `src/lib/attribution.test.ts` — en tête, compléter les imports :

```ts
import { changerFormateur, listerToutesSessions, PAGE_ATTRIBUTION_MAX } from "./attribution";
```

puis, à la fin du fichier :

```ts
type Session = {
  id: string;
  code: string;
  titre: string;
  formation_code: string;
  date_formation: string;
  created_at: string;
  statut: "preparation" | "en_cours" | "cloturee";
  formateur_id: string;
  plateforme?: "academy" | "sup" | null;
};

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";

/** Base en mémoire : sessions du schéma live, formations, et l'authentification. */
function baseMemoire(etat: { sessions: Session[]; comptes: Compte[]; ecritureEnPanne?: boolean }) {
  const deLaSection = (s: Session, section: string) => (s.plateforme ?? "academy") === section;
  const table = (nom: string) => {
    if (nom === "formations") {
      return { select: () => ({ returns: async () => ({ data: [{ code: "F2", label: "IA au travail" }], error: null }) }) };
    }
    return {
      // Liste : select(…, { count }) puis order, order, range, puis filtre de section.
      select: (_colonnes: string, options?: { count?: string }) => {
        if (options?.count) {
          let debut = 0;
          let fin = 0;
          const filtree = (section: string) => {
            const toutes = etat.sessions
              .filter((s) => deLaSection(s, section))
              .sort((a, b) => b.date_formation.localeCompare(a.date_formation) || b.created_at.localeCompare(a.created_at));
            return { data: toutes.slice(debut, fin + 1), count: toutes.length, error: null };
          };
          const requete = {
            order: () => requete,
            range: (d: number, f: number) => {
              debut = d;
              fin = f;
              return requete;
            },
            or: () => ({ returns: async () => filtree("academy") }),
            eq: (_c: string, section: string) => ({ returns: async () => filtree(section) }),
          };
          return requete;
        }
        // Lecture d'une session par son identifiant.
        return {
          eq: (_c: string, id: string) => ({
            maybeSingle: async () => ({ data: etat.sessions.find((s) => s.id === id) ?? null, error: null }),
          }),
        };
      },
      update: (maj: Partial<Session>) => ({
        eq: (_c: string, id: string) => ({
          eq: (_c2: string, statut: string) => ({
            select: () => ({
              maybeSingle: async () => {
                if (etat.ecritureEnPanne) return { data: null, error: { code: "XX000" } };
                const s = etat.sessions.find((x) => x.id === id && x.statut === statut);
                if (s) Object.assign(s, maj);
                return { data: s ? { id: s.id } : null, error: null };
              },
            }),
          }),
        }),
      }),
    };
  };
  return { ...authMemoire(etat.comptes), schema: () => ({ from: table }) };
}

const ANIMATEUR: Compte = { id: "u-1", email: "admin@exemple.test", app_metadata: {}, user_metadata: { full_name: "Admin Studia" } };
const session = (over: Partial<Session> = {}): Session => ({
  id: S1,
  code: "NXUPU9",
  titre: "IA pour les managers",
  formation_code: "F2",
  date_formation: "2026-12-04",
  created_at: "2026-11-20T10:00:00Z",
  statut: "preparation",
  formateur_id: "u-1",
  plateforme: "academy",
  ...over,
});

describe("liste de toutes les sessions d'une section", () => {
  it("rend tous les états, la section seule, les plus récentes d'abord, avec l'animateur", async () => {
    const admin = baseMemoire({
      comptes: [{ ...ANIMATEUR }],
      sessions: [
        session({ id: S1, date_formation: "2026-12-04" }),
        session({ id: S2, code: "ABCDE2", date_formation: "2026-12-10", statut: "cloturee", plateforme: null }),
        session({ id: S3, code: "SUPSUP", plateforme: "sup" }),
      ],
    });
    const page = await listerToutesSessions(admin as never, "academy", { limite: 50, decalage: 0 });
    expect(page.total).toBe(2);
    expect(page.sessions.map((s) => s.id)).toEqual([S2, S1]);
    expect(page.sessions[1]).toEqual({
      id: S1,
      code: "NXUPU9",
      titre: "IA pour les managers",
      formation_code: "F2",
      formation_label: "IA au travail",
      date_formation: "2026-12-04",
      statut: "preparation",
      formateur: { email: "admin@exemple.test", nom: "Admin Studia" },
    });
  });

  it("plafonne la taille de page et rend un animateur nul si son compte a disparu", async () => {
    const admin = baseMemoire({ comptes: [], sessions: [session()] });
    const page = await listerToutesSessions(admin as never, "academy", { limite: 500, decalage: 0 });
    expect(page.limite).toBe(PAGE_ATTRIBUTION_MAX);
    expect(page.sessions[0].formateur).toBeNull();
  });
});

describe("changement d'animateur", () => {
  const demande = { email: "awa@exemple.test", prenom: "Awa" };

  it("confie une session en préparation au formateur, en créant son compte", async () => {
    const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session()] };
    const r = await changerFormateur(baseMemoire(etat) as never, "academy", S1, demande);
    expect(r).toEqual({ ok: true, session: { id: S1, statut: "preparation" }, formateur: { email: "awa@exemple.test", nom: "Awa" } });
    expect(etat.sessions[0].formateur_id).toBe("u-2");
  });

  it("refuse une session en cours ou clôturée", async () => {
    for (const statut of ["en_cours", "cloturee"] as const) {
      const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session({ statut })] };
      expect(await changerFormateur(baseMemoire(etat) as never, "academy", S1, demande)).toEqual({ ok: false, erreur: "session_verrouillee" });
      expect(etat.sessions[0].formateur_id).toBe("u-1");
    }
  });

  it("session inconnue ou d'une autre section : introuvable, aucun compte créé", async () => {
    const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session({ plateforme: "sup" })] };
    expect(await changerFormateur(baseMemoire(etat) as never, "academy", S1, demande)).toEqual({ ok: false, erreur: "session_introuvable" });
    expect(await changerFormateur(baseMemoire(etat) as never, "academy", S2, demande)).toEqual({ ok: false, erreur: "session_introuvable" });
    expect(await changerFormateur(baseMemoire(etat) as never, "academy", "pas-un-uuid", demande)).toEqual({ ok: false, erreur: "session_introuvable" });
    expect(etat.comptes).toHaveLength(1);
  });

  it("compte existant d'un autre type : incompatible, session inchangée", async () => {
    const etat = {
      comptes: [{ ...ANIMATEUR }, { id: "u-2", email: "awa@exemple.test", app_metadata: { plateformes: ["sup"] } }],
      sessions: [session()],
    };
    expect(await changerFormateur(baseMemoire(etat) as never, "academy", S1, demande)).toEqual({ ok: false, erreur: "compte_incompatible" });
    expect(etat.sessions[0].formateur_id).toBe("u-1");
  });

  it("demande répétée : sans effet, même réponse", async () => {
    const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session()] };
    const base = baseMemoire(etat);
    await changerFormateur(base as never, "academy", S1, demande);
    const r = await changerFormateur(base as never, "academy", S1, demande);
    expect(r.ok).toBe(true);
    expect(etat.sessions[0].formateur_id).toBe("u-2");
  });

  it("adresse invalide ou écriture en panne", async () => {
    const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session()] };
    expect(await changerFormateur(baseMemoire(etat) as never, "academy", S1, { email: "pas-une-adresse", prenom: "X" })).toEqual({
      ok: false,
      erreur: "email_invalide",
    });
    const panne = { ...etat, ecritureEnPanne: true };
    expect(await changerFormateur(baseMemoire(panne) as never, "academy", S1, demande)).toEqual({ ok: false, erreur: "indisponible" });
  });

  it("session démarrée entre la lecture et l'écriture : verrouillée", async () => {
    const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session()] };
    const base = baseMemoire(etat);
    const creer = base.auth.admin.createUser;
    // Le formateur d'origine lance la session pendant la création du compte.
    creer.mockImplementationOnce(async (p) => {
      etat.sessions[0].statut = "en_cours";
      const user = { id: "u-2", email: p.email, app_metadata: p.app_metadata, user_metadata: p.user_metadata };
      etat.comptes.push(user);
      return { data: { user }, error: null };
    });
    expect(await changerFormateur(base as never, "academy", S1, demande)).toEqual({ ok: false, erreur: "session_verrouillee" });
    expect(etat.sessions[0].formateur_id).toBe("u-1");
  });
});
```

- [ ] **Step 2 : Lancer les tests, ils doivent échouer**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: FAIL — `./attribution` introuvable.

- [ ] **Step 3 : Écrire `src/lib/attribution.ts`**

```ts
/**
 * Attribution des sessions à un formateur, pilotée par la plateforme (Studia
 * Academy ou Studia Sup) : liste de TOUTES ses sessions, quel que soit leur
 * état, et changement de l'animateur d'une session en préparation.
 *
 * WHY: une session appartient à son animateur (formateur_id) et lui seul la
 * pilote. Changer ce champ, c'est donner la main : on ne le permet que tant
 * que la session n'a pas commencé, et seulement à un compte formateur de la
 * même plateforme.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { labelFormation, type Formation } from "./formations";
import { PLATEFORME_PAR_DEFAUT, plateformeDeSession, type Plateforme } from "./plateformes";
import { compteFormateur } from "./ticketFormateur";
import type { LiveSession, SessionStatut } from "./types";

export const CONTRAT_ATTRIBUTION = 1;
export const PAGE_ATTRIBUTION_MAX = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface FormateurSession {
  email: string | null;
  nom: string | null;
}

export interface SessionAttribuable {
  id: string;
  code: string;
  titre: string;
  formation_code: string;
  formation_label: string;
  date_formation: string;
  statut: SessionStatut;
  /** Animateur actuel ; null si son compte n'existe plus. */
  formateur: FormateurSession | null;
}

type Ligne = Pick<LiveSession, "id" | "code" | "titre" | "formation_code" | "date_formation" | "statut" | "formateur_id">;

async function animateur(admin: SupabaseClient, id: string): Promise<FormateurSession | null> {
  const { data } = await admin.auth.admin.getUserById(id);
  if (!data?.user) return null;
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const nom = [meta.full_name, meta.name, meta.prenom].find((v) => typeof v === "string") as string | undefined;
  return { email: data.user.email ?? null, nom: nom ?? null };
}

/**
 * Une page des sessions de la plateforme, tous états confondus, de la plus
 * récente à la plus ancienne. Lecture légère : aucun indicateur n'est calculé.
 */
export async function listerToutesSessions(
  admin: SupabaseClient,
  plateforme: Plateforme,
  page: { limite: number; decalage: number },
) {
  const limite = Math.min(Math.max(1, Math.trunc(page.limite) || PAGE_ATTRIBUTION_MAX), PAGE_ATTRIBUTION_MAX);
  const decalage = Math.max(0, Math.trunc(page.decalage) || 0);
  const requete = admin
    .schema("live")
    .from("live_sessions")
    .select("id, code, titre, formation_code, date_formation, statut, formateur_id", { count: "exact" })
    .order("date_formation", { ascending: false })
    .order("created_at", { ascending: false })
    .range(decalage, decalage + limite - 1);
  // Une session sans plateforme date d'avant les plateformes : elle est à Studia Academy.
  const filtree =
    plateforme === PLATEFORME_PAR_DEFAUT
      ? requete.or(`plateforme.is.null,plateforme.eq.${plateforme}`)
      : requete.eq("plateforme", plateforme);
  const { data, count, error } = await filtree.returns<Ligne[]>();
  if (error) throw new Error("lecture_sessions_impossible");

  const { data: catalogue } = await admin.schema("live").from("formations").select("code, label").returns<Formation[]>();
  const formations = new Map((catalogue ?? []).map((f) => [f.code, f]));

  // Un seul appel par animateur, même s'il a plusieurs sessions sur la page.
  const animateurs = new Map<string, FormateurSession | null>();
  for (const id of new Set((data ?? []).map((s) => s.formateur_id))) animateurs.set(id, await animateur(admin, id));

  const sessions: SessionAttribuable[] = (data ?? []).map((s) => ({
    id: s.id,
    code: s.code,
    titre: s.titre,
    formation_code: s.formation_code,
    formation_label: labelFormation(s.formation_code, formations),
    date_formation: s.date_formation,
    statut: s.statut,
    formateur: animateurs.get(s.formateur_id) ?? null,
  }));
  return { contrat: CONTRAT_ATTRIBUTION, total: count ?? sessions.length, limite, decalage, sessions };
}

export type ErreurAttribution =
  | "email_invalide"
  | "session_introuvable"
  | "session_verrouillee"
  | "compte_incompatible"
  | "indisponible";

export type ResultatAttribution =
  | { ok: true; session: { id: string; statut: SessionStatut }; formateur: FormateurSession }
  | { ok: false; erreur: ErreurAttribution };

/**
 * Confie une session en préparation au compte de cette adresse.
 * Une session d'une autre plateforme répond comme une session inconnue.
 * Sans effet si l'adresse est déjà celle de l'animateur.
 */
export async function changerFormateur(
  admin: SupabaseClient,
  plateforme: Plateforme,
  sessionId: string,
  demande: { email: string; prenom: string },
): Promise<ResultatAttribution> {
  const email = demande.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, erreur: "email_invalide" };
  if (!UUID.test(sessionId)) return { ok: false, erreur: "session_introuvable" };

  const { data: session } = await admin
    .schema("live")
    .from("live_sessions")
    .select("id, statut, formateur_id, plateforme")
    .eq("id", sessionId)
    .maybeSingle<Pick<LiveSession, "id" | "statut" | "formateur_id" | "plateforme">>();
  if (!session || plateformeDeSession(session) !== plateforme) return { ok: false, erreur: "session_introuvable" };
  if (session.statut !== "preparation") return { ok: false, erreur: "session_verrouillee" };

  // WHY: le compte n'est cherché (et créé au besoin) qu'une fois la session reconnue —
  // une demande sur une session inconnue ne crée jamais de compte.
  const compte = await compteFormateur(admin, { email, prenom: demande.prenom.trim().slice(0, 60) || "Formateur" }, plateforme);
  if (!compte.ok) return { ok: false, erreur: compte.refus === "indisponible" ? "indisponible" : "compte_incompatible" };

  if (session.formateur_id !== compte.id) {
    // WHY: le filtre sur l'état rend le changement atomique — une session
    // lancée entre la lecture et l'écriture n'est pas retirée à son animateur.
    const { data: maj, error } = await admin
      .schema("live")
      .from("live_sessions")
      .update({ formateur_id: compte.id })
      .eq("id", sessionId)
      .eq("statut", "preparation")
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) return { ok: false, erreur: "indisponible" };
    if (!maj) return { ok: false, erreur: "session_verrouillee" };
  }
  return { ok: true, session: { id: sessionId, statut: "preparation" }, formateur: { email, nom: compte.nom } };
}
```

- [ ] **Step 4 : Relancer les tests**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: PASS, 13 tests (4 de la tâche A1, 2 de liste, 7 de changement d'animateur).

Si le test « demande répétée » échoue parce que la base en mémoire ne retrouve pas le compte au second appel, vérifier que `authMemoire` est bien partagé (une seule `baseMemoire` pour les deux appels) : le code n'est pas en cause.

- [ ] **Step 5 : Typage et commit**

Run: `npx tsc --noEmit`
Expected: aucune erreur. Si `Formation` n'accepte pas l'objet partiel `{ code, label }`, remplacer `.returns<Formation[]>()` par `.returns<Pick<Formation, "code" | "label">[]>()` et construire la map avec `new Map<string, Formation>((catalogue ?? []).map((f) => [f.code, f as Formation]))`.

```bash
git add src/lib/attribution.ts src/lib/attribution.test.ts
git commit -m "feat(attribution): list all platform sessions and reassign the trainer"
```

---

### Task A3 : Les deux échanges signés

**Files:**
- Modify: `src/lib/pilotageRoutes.ts`
- Create: `src/app/api/integrations/studia-academy/sessions/toutes/route.ts`
- Create: `src/app/api/integrations/studia-academy/sessions/[id]/formateur/route.ts`
- Test: `src/lib/attribution.test.ts` (ajouts)

- [ ] **Step 1 : Ajouter les tests des routes**

En tête de `src/lib/attribution.test.ts`, ajouter :

```ts
import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach } from "vitest";

import { POST as attribuer } from "@/app/api/integrations/studia-academy/sessions/[id]/formateur/route";
import { GET as toutes } from "@/app/api/integrations/studia-academy/sessions/toutes/route";
import { getAdminClient } from "@/lib/supabase/admin";

vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: vi.fn() }));
```

(fusionner `afterEach, beforeEach` dans l'import `vitest` existant), puis à la fin :

```ts
const SECRET = "a".repeat(40);

function appel(methode: "GET" | "POST", chemin: string, corps = "", options: { secret?: string } = {}) {
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", options.secret ?? SECRET).update(`${ts}.${corps}`).digest("hex");
  return new NextRequest(`https://live.test${chemin}`, {
    method: methode,
    headers: { "x-studia-timestamp": ts, "x-studia-signature": signature, "content-type": "application/json" },
    ...(methode === "POST" ? { body: corps } : {}),
  });
}

describe("échanges signés", () => {
  const etat = { comptes: [{ ...ANIMATEUR }], sessions: [session()] };

  beforeEach(() => {
    vi.stubEnv("STUDIA_LINK_SECRET", SECRET);
    etat.comptes = [{ ...ANIMATEUR }];
    etat.sessions = [session()];
    vi.mocked(getAdminClient).mockReturnValue(baseMemoire(etat) as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("liste : 200 signée, 401 sinon", async () => {
    const ok = await toutes(appel("GET", "/api/integrations/studia-academy/sessions/toutes?limite=10"));
    expect(ok.status).toBe(200);
    expect((await ok.json()).sessions).toHaveLength(1);
    expect(ok.headers.get("cache-control")).toBe("no-store");

    const refus = await toutes(appel("GET", "/api/integrations/studia-academy/sessions/toutes", "", { secret: "b".repeat(40) }));
    expect(refus.status).toBe(401);
  });

  it("attribution : 200, puis les refus avec leur code", async () => {
    const corps = JSON.stringify({ email: "awa@exemple.test", prenom: "Awa" });
    const chemin = `/api/integrations/studia-academy/sessions/${S1}/formateur`;
    const ok = await attribuer(appel("POST", chemin, corps), { params: { id: S1 } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ contrat: 1, formateur: { email: "awa@exemple.test" } });

    expect((await attribuer(appel("POST", chemin, corps, { secret: "b".repeat(40) }), { params: { id: S1 } })).status).toBe(401);
    expect((await attribuer(appel("POST", chemin, "{pas du json"), { params: { id: S1 } })).status).toBe(400);
    expect((await attribuer(appel("POST", chemin, JSON.stringify({ email: "x" })), { params: { id: S1 } })).status).toBe(400);

    etat.sessions[0].statut = "en_cours";
    const verrou = await attribuer(appel("POST", chemin, corps), { params: { id: S1 } });
    expect(verrou.status).toBe(409);
    expect(await verrou.json()).toEqual({ error: "session_verrouillee" });

    const inconnue = await attribuer(appel("POST", chemin.replace(S1, S2), corps), { params: { id: S2 } });
    expect(inconnue.status).toBe(404);
  });
});
```

Vérifier dans `src/lib/plateformes.ts` (`secretPlateforme`) le nom exact de la variable d'environnement du secret d'Academy et l'utiliser dans `vi.stubEnv` à la place de `STUDIA_LINK_SECRET` s'il diffère. Regarder aussi comment `src/lib/ticketFormateur.test.ts` le fait.

- [ ] **Step 2 : Lancer les tests, ils doivent échouer**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: FAIL — les deux modules de route sont introuvables.

- [ ] **Step 3 : Ajouter les deux points d'entrée dans `src/lib/pilotageRoutes.ts`**

Ajouter l'import :

```ts
import { changerFormateur, CONTRAT_ATTRIBUTION, listerToutesSessions, PAGE_ATTRIBUTION_MAX, type ErreurAttribution } from "./attribution";
```

et, à la fin du fichier :

```ts
/** GET …/sessions/toutes?limite=50&decalage=0 — toutes les sessions de la plateforme, tous états. */
export async function listerToutes(request: NextRequest, plateforme: Plateforme) {
  if (!signatureValide(request, "", plateforme)) return refus();
  const admin = getAdminClient();
  if (!admin) return indisponible();
  const q = request.nextUrl.searchParams;
  try {
    const page = await listerToutesSessions(admin, plateforme, {
      limite: Number(q.get("limite") ?? PAGE_ATTRIBUTION_MAX) || PAGE_ATTRIBUTION_MAX,
      decalage: Number(q.get("decalage") ?? 0) || 0,
    });
    return NextResponse.json(page, { headers: SANS_CACHE });
  } catch {
    return indisponible();
  }
}

const STATUT_ERREUR_ATTRIBUTION: Record<ErreurAttribution, number> = {
  email_invalide: 400,
  session_introuvable: 404,
  session_verrouillee: 409,
  compte_incompatible: 409,
  indisponible: 503,
};

/** POST …/sessions/<id>/formateur — corps { email, prenom } : confie la session à ce formateur.
 * WHY: quiconque fait accepter cet appel choisit qui anime une session ; il n'est accepté que signé. */
export async function attribuerFormateur(request: NextRequest, plateforme: Plateforme, sessionId: string) {
  const brut = await request.text();
  if (!signatureValide(request, brut, plateforme)) return refus();

  let corps: { email?: unknown; prenom?: unknown } = {};
  try {
    corps = brut ? (JSON.parse(brut) as typeof corps) : {};
  } catch {
    return NextResponse.json({ error: "corps_invalide" }, { status: 400 });
  }
  if (typeof corps.email !== "string") return NextResponse.json({ error: "email_invalide" }, { status: 400 });

  const admin = getAdminClient();
  if (!admin) return indisponible();
  const resultat = await changerFormateur(admin, plateforme, sessionId, {
    email: corps.email,
    prenom: typeof corps.prenom === "string" ? corps.prenom : "",
  });
  if (!resultat.ok) {
    return NextResponse.json({ error: resultat.erreur }, { status: STATUT_ERREUR_ATTRIBUTION[resultat.erreur], headers: SANS_CACHE });
  }
  return NextResponse.json(
    { contrat: CONTRAT_ATTRIBUTION, session: resultat.session, formateur: resultat.formateur },
    { headers: SANS_CACHE },
  );
}
```

- [ ] **Step 4 : Créer les deux routes**

`src/app/api/integrations/studia-academy/sessions/toutes/route.ts` :

```ts
import type { NextRequest } from "next/server";

import { listerToutes } from "@/lib/pilotageRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/integrations/studia-academy/sessions/toutes?limite=50&decalage=0 —
 * toutes les sessions de Studia Academy, quel que soit leur état, avec leur
 * animateur (attribution depuis son admin).
 * Appel signé, corps vide : la signature porte sur `${timestamp}.`.
 */
export function GET(request: NextRequest) {
  return listerToutes(request, "academy");
}
```

`src/app/api/integrations/studia-academy/sessions/[id]/formateur/route.ts` :

```ts
import type { NextRequest } from "next/server";

import { attribuerFormateur } from "@/lib/pilotageRoutes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/integrations/studia-academy/sessions/<id>/formateur — appelé par
 * Studia Academy (serveur à serveur, signé) pour confier une session en
 * préparation à l'un de ses formateurs.
 * Corps : { email, prenom }
 * Réponse 200 : { contrat, session, formateur }.
 */
export function POST(request: NextRequest, { params }: { params: { id: string } }) {
  return attribuerFormateur(request, "academy", params.id);
}
```

Regarder comment la route voisine `sessions/[id]/route.ts` reçoit `params` (objet ou promesse selon la version de Next du dépôt) et faire de même ; adapter les appels du test en conséquence.

- [ ] **Step 5 : Relancer les tests, puis tout**

Run: `npx vitest run src/lib/attribution.test.ts`
Expected: PASS, 15 tests.

Run: `npx vitest run 2>&1 | tail -5 ; npx tsc --noEmit ; npm run lint 2>&1 | tail -5`
Expected: toute la suite passe, aucune erreur de typage, aucune erreur de lint.

- [ ] **Step 6 : Commit, pousser, ouvrir la PR**

```bash
git add src/lib/pilotageRoutes.ts src/lib/attribution.test.ts "src/app/api/integrations/studia-academy/sessions/toutes/route.ts" "src/app/api/integrations/studia-academy/sessions/[id]/formateur/route.ts"
git commit -m "feat(attribution): signed endpoints for Academy to list and assign sessions"
git push -u origin feat/attribution-formateur
gh pr create --repo FranckSowax/studialive --base main --head feat/attribution-formateur --title "feat(attribution): Academy peut lister toutes ses sessions et en confier une à un formateur"
```

Description en français : Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Dans « Risques » : l'échange d'attribution change l'animateur d'une session ; il n'est accepté que signé et seulement en préparation. **Ne pas fusionner.**

---

# Partie B — Academy

Toutes les commandes de cette partie se lancent dans `/Users/user/Downloads/studiaacademy-main`.

### Task B1 : Migration de la table locale

**Files:**
- Create: `supabase/migrations/20261215120000_live_sessions_attributions.sql`

- [ ] **Step 1 : Écrire la migration**

```sql
-- ============================================================
-- Studia Academy — attribution des sessions Studia Live aux formateurs
--
-- Une ligne par session attribuée depuis l'admin d'Academy. L'animateur réel
-- d'une session reste celui que connaît Studia Live ; cette table garde ce
-- qu'il ne sait pas (qui a attribué, quand) et permet d'afficher les sessions
-- d'un formateur sans interroger Studia Live à chaque visite.
--
-- Écrite et lue par le serveur seul (service_role) : aucune policy client.
-- Idempotent. Prérequis : 20261123120000_collaborators_formateur.sql.
-- ============================================================

create table if not exists public.live_sessions_attributions (
  id               uuid primary key default gen_random_uuid(),
  -- Identifiant de la session dans Studia Live.
  live_session_id  uuid not null unique,
  -- Copie d'affichage, rafraîchie à chaque lecture de la liste dans l'admin.
  code             text not null,
  titre            text not null,
  formation_label  text,
  date_formation   date,
  statut_live      text not null default 'preparation'
    check (statut_live in ('preparation', 'en_cours', 'cloturee')),
  collaborator_id  uuid not null references public.collaborators (id) on delete cascade,
  attribue_par     uuid references auth.users (id) on delete set null,
  attribue_le      timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists live_sessions_attributions_collaborateur_idx
  on public.live_sessions_attributions (collaborator_id, date_formation desc nulls last);

alter table public.live_sessions_attributions enable row level security;
revoke all on public.live_sessions_attributions from anon, authenticated;

drop trigger if exists live_sessions_attributions_updated_at on public.live_sessions_attributions;
create trigger live_sessions_attributions_updated_at
  before update on public.live_sessions_attributions
  for each row execute function public.update_updated_at_column();
```

- [ ] **Step 2 : Commit**

```bash
git add supabase/migrations/20261215120000_live_sessions_attributions.sql
git commit -m "feat(live): add the local table of session assignments"
```

---

### Task B2 : Règles pures

**Files:**
- Create: `src/lib/studia-live/attribution-regles.ts`
- Test: `src/lib/studia-live/attribution-regles.test.ts`

- [ ] **Step 1 : Écrire le test**

```ts
import { describe, expect, it } from 'vitest'
import {
  aUnDoublonDeDate,
  ecartAnimateur,
  filtrerSessions,
  motifNonAttribuable,
  peutAttribuer,
  prenomDe,
  type FormateurAttribuable,
  type SessionAttribuable,
} from './attribution-regles'

const session = (over: Partial<SessionAttribuable> = {}): SessionAttribuable => ({
  id: '11111111-1111-4111-8111-111111111111',
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation_code: 'F2',
  formation_label: 'IA au travail',
  date_formation: '2026-12-04',
  statut: 'preparation',
  formateur: { email: 'admin@exemple.test', nom: 'Admin Studia' },
  ...over,
})

const formateur = (over: Partial<FormateurAttribuable> = {}): FormateurAttribuable => ({
  id: 'c1',
  nom: 'Awa Ndong',
  email: 'awa@exemple.test',
  ...over,
})

describe('qui peut recevoir une session', () => {
  it('un formateur avec e-mail', () => {
    expect(motifNonAttribuable(formateur())).toBeNull()
  })
  it('pas un formateur sans adresse e-mail', () => {
    expect(motifNonAttribuable(formateur({ email: null }))).toMatch(/adresse e-mail/)
    expect(motifNonAttribuable(formateur({ email: '  ' }))).toMatch(/adresse e-mail/)
  })
})

describe('quand attribuer', () => {
  it('seulement en préparation', () => {
    expect(peutAttribuer('preparation')).toBe(true)
    expect(peutAttribuer('en_cours')).toBe(false)
    expect(peutAttribuer('cloturee')).toBe(false)
  })
})

describe('doublon de date', () => {
  const autres = [
    { live_session_id: 'a', collaborator_id: 'c1', date_formation: '2026-12-04' },
    { live_session_id: 'b', collaborator_id: 'c2', date_formation: '2026-12-04' },
  ]
  it('signale une autre session du même formateur le même jour', () => {
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-04', 'x')).toBe(true)
  })
  it('ignore la session elle-même, un autre formateur, un autre jour, une date absente', () => {
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-04', 'a')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c3', '2026-12-04', 'x')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c1', '2026-12-05', 'x')).toBe(false)
    expect(aUnDoublonDeDate(autres, 'c1', null, 'x')).toBe(false)
  })
})

describe('écart avec Studia Live', () => {
  it('aucun écart si l’animateur est bien le formateur enregistré', () => {
    expect(ecartAnimateur(session({ formateur: { email: 'Awa@Exemple.test', nom: 'Awa' } }), formateur())).toBe(false)
  })
  it('écart si l’animateur a été changé directement dans Studia Live', () => {
    expect(ecartAnimateur(session(), formateur())).toBe(true)
    expect(ecartAnimateur(session({ formateur: null }), formateur())).toBe(true)
  })
  it('pas d’écart sans attribution enregistrée', () => {
    expect(ecartAnimateur(session(), null)).toBe(false)
  })
})

describe('filtres', () => {
  const sessions = [
    session({ id: 'a', statut: 'preparation', titre: 'IA managers' }),
    session({ id: 'b', statut: 'cloturee', code: 'ABCDE2', formateur: { email: 'awa@exemple.test', nom: 'Awa' } }),
  ]
  const ids = (r: SessionAttribuable[]) => r.map((s) => s.id)
  it('par état', () => {
    expect(ids(filtrerSessions(sessions, { statut: 'preparation', recherche: '' }))).toEqual(['a'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: '' }))).toEqual(['a', 'b'])
  })
  it('recherche sur le titre, le code ou l’animateur, sans casse', () => {
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'abcde' }))).toEqual(['b'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'MANAGERS' }))).toEqual(['a'])
    expect(ids(filtrerSessions(sessions, { statut: 'toutes', recherche: 'awa' }))).toEqual(['b'])
  })
})

describe('prénom envoyé à Studia Live', () => {
  it('premier mot du nom, 60 caractères au plus', () => {
    expect(prenomDe('Awa Ndong')).toBe('Awa')
    expect(prenomDe('  ')).toBe('Formateur')
    expect(prenomDe('x'.repeat(80))).toHaveLength(60)
  })
})
```

- [ ] **Step 2 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/studia-live/attribution-regles.test.ts`
Expected: FAIL — module introuvable.

- [ ] **Step 3 : Écrire le module**

```ts
// ============================================
// Attribution des sessions Studia Live — règles pures (sans E/S)
// ============================================
// Qui peut recevoir une session, quand, les alertes montrées à l'admin et les
// filtres de l'onglet. Les formes de données viennent du contrat de Studia Live.

export type StatutSessionLive = 'preparation' | 'en_cours' | 'cloturee'

export const STATUT_SESSION_LABELS: Record<StatutSessionLive, string> = {
  preparation: 'À venir',
  en_cours: 'En cours',
  cloturee: 'Clôturée',
}

/** Une session telle que la liste Studia Live la rend. */
export interface SessionAttribuable {
  id: string
  code: string
  titre: string
  formation_code: string | null
  formation_label: string | null
  date_formation: string | null
  statut: StatutSessionLive
  /** Animateur actuel dans Studia Live ; null si son compte n'existe plus. */
  formateur: { email: string | null; nom: string | null } | null
}

/** Un collaborateur actif au rôle « formateur ». */
export interface FormateurAttribuable {
  id: string
  nom: string
  email: string | null
}

/**
 * Pourquoi ce formateur ne peut pas recevoir de session, ou null s'il le peut.
 * WHY: son compte Studia Live est rattaché à son adresse e-mail.
 */
export function motifNonAttribuable(formateur: FormateurAttribuable): string | null {
  return formateur.email?.trim() ? null : 'Ajoutez une adresse e-mail à la fiche de ce formateur.'
}

/** L'animateur ne change que tant que la session n'a pas commencé. */
export function peutAttribuer(statut: StatutSessionLive): boolean {
  return statut === 'preparation'
}

export interface AttributionResume {
  live_session_id: string
  collaborator_id: string
  date_formation: string | null
}

/** Le formateur a-t-il déjà une autre session ce jour-là ? Alerte, pas un blocage. */
export function aUnDoublonDeDate(
  attributions: AttributionResume[],
  collaboratorId: string,
  date: string | null,
  sessionId: string,
): boolean {
  if (!date) return false
  return attributions.some(
    (a) => a.collaborator_id === collaboratorId && a.date_formation === date && a.live_session_id !== sessionId,
  )
}

/**
 * L'animateur connu de Studia Live diffère-t-il du formateur enregistré ici ?
 * Vrai quand il a été changé directement dans Studia Live : l'onglet le
 * signale, il ne corrige rien tout seul.
 */
export function ecartAnimateur(session: SessionAttribuable, enregistre: FormateurAttribuable | null): boolean {
  if (!enregistre) return false
  const actuel = session.formateur?.email?.trim().toLowerCase() ?? ''
  return actuel !== (enregistre.email?.trim().toLowerCase() ?? '')
}

export interface FiltreSessions {
  statut: StatutSessionLive | 'toutes'
  recherche: string
}

export function filtrerSessions(sessions: SessionAttribuable[], filtre: FiltreSessions): SessionAttribuable[] {
  const q = filtre.recherche.trim().toLowerCase()
  return sessions.filter((s) => {
    if (filtre.statut !== 'toutes' && s.statut !== filtre.statut) return false
    if (!q) return true
    return [s.titre, s.code, s.formateur?.nom ?? '', s.formateur?.email ?? ''].some((c) => c.toLowerCase().includes(q))
  })
}

/** Prénom transmis à Studia Live pour créer le compte : premier mot du nom. */
export function prenomDe(nomComplet: string): string {
  return (nomComplet.trim().split(/\s+/)[0] || 'Formateur').slice(0, 60)
}
```

- [ ] **Step 4 : Relancer le test**

Run: `npx vitest run src/lib/studia-live/attribution-regles.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 5 : Commit**

```bash
git add src/lib/studia-live/attribution-regles.ts src/lib/studia-live/attribution-regles.test.ts
git commit -m "feat(live): add pure rules for assigning sessions to trainers"
```

---

### Task B3 : Les deux appels à Studia Live

**Files:**
- Modify: `src/lib/studia-live/pilotage.ts`
- Create: `src/lib/studia-live/attribution-api.ts`
- Test: `src/lib/studia-live/attribution-api.test.ts`

- [ ] **Step 1 : Ouvrir `pilotage.ts` aux nouveaux échanges**

Dans `src/lib/studia-live/pilotage.ts` :

a) Ajouter quatre codes à `CodeErreurLive` :

```ts
  | 'session_verrouillee'
  | 'compte_incompatible'
  | 'email_invalide'
  | 'indisponible'
```

b) Leur message dans `MESSAGES_ERREUR_LIVE` :

```ts
  session_verrouillee: 'Cette session a déjà démarré : son animateur ne peut plus changer.',
  compte_incompatible:
    'Cette adresse a déjà un compte Studia Live d’un autre type. Utilisez une autre adresse pour ce formateur.',
  email_invalide: 'Studia Live n’a pas accepté l’adresse e-mail de ce formateur.',
  indisponible: 'Studia Live est momentanément indisponible. Réessayez dans quelques minutes.',
```

c) Les ajouter à `CODES_CONTRAT` (`'session_verrouillee', 'compte_incompatible', 'email_invalide', 'indisponible'`).

d) Exporter trois éléments aujourd'hui privés, sans changer leur corps : `export async function appelSigne`, `export function echec`, et la constante `BASE` (`export const BASE`). Exporter aussi `DELAI_LECTURE_MS` et le prédicat `objet` s'ils sont déclarés `const` ou `function` sans `export`.

Run: `npx vitest run src/lib/studia-live` → PASS (rien ne change de comportement).

- [ ] **Step 2 : Écrire le test**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attribuerSessionLive, listerToutesSessionsLive } from './attribution-api'

const S1 = '11111111-1111-4111-8111-111111111111'
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

const SESSION = {
  id: S1,
  code: 'NXUPU9',
  titre: 'IA pour les managers',
  formation_code: 'F2',
  formation_label: 'IA au travail',
  date_formation: '2026-12-04',
  statut: 'preparation',
  formateur: { email: 'admin@exemple.test', nom: 'Admin Studia' },
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubEnv('STUDIA_LIVE_URL', 'https://live.test')
  vi.stubEnv('STUDIA_LINK_SECRET', 's'.repeat(40))
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('liste de toutes les sessions', () => {
  it('parcourt les pages et rend toutes les sessions', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, limite: 50, decalage: 0, sessions: [SESSION] }))
      .mockResolvedValueOnce(json({ contrat: 1, total: 2, limite: 50, decalage: 1, sessions: [{ ...SESSION, id: S1.replace(/1/g, '2') }] }))
    const r = await listerToutesSessionsLive()
    expect(r.ok && r.data).toHaveLength(2)
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://live.test/api/integrations/studia-academy/sessions/toutes?limite=50&decalage=0')
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(headers['X-Studia-Signature']).toMatch(/^[0-9a-f]{64}$/)
  })

  it('Studia Live pas à jour : 404 sur la liste → message dédié', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'session_introuvable' }, 404))
    const r = await listerToutesSessionsLive()
    expect(r).toMatchObject({ ok: false, code: 'liste_indisponible' })
    expect(!r.ok && r.message).toMatch(/mis à jour/)
  })

  it('réponse hors contrat ou état inconnu : refusée', async () => {
    fetchMock.mockResolvedValueOnce(json({ contrat: 1, total: 1, sessions: [{ ...SESSION, statut: 'bizarre' }] }))
    expect(await listerToutesSessionsLive()).toMatchObject({ ok: false, code: 'reponse_invalide' })
  })

  it('liaison non configurée : aucun appel', async () => {
    vi.stubEnv('STUDIA_LIVE_URL', '')
    expect(await listerToutesSessionsLive()).toMatchObject({ ok: false, code: 'non_configure' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('attribution', () => {
  it('envoie l’adresse et le prénom, signés, et rend le formateur confirmé', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ contrat: 1, session: { id: S1, statut: 'preparation' }, formateur: { email: 'awa@exemple.test', nom: 'Awa' } }),
    )
    const r = await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })
    expect(r).toEqual({ ok: true, data: { email: 'awa@exemple.test', nom: 'Awa' } })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`https://live.test/api/integrations/studia-academy/sessions/${S1}/formateur`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ email: 'awa@exemple.test', prenom: 'Awa' })
  })

  it('transmet les refus de Studia Live avec leur message', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'session_verrouillee' }, 409))
    const verrou = await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })
    expect(verrou).toMatchObject({ ok: false, code: 'session_verrouillee' })

    fetchMock.mockResolvedValueOnce(json({ error: 'compte_incompatible' }, 409))
    expect(await attribuerSessionLive(S1, { email: 'awa@exemple.test', prenom: 'Awa' })).toMatchObject({
      ok: false,
      code: 'compte_incompatible',
    })
  })

  it('identifiant invalide : aucun appel', async () => {
    expect(await attribuerSessionLive('pas-un-uuid', { email: 'a@b.test', prenom: 'A' })).toMatchObject({
      ok: false,
      code: 'session_introuvable',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 3 : Lancer le test, il doit échouer**

Run: `npx vitest run src/lib/studia-live/attribution-api.test.ts`
Expected: FAIL — module introuvable.

- [ ] **Step 4 : Écrire `attribution-api.ts`**

```ts
// ============================================
// Attribution des sessions — appels signés à Studia Live (serveur uniquement)
// ============================================
// Liste de toutes les sessions de la section Studia Academy, et changement de
// l'animateur d'une session. Mêmes règles que le pilotage : appels signés,
// jamais depuis le navigateur, jamais d'exception levée.

import { configLancement } from './lancement'
import { BASE, MESSAGES_ERREUR_LIVE, appelSigne, echec, type CodeErreurLive } from './pilotage'
import type { SessionAttribuable, StatutSessionLive } from './attribution-regles'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE = 50
/** Garde-fou : 20 pages de 50 sessions. */
const MAX_PAGES = 20
const DELAI_MS = 20_000
const STATUTS: readonly StatutSessionLive[] = ['preparation', 'en_cours', 'cloturee']

export type CodeErreurAttribution = CodeErreurLive | 'liste_indisponible'

export type ResultatAttributionLive<T> =
  | { ok: true; data: T }
  | { ok: false; code: CodeErreurAttribution; message: string }

const MISE_A_JOUR = 'Studia Live doit être mis à jour pour gérer l’attribution des sessions.'

const objet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const texte = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

function lireFormateur(v: unknown): { email: string | null; nom: string | null } | null {
  return objet(v) ? { email: texte(v.email), nom: texte(v.nom) } : null
}

function lireSession(v: unknown): SessionAttribuable | null {
  if (!objet(v) || typeof v.id !== 'string' || !UUID.test(v.id)) return null
  if (typeof v.code !== 'string' || typeof v.titre !== 'string') return null
  if (!STATUTS.includes(v.statut as StatutSessionLive)) return null
  return {
    id: v.id,
    code: v.code,
    titre: v.titre,
    formation_code: texte(v.formation_code),
    formation_label: texte(v.formation_label),
    date_formation: texte(v.date_formation),
    statut: v.statut as StatutSessionLive,
    formateur: lireFormateur(v.formateur),
  }
}

function lirePage(v: unknown): { total: number; sessions: SessionAttribuable[] } | null {
  if (!objet(v) || !Array.isArray(v.sessions) || typeof v.total !== 'number') return null
  const sessions = v.sessions.map(lireSession)
  // Une seule ligne hors contrat invalide la page : on n'affiche pas une liste tronquée en silence.
  if (sessions.some((s) => s === null)) return null
  return { total: v.total, sessions: sessions as SessionAttribuable[] }
}

/**
 * Toutes les sessions de la section Studia Academy, quel que soit leur état,
 * de la plus récente à la plus ancienne.
 *
 * @example
 * const r = await listerToutesSessionsLive()
 * if (r.ok) console.log(r.data.length)
 */
export async function listerToutesSessionsLive(): Promise<ResultatAttributionLive<SessionAttribuable[]>> {
  const config = configLancement()
  if (!config) return echec('non_configure')

  const sessions: SessionAttribuable[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await appelSigne(config, 'GET', `${BASE}/toutes?limite=${PAGE}&decalage=${sessions.length}`, '', DELAI_MS, lirePage)
    if (!r.ok) {
      // WHY: avant sa mise à jour, Studia Live prend « toutes » pour un
      // identifiant de session et répond 404 — ce n'est pas une panne.
      if (page === 0 && r.code === 'session_introuvable') return { ok: false, code: 'liste_indisponible', message: MISE_A_JOUR }
      return r
    }
    sessions.push(...r.data.sessions)
    if (r.data.sessions.length === 0 || sessions.length >= r.data.total) break
  }
  return { ok: true, data: sessions }
}

function lireAttribution(v: unknown): { email: string | null; nom: string | null } | null {
  return objet(v) && objet(v.session) ? lireFormateur(v.formateur) : null
}

/**
 * Confie une session en préparation au formateur de cette adresse. Rend le
 * formateur confirmé par Studia Live. Sans effet s'il l'anime déjà.
 *
 * WHY: l'adresse doit venir de la fiche collaborateur relue en base par
 * l'appelant — jamais du navigateur.
 *
 * @example
 * const r = await attribuerSessionLive(sessionId, { email: 'awa@exemple.test', prenom: 'Awa' })
 */
export async function attribuerSessionLive(
  sessionId: string,
  formateur: { email: string; prenom: string },
): Promise<ResultatAttributionLive<{ email: string | null; nom: string | null }>> {
  const config = configLancement()
  if (!config) return echec('non_configure')
  if (!UUID.test(sessionId)) return echec('session_introuvable')
  const corps = JSON.stringify({ email: formateur.email, prenom: formateur.prenom })
  return appelSigne(config, 'POST', `${BASE}/${sessionId}/formateur`, corps, DELAI_MS, lireAttribution)
}

/** Message d'un code d'erreur (pour un appelant qui n'a que le code). */
export function messageAttribution(code: CodeErreurAttribution): string {
  return code === 'liste_indisponible' ? MISE_A_JOUR : MESSAGES_ERREUR_LIVE[code]
}
```

- [ ] **Step 5 : Relancer le test**

Run: `npx vitest run src/lib/studia-live/attribution-api.test.ts`
Expected: PASS, 7 tests. Si `BASE` vaut autre chose que `/api/integrations/studia-academy/sessions`, corriger les adresses attendues dans le test d'après sa valeur réelle.

- [ ] **Step 6 : Typage et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx vitest run src/lib/studia-live 2>&1 | tail -4`
Expected: aucune erreur ; tous les tests du dossier passent.

```bash
git add src/lib/studia-live/pilotage.ts src/lib/studia-live/attribution-api.ts src/lib/studia-live/attribution-api.test.ts
git commit -m "feat(live): call Studia Live to list all sessions and assign a trainer"
```

---

### Task B4 : Table locale et action « attribuer »

**Files:**
- Create: `src/lib/studia-live/attributions.ts`
- Create: `src/lib/studia-live/attribution-actions.ts`

- [ ] **Step 1 : Écrire `attributions.ts`**

```ts
// ============================================
// Attributions de sessions Studia Live — table locale (serveur uniquement)
// ============================================
// live_sessions_attributions : qui a reçu quelle session, attribuée par qui et
// quand. Lue et écrite avec le service_role ; l'appelant vérifie les droits.

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { FormateurAttribuable, SessionAttribuable, StatutSessionLive } from './attribution-regles'

type Admin = ReturnType<typeof createAdminClient>
const TABLE = 'live_sessions_attributions'

export const MIGRATION_ATTRIBUTIONS =
  'Appliquez la migration 20261215120000_live_sessions_attributions.sql pour activer l’attribution.'

export interface Attribution {
  live_session_id: string
  code: string
  titre: string
  formation_label: string | null
  date_formation: string | null
  statut_live: StatutSessionLive
  collaborator_id: string
  attribue_le: string
}

const COLONNES = 'live_session_id, code, titre, formation_label, date_formation, statut_live, collaborator_id, attribue_le'

/** Collaborateurs actifs au rôle « formateur », par ordre alphabétique. */
export async function lireFormateurs(admin: Admin): Promise<FormateurAttribuable[]> {
  const { data } = await admin
    .from('collaborators')
    .select('id, full_name, email')
    .eq('role', 'formateur')
    .eq('is_active', true)
    .order('full_name')
  return (data ?? []).map((c) => ({ id: c.id as string, nom: c.full_name as string, email: (c.email as string | null) ?? null }))
}

/** Toutes les attributions. `erreur` est renseignée si la table manque. */
export async function lireAttributions(admin: Admin): Promise<{ attributions: Attribution[]; erreur: string | null }> {
  const { data, error } = await admin.from(TABLE).select(COLONNES)
  if (error) return { attributions: [], erreur: error.code === '42P01' ? MIGRATION_ATTRIBUTIONS : 'Lecture des attributions impossible.' }
  return { attributions: (data ?? []) as unknown as Attribution[], erreur: null }
}

/**
 * Enregistre (ou remplace) l'attribution d'une session, une fois confirmée
 * par Studia Live.
 */
export async function enregistrerAttribution(
  admin: Admin,
  session: SessionAttribuable,
  collaboratorId: string,
  adminId: string,
): Promise<boolean> {
  const { error } = await admin.from(TABLE).upsert(
    {
      live_session_id: session.id,
      code: session.code,
      titre: session.titre,
      formation_label: session.formation_label,
      date_formation: session.date_formation,
      statut_live: session.statut,
      collaborator_id: collaboratorId,
      attribue_par: adminId,
      attribue_le: new Date().toISOString(),
    },
    { onConflict: 'live_session_id' },
  )
  if (error) console.error(`[attribution] enregistrement impossible: ${error.code ?? ''}`)
  return !error
}

/**
 * Rafraîchit la copie d'affichage des sessions déjà attribuées, d'après la
 * liste reçue de Studia Live (titre, date, état). Ne change jamais le
 * formateur enregistré.
 */
export async function rafraichirAttributions(
  admin: Admin,
  attributions: Attribution[],
  sessions: SessionAttribuable[],
): Promise<void> {
  const parId = new Map(sessions.map((s) => [s.id, s]))
  for (const a of attributions) {
    const s = parId.get(a.live_session_id)
    if (!s) continue
    if (s.titre === a.titre && s.date_formation === a.date_formation && s.statut === a.statut_live && s.code === a.code) continue
    await admin
      .from(TABLE)
      .update({ code: s.code, titre: s.titre, formation_label: s.formation_label, date_formation: s.date_formation, statut_live: s.statut })
      .eq('live_session_id', a.live_session_id)
  }
}

/**
 * Sessions attribuées au compte connecté, s'il est un formateur désigné.
 * La fiche liée au compte l'emporte ; sinon celle de son e-mail confirmé,
 * encore libre (même règle que l'entrée dans Studia Live).
 *
 * @example
 * const sessions = await lireMesSessions()
 */
export async function lireMesSessions(): Promise<Attribution[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const fiche = async (): Promise<string | null> => {
    const liee = await admin
      .from('collaborators')
      .select('id')
      .eq('user_id', user.id)
      .eq('role', 'formateur')
      .eq('is_active', true)
      .maybeSingle()
    if (liee.data) return liee.data.id as string
    const email = user.email?.trim().toLowerCase()
    if (!email || !user.email_confirmed_at) return null
    const parEmail = await admin
      .from('collaborators')
      .select('id')
      .eq('email', email)
      .is('user_id', null)
      .eq('role', 'formateur')
      .eq('is_active', true)
      .maybeSingle()
    return (parEmail.data?.id as string | undefined) ?? null
  }

  const collaboratorId = await fiche()
  if (!collaboratorId) return []
  const { data } = await admin
    .from(TABLE)
    .select(COLONNES)
    .eq('collaborator_id', collaboratorId)
    .order('date_formation', { ascending: true, nullsFirst: false })
  return (data ?? []) as unknown as Attribution[]
}
```

- [ ] **Step 2 : Écrire `attribution-actions.ts`**

```ts
'use server'

// ============================================
// Action admin : attribuer une session Studia Live à un formateur
// ============================================
// 1. rôle admin effectif ; 2. fiche du formateur relue en base ; 3. appel
// signé à Studia Live ; 4. enregistrement local seulement si Studia Live
// confirme ; 5. e-mails. L'adresse envoyée ne vient jamais du navigateur.

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { createAdminClient } from '@/lib/supabase/admin'
import { attribuerSessionLive, listerToutesSessionsLive } from './attribution-api'
import { motifNonAttribuable, peutAttribuer, prenomDe } from './attribution-regles'
import { enregistrerAttribution, lireFormateurs } from './attributions'

type Echec = { ok: false; error: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const dateFr = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'date à préciser'

/**
 * Donne la main sur une session en préparation à un formateur désigné.
 * `avertissement` signale ce qui n'a pas abouti alors que l'attribution est faite.
 *
 * @example
 * await attribuerSession(sessionId, collaboratorId)
 */
export async function attribuerSession(
  sessionId: string,
  collaboratorId: string,
): Promise<{ ok: true; formateur: string; avertissement: string | null } | Echec> {
  const { userId } = await requireAdmin()
  if (!UUID.test(sessionId) || !UUID.test(collaboratorId)) return { ok: false, error: 'Session ou formateur introuvable.' }

  const admin = createAdminClient()
  const formateur = (await lireFormateurs(admin)).find((f) => f.id === collaboratorId)
  if (!formateur) return { ok: false, error: 'Ce collaborateur n’est pas un formateur actif.' }
  const motif = motifNonAttribuable(formateur)
  if (motif) return { ok: false, error: motif }

  // La session est relue dans Studia Live : titre, date et état ne viennent pas du navigateur.
  const liste = await listerToutesSessionsLive()
  if (!liste.ok) return { ok: false, error: liste.message }
  const session = liste.data.find((s) => s.id === sessionId)
  if (!session) return { ok: false, error: 'Session introuvable dans Studia Live. Actualisez la page.' }
  if (!peutAttribuer(session.statut)) return { ok: false, error: 'Cette session a déjà démarré : son animateur ne peut plus changer.' }

  const email = (formateur.email as string).trim().toLowerCase()
  const r = await attribuerSessionLive(sessionId, { email, prenom: prenomDe(formateur.nom) })
  if (!r.ok) return { ok: false, error: r.message }

  const avertissements: string[] = []
  const enregistree = await enregistrerAttribution(admin, { ...session, formateur: r.data }, collaboratorId, userId)
  if (!enregistree) {
    avertissements.push('La session est bien confiée au formateur dans Studia Live, mais Academy n’a pas pu l’enregistrer : relancez l’attribution.')
  }

  // E-mails : au nouveau formateur, et à l'ancien s'il était connu et différent.
  if (isEmailConfigured()) {
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
    const recu = await sendEmail({
      to: email,
      subject: `Une session vous est attribuée : ${session.titre}`,
      text: `Bonjour ${prenomDe(formateur.nom)},\n\nLa session « ${session.titre} » (${dateFr(session.date_formation)}, code ${session.code}) vous est attribuée.\nVous la retrouvez dans votre espace formateur : ${base}/professeur\n\n— Studia Academy`,
    })
    if (!recu) avertissements.push('L’e-mail au formateur n’est pas parti : prévenez-le vous-même.')
    const ancien = session.formateur?.email?.trim().toLowerCase()
    if (ancien && ancien !== email) {
      await sendEmail({
        to: ancien,
        subject: `Session réattribuée : ${session.titre}`,
        text: `Bonjour,\n\nLa session « ${session.titre} » (${dateFr(session.date_formation)}, code ${session.code}) est maintenant confiée à un autre formateur. Elle n’apparaît plus dans votre tableau de bord Studia Live.\n\n— Studia Academy`,
      })
    }
  } else {
    avertissements.push('L’envoi d’e-mails n’est pas configuré : prévenez le formateur vous-même.')
  }

  revalidatePath('/admin/studia-live/attribution')
  revalidatePath('/professeur')
  return { ok: true, formateur: formateur.nom, avertissement: avertissements.join(' ') || null }
}
```

- [ ] **Step 3 : Typage, lint et commit**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/studia-live`
Expected: aucune erreur.

```bash
git add src/lib/studia-live/attributions.ts src/lib/studia-live/attribution-actions.ts
git commit -m "feat(live): store assignments and add the assign server action"
```

---

### Task B5 : Onglet admin « Attribution »

**Files:**
- Create: `src/components/admin/LiveAttribution.tsx`
- Create: `src/app/(admin)/admin/studia-live/attribution/page.tsx`
- Modify: `src/components/admin/LiveSessionsList.tsx`

- [ ] **Step 1 : Écrire le composant**

```tsx
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Loader2, Search, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { attribuerSession } from '@/lib/studia-live/attribution-actions'
import {
  STATUT_SESSION_LABELS,
  aUnDoublonDeDate,
  ecartAnimateur,
  filtrerSessions,
  motifNonAttribuable,
  peutAttribuer,
  type AttributionResume,
  type FiltreSessions,
  type FormateurAttribuable,
  type SessionAttribuable,
  type StatutSessionLive,
} from '@/lib/studia-live/attribution-regles'

const STATUT_STYLES: Record<StatutSessionLive, string> = {
  preparation: 'bg-blue-50 text-blue-700',
  en_cours: 'bg-amber-50 text-amber-700',
  cloturee: 'bg-gray-100 text-gray-600',
}

const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : 'Date à préciser'

/**
 * Onglet « Attribution » : sessions Studia Live de la section Studia Academy,
 * avec leur animateur, et attribution d'une session en préparation à un
 * formateur désigné.
 *
 * @example
 * <LiveAttribution sessions={sessions} formateurs={formateurs} attributions={attributions} />
 */
export function LiveAttribution({
  sessions,
  formateurs,
  attributions,
}: {
  sessions: SessionAttribuable[]
  formateurs: FormateurAttribuable[]
  attributions: AttributionResume[]
}) {
  const router = useRouter()
  const [filtre, setFiltre] = useState<FiltreSessions>({ statut: 'preparation', recherche: '' })
  const [choix, setChoix] = useState<Record<string, string>>({})
  const [occupe, setOccupe] = useState<string | null>(null)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  const visibles = useMemo(() => filtrerSessions(sessions, filtre), [sessions, filtre])
  const parSession = useMemo(() => new Map(attributions.map((a) => [a.live_session_id, a.collaborator_id])), [attributions])
  const parId = useMemo(() => new Map(formateurs.map((f) => [f.id, f])), [formateurs])

  const attribuer = async (session: SessionAttribuable) => {
    const collaboratorId = choix[session.id]
    if (!collaboratorId) return
    setOccupe(session.id)
    setRetour(null)
    const r = await attribuerSession(session.id, collaboratorId)
    setOccupe(null)
    if (!r.ok) return setRetour({ ok: false, texte: r.error })
    setRetour({
      ok: !r.avertissement,
      texte: `« ${session.titre} » est confiée à ${r.formateur}.${r.avertissement ? ` ${r.avertissement}` : ' Un e-mail lui est envoyé.'}`,
    })
    router.refresh()
  }

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/studia-live" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
          Sessions clôturées
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Attribution des sessions</h1>
        <p className="text-sm text-gray-500">
          Sessions de Studia Live, section Studia Academy. Attribuer une session en donne la main au formateur : elle
          passe dans son tableau de bord Studia Live.
        </p>
      </div>

      {formateurs.length === 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Aucun formateur actif. Ajoutez-en dans{' '}
          <Link href="/admin/collaborateurs" className="font-medium underline">
            Collaborateurs
          </Link>
          , avec le rôle « formateur ».
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            aria-label="Rechercher une session"
            placeholder="Titre, code ou animateur"
            value={filtre.recherche}
            onChange={(e) => setFiltre({ ...filtre, recherche: e.target.value })}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filtrer par état"
          value={filtre.statut}
          onChange={(e) => setFiltre({ ...filtre, statut: e.target.value as FiltreSessions['statut'] })}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
        >
          <option value="toutes">Tous les états</option>
          {(Object.keys(STATUT_SESSION_LABELS) as StatutSessionLive[]).map((s) => (
            <option key={s} value={s}>
              {STATUT_SESSION_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {retour && (
        <p
          role="status"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-sm',
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-amber-200 bg-amber-50 text-amber-800',
          )}
        >
          {retour.texte}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-white">
        {visibles.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Aucune session ne correspond.</p>
        ) : (
          <ul className="divide-y">
            {visibles.map((s) => {
              const enregistre = parId.get(parSession.get(s.id) ?? '') ?? null
              const choisi = parId.get(choix[s.id] ?? '') ?? null
              const motif = choisi ? motifNonAttribuable(choisi) : null
              const doublon = choisi ? aUnDoublonDeDate(attributions, choisi.id, s.date_formation, s.id) : false
              return (
                <li key={s.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-gray-900">{s.titre}</p>
                      <p className="text-xs text-gray-500">
                        {date(s.date_formation)} · {s.formation_label ?? s.formation_code ?? 'Formation'} · code {s.code}
                      </p>
                      <p className="mt-1 text-xs text-gray-600">
                        Animateur : <strong>{s.formateur?.nom ?? s.formateur?.email ?? 'compte supprimé'}</strong>
                        {s.formateur?.nom && s.formateur.email ? ` (${s.formateur.email})` : ''}
                      </p>
                    </div>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUT_STYLES[s.statut])}>
                      {STATUT_SESSION_LABELS[s.statut]}
                    </span>
                  </div>

                  {ecartAnimateur(s, enregistre) && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      Attribuée ici à {enregistre?.nom}, mais Studia Live indique un autre animateur : il a été changé
                      directement dans Studia Live.
                    </p>
                  )}

                  {peutAttribuer(s.statut) && formateurs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Formateur pour ${s.titre}`}
                        value={choix[s.id] ?? ''}
                        onChange={(e) => setChoix({ ...choix, [s.id]: e.target.value })}
                        className="min-w-[200px] rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm"
                      >
                        <option value="">Choisir un formateur</option>
                        {formateurs.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nom}
                            {motifNonAttribuable(f) ? ' — sans e-mail' : ''}
                          </option>
                        ))}
                      </select>
                      <Button size="sm" disabled={!choisi || Boolean(motif) || occupe === s.id} onClick={() => attribuer(s)}>
                        {occupe === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="mr-1 h-4 w-4" />}
                        Attribuer
                      </Button>
                    </div>
                  )}
                  {motif && <p className="text-xs text-red-600">{motif}</p>}
                  {doublon && !motif && (
                    <p className="text-xs text-amber-700">Ce formateur a déjà une session ce jour-là. Vous pouvez tout de même l’attribuer.</p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2 : Écrire la page**

```tsx
export const dynamic = 'force-dynamic'
export const maxDuration = 60

import type { Metadata } from 'next'
import Link from 'next/link'
import { LiveAttribution } from '@/components/admin/LiveAttribution'
import { requireAdmin } from '@/lib/auth/require-admin'
import { listerToutesSessionsLive } from '@/lib/studia-live/attribution-api'
import { lireAttributions, lireFormateurs, rafraichirAttributions } from '@/lib/studia-live/attributions'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Attribution des sessions | Admin Studia Academy' }

/** Admin — attribuer les sessions Studia Live aux formateurs. */
export default async function AdminLiveAttributionPage() {
  // WHY: la page lit avec le service_role et appelle Studia Live : elle
  // vérifie le rôle elle-même, pas seulement le layout.
  await requireAdmin()
  const admin = createAdminClient()
  const [liste, formateurs, { attributions, erreur }] = await Promise.all([
    listerToutesSessionsLive(),
    lireFormateurs(admin),
    lireAttributions(admin),
  ])

  const probleme = !liste.ok ? liste.message : erreur
  if (probleme || !liste.ok) {
    return (
      <div className="space-y-3">
        <Link href="/admin/studia-live" className="text-sm text-gray-500 hover:text-gray-700">
          ← Sessions clôturées
        </Link>
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          {probleme}
        </div>
      </div>
    )
  }

  await rafraichirAttributions(admin, attributions, liste.data)
  return (
    <LiveAttribution
      sessions={liste.data}
      formateurs={formateurs}
      attributions={attributions.map((a) => ({
        live_session_id: a.live_session_id,
        collaborator_id: a.collaborator_id,
        date_formation: a.date_formation,
      }))}
    />
  )
}
```

- [ ] **Step 3 : Lien depuis la liste des sessions clôturées**

Dans `src/components/admin/LiveSessionsList.tsx`, repérer l'en-tête (titre de la page et bouton « Synchroniser avec Studia Live »). Ajouter `Link` de `next/link` et `UserCheck` de `lucide-react` aux imports s'ils manquent, puis, à côté du bouton de synchronisation, avec les mêmes classes de bouton secondaire que le dépôt utilise dans ce fichier :

```tsx
<Link
  href="/admin/studia-live/attribution"
  className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
>
  <UserCheck className="h-4 w-4" />
  Attribuer les sessions
</Link>
```

- [ ] **Step 4 : Typage, lint, écran**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/admin/LiveAttribution.tsx src/components/admin/LiveSessionsList.tsx "src/app/(admin)/admin/studia-live"`
Expected: aucune erreur.

Vérification à l'écran : `/admin/studia-live/attribution` avec un compte admin. Sans base locale ou sans liaison Studia Live configurée, la page affiche le message d'indisponibilité : le noter dans le compte rendu.

- [ ] **Step 5 : Commit**

```bash
git add src/components/admin/LiveAttribution.tsx "src/app/(admin)/admin/studia-live/attribution/page.tsx" src/components/admin/LiveSessionsList.tsx
git commit -m "feat(admin): add the session assignment tab"
```

---

### Task B6 : Carte « Mes sessions » du formateur

**Files:**
- Create: `src/components/studia-live/CarteMesSessions.tsx`
- Modify: `src/app/(professeur)/professeur/page.tsx`

- [ ] **Step 1 : Écrire la carte**

```tsx
import { CalendarDays, CheckCircle } from 'lucide-react'
import type { Attribution } from '@/lib/studia-live/attributions'

const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date à préciser'

const DERNIERES = 5

/**
 * Sessions Studia Live attribuées au formateur : celles à venir (les plus
 * proches d'abord), puis ses dernières sessions clôturées. Les sessions se
 * lancent depuis Studia Live, avec le bouton « Ouvrir Studia Live » voisin.
 *
 * @example
 * <CarteMesSessions sessions={await lireMesSessions()} />
 */
export function CarteMesSessions({ sessions }: { sessions: Attribution[] }) {
  const aVenir = sessions.filter((s) => s.statut_live !== 'cloturee')
  const closes = sessions
    .filter((s) => s.statut_live === 'cloturee')
    .sort((a, b) => (b.date_formation ?? '').localeCompare(a.date_formation ?? ''))
    .slice(0, DERNIERES)

  return (
    <section className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold font-heading text-gray-900">
        <CalendarDays className="h-5 w-5 text-[#e97e42]" />
        Mes sessions
      </h2>

      {sessions.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">Aucune session ne vous est attribuée pour le moment.</p>
      ) : (
        <>
          <h3 className="mt-4 text-sm font-semibold text-gray-700">À venir</h3>
          {aVenir.length === 0 ? (
            <p className="mt-1 text-sm text-gray-500">Aucune session à venir.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#f0ebe3]">
              {aVenir.map((s) => (
                <li key={s.live_session_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-gray-900">{s.titre}</span>
                    <span className="block text-xs capitalize text-gray-500">
                      {date(s.date_formation)}
                      {s.formation_label ? ` · ${s.formation_label}` : ''}
                    </span>
                  </span>
                  <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 font-mono text-xs font-semibold text-[#a84d16]">
                    {s.statut_live === 'en_cours' ? 'En cours · ' : ''}
                    {s.code}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {closes.length > 0 && (
            <>
              <h3 className="mt-5 text-sm font-semibold text-gray-700">Dernières sessions clôturées</h3>
              <ul className="mt-2 space-y-1.5">
                {closes.map((s) => (
                  <li key={s.live_session_id} className="flex items-center gap-2 text-sm text-gray-600">
                    <CheckCircle className="h-4 w-4 shrink-0 text-green-600" />
                    <span className="truncate">{s.titre}</span>
                    <span className="shrink-0 text-xs text-gray-400">{date(s.date_formation)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
```

- [ ] **Step 2 : Afficher la carte sur l'accueil formateur**

Dans `src/app/(professeur)/professeur/page.tsx` :

a) Imports :

```tsx
import { CarteMesSessions } from '@/components/studia-live/CarteMesSessions'
import { lireMesSessions, type Attribution } from '@/lib/studia-live/attributions'
```

b) Dans le composant de page, la branche qui rend `<AccueilFormateur liveDisponible={liveDisponible} />` devient :

```tsx
      return <AccueilFormateur liveDisponible={liveDisponible} sessions={await lireMesSessions()} />
```

c) La fonction `AccueilFormateur` reçoit `sessions` et rend la carte juste sous `<CarteStudiaLive … />` :

```tsx
function AccueilFormateur({ liveDisponible, sessions }: { liveDisponible: boolean; sessions: Attribution[] }) {
```

```tsx
      <CarteStudiaLive disponible={liveDisponible} />

      <div className="mt-6">
        <CarteMesSessions sessions={sessions} />
      </div>
```

d) Un formateur désigné qui a aussi activé les outils de professeur voit l'autre accueil (celui avec les quatre compteurs). Y afficher la même carte, juste sous `<CarteStudiaLive disponible={liveDisponible} />` (vers la ligne 113), seulement s'il est formateur désigné — la variable `formateur` est déjà calculée en tête de page :

```tsx
          {formateur && (
            <div className="mt-6">
              <CarteMesSessions sessions={await lireMesSessions()} />
            </div>
          )}
```

Si cet emplacement est dans du JSX où `await` n'est pas permis, lire `const mesSessions = formateur ? await lireMesSessions() : []` avant le `return` et passer `mesSessions`.

- [ ] **Step 3 : Typage, lint, écran**

Run: `npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/components/studia-live/CarteMesSessions.tsx "src/app/(professeur)/professeur/page.tsx"`
Expected: aucune erreur.

Vérification à l'écran : `/professeur` avec un compte formateur désigné. Sans base locale, le noter.

- [ ] **Step 4 : Commit**

```bash
git add src/components/studia-live/CarteMesSessions.tsx "src/app/(professeur)/professeur/page.tsx"
git commit -m "feat(live): show assigned sessions on the trainer home"
```

---

### Task B7 : Vérification d'ensemble et PR Academy

- [ ] **Step 1 : Suite complète**

Run: `npx vitest run 2>&1 | tail -5 ; npx tsc --noEmit -p . 2>&1 | grep -v "^.next/" ; npx eslint src/lib/studia-live src/components/admin src/components/studia-live "src/app/(admin)/admin/studia-live" "src/app/(professeur)" 2>&1 | grep -E "error|✖"`
Expected: tous les tests passent, aucune erreur.

- [ ] **Step 2 : Relire la spécification**

Pour chaque exigence de `docs/superpowers/specs/2026-11-30-attribution-sessions-live-design.md`, pointer la tâche et le fichier qui la réalisent. Vérifier en particulier : l'adresse envoyée à Studia Live vient de `lireFormateurs` (base), pas d'un argument du navigateur ; l'enregistrement local ne se fait qu'après la confirmation de Studia Live.

- [ ] **Step 3 : Pousser et ouvrir la PR**

```bash
git push https://github.com/FranckSowax/studiaacademy.git feature/attribution-sessions-live
gh pr create --repo FranckSowax/studiaacademy --base main --head feature/attribution-sessions-live --title "feat(live): attribution des sessions Studia Live aux formateurs"
```

Description en français : Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Dans « Risques », en premier : **(1) la PR Studia Live doit être fusionnée et déployée avant d'utiliser l'onglet** — sinon il affiche « Studia Live doit être mis à jour » ; **(2) la migration `20261215120000_live_sessions_attributions.sql` doit être appliquée avant la fusion**. Lister ce qui n'a pas été vérifié à l'écran.

- [ ] **Step 4 : Ne pas fusionner**

Attendre l'accord du propriétaire pour chacune des deux PR.

---

## Couverture de la spécification

| Exigence | Tâche |
|---|---|
| Studia Live : lister toutes les sessions de la section, tous états, avec l'animateur | A2, A3 |
| Studia Live : changer l'animateur, seulement en préparation | A2, A3 |
| Compte créé au besoin ; compte d'un autre type refusé, jamais modifié | A1, A2 |
| Session d'une autre section : introuvable | A2 |
| Demande répétée sans effet | A2 |
| Échanges signés, refusés sinon | A3 |
| Table locale `live_sessions_attributions` | B1, B4 |
| Formateurs attribuables : collaborateurs formateurs actifs avec e-mail | B2, B4, B5 |
| Onglet admin : liste, filtres, attribution, alerte de doublon, écart signalé | B2, B5 |
| Déroulé : droits, fiche relue, Studia Live, puis enregistrement, puis e-mails | B4 |
| Studia Live pas à jour : message dédié | B3, B5 |
| E-mail au formateur et à l'ancien formateur | B4 |
| Carte « Mes sessions », limitée aux sessions du formateur | B4, B6 |
| Messages d'erreur de la spécification | B3, B4 |
| Tests : règles, décodage des réponses, routes signées | A1–A3, B2, B3 |

**Écart assumé :** la spécification prévoit un e-mail « quand une session est retirée » ; il n'y a pas d'action « retirer sans réattribuer » (Studia Live exige toujours un animateur). L'e-mail part donc à l'ancien formateur lors d'une réattribution.
