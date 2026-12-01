# Diagnostic IA entreprise — lot 3 : synthèse, réponses, exports, propositions

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformer les réponses collectées en trois choses : une synthèse pour la direction (agrégats seulement), un tableau de bord complet pour l'équipe Studia (pistes, cas candidats, liste des réponses, exports), et des propositions de formation versées dans le dossier entreprise existant.

**Architecture:** Deux modules purs testés portent toute la logique : `synthese.ts` (agrégats, avec une vue « direction » qui ne contient aucune donnée individuelle et une vue « studia » complète) et `propositions-diagnostic.ts` (signaux → propositions). Les pages et actions ne font que lire, appeler ces modules et afficher. Les propositions vont dans `company_proposals` avec l'origine `diagnostic` : bilan et devis existants prennent la suite.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (service_role), Vitest, Tailwind.

Spécification : `docs/superpowers/specs/2026-12-01-diagnostic-ia-entreprise-design.md` (§ 3.3, 6.3, 7, 11).
Branche : `feature/diagnostic-ia-lot3`, partie de `main` (lots 1 et 2 fusionnés). **Aucune migration** : l'origine `diagnostic` de `company_proposals` est déjà dans la migration du lot 1.

## Règles du dépôt

- Pas d'`origin` : `git push https://github.com/FranckSowax/studiaacademy.git <branche>`. Ne jamais fusionner sans accord.
- Commits en anglais (Conventional Commits), terminés par `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Jamais `.claude/launch.json` ni `motion/`.
- Chaque action et route admin commence par `await requireAdmin()`.
- TDD pour toute logique : test d'abord, vu en échec, puis code.
- Textes d'interface en français avec accents, sans emoji.

## À lire avant de commencer

`src/lib/diagnostic-ia/{referentiels,baremes,fiche,catalogue,reponse,collecte,lecture,admin-actions,messages}.ts`,
`src/lib/entreprise/{propositions,proposition-actions,analyse}.ts`, `src/components/admin/{DiagnosticRelecture,EntreprisePropositions}.tsx`,
`src/components/diagnostic-ia/{SuiviDemande,PartageQuestionnaire}.tsx`, `src/app/entreprise/diagnostic/page.tsx`,
`src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx`, `src/lib/studia-live/export-csv.ts`,
`src/app/api/admin/studia-live/[id]/export/route.ts`.

## Règles de confidentialité (à tenir dans le code, testées)

1. La **vue direction** ne contient : aucune fonction, aucun texte libre (tâche libre, résultat idéal, question, département saisi à la main), aucune réponse individuelle, aucun identifiant de navigateur.
2. Un département de **moins de 3 répondants retenus** est fondu dans « Autres services » (heures et répondants additionnés). Si « Autres services » lui-même compte moins de 3 répondants, ses heures restent dans les totaux mais sa ligne n'est pas affichée.
3. En dessous de **3 réponses retenues au total**, la vue direction vaut `null` : l'écran dit « Pas encore assez de réponses pour une synthèse (3 au minimum). »
4. Une réponse **incohérente** (`incoherente = true`) est exclue de tous les agrégats des deux vues ; la vue studia en donne le nombre et la liste.
5. Les tâches libres sont regroupées côté direction sous le libellé de la tâche du catalogue à laquelle elles sont rattachées, ou sous « Autres tâches » (`id === 'custom'`).
6. Pistes de solution et cas candidats : vue studia uniquement.

---

### Task 1 : Lecture des réponses

**Files:** Create `src/lib/diagnostic-ia/reponses-lecture.ts` (+ test).

- `interface LigneReponse { id: string; departement_id: string; departement_libre: string | null; contenu: ContenuReponse; total_heures: number; incoherente: boolean; envois: number; recue_le: string }`
- `lireReponses(admin, diagnosticId): Promise<{ reponses: LigneReponse[]; erreur: boolean; tronque: boolean }>` : lit `company_diagnostic_responses` par pages de 1 000 (`.order('recue_le').range(debut, debut + 999)`), jusqu'à 5 000 lignes (`tronque: true` au-delà). Une erreur de lecture donne `erreur: true` et la liste lue jusque-là.
- `contenuLisible(v): v is ContenuReponse` : garde minimale (objet, `tasks` tableau, `fonction` chaîne, `level` nombre) ; une ligne illisible est ignorée, jamais une exception.
- Tests avec faux client : pagination (2 500 lignes → 3 lectures), erreur, ligne illisible ignorée, troncature.

Commit : `feat(api): read diagnostic responses in pages`

---

### Task 2 : Synthèse (module pur)

**Files:** Create `src/lib/diagnostic-ia/synthese.ts` (+ test).

```ts
export const SEUIL_REPONDANTS = 3
export const ID_AUTRES_SERVICES = 'autres'

export interface LigneComptee { id: string; label: string; valeur: number }

export interface SyntheseDirection {
  repondants: number            // réponses retenues (cohérentes)
  heuresParAn: number
  jours: number                 // joursDeTravail(heuresParAn)
  potentielMoyen: number        // moyenne des potentiels des tâches, arrondie
  tachesFortPotentiel: number   // tâches de potentiel >= 70
  departements: { id: string; label: string; repondants: number; effectif: number | null; heures: number }[]
  taches: { id: string; label: string; citations: number; heures: number; potentielMoyen: number }[]  // 10 premières par heures
  difficultes: LigneComptee[]   // valeur = heures des tâches concernées
  sources: LigneComptee[]       // idem
  interets: LigneComptee[]      // valeur = nombre de personnes
  formats: LigneComptee[]
  freins: LigneComptee[]
  niveaux: LigneComptee[]       // NIVEAUX_IA, id en chaîne
}

export interface SyntheseStudia extends Omit<SyntheseDirection, 'departements'> {
  departements: SyntheseDirection['departements']   // SANS fusion : tous les départements, plus une ligne « Autre » par libellé libre normalisé
  incoherentes: number
  pistes: { id: PisteId; label: string; heures: number; taches: number }[]
  casCandidats: { label: string; custom: boolean; departement: string; fonction: string; heures: number; potentiel: number; ideal: string }[]  // 12 premiers par heures × potentiel
  questions: string[]           // questions libres non vides
}

export function synthesePourDirection(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): SyntheseDirection | null
export function synthesePourStudia(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): SyntheseStudia
```

Règles de calcul :
- Écarter d'abord les réponses `incoherente`.
- Libellé d'une tâche : celui du catalogue pour un `id` connu ; « Autres tâches » pour `custom` ou un `id` absent du catalogue. Une tâche libre rattachée à une tâche du catalogue compte dans cette tâche.
- `citations` : nombre de répondants ayant cité la tâche (une fois par réponse).
- Libellés des intérêts : `catalogue.interets_libelles[id] ?? INTERETS.label`. Libellés des autres listes : les référentiels. Les listes ne gardent que les lignes de valeur > 0, triées par valeur décroissante.
- `effectif` : celui de la fiche ; `null` pour « Autres services » et pour un département « Autre ».
- Pistes (une tâche peut déclencher plusieurs pistes ; `heures` = somme des heures des tâches concernées) :

| Piste | Libellé | Se déclenche si la tâche a |
|---|---|---|
| `collecte` | Collecte et consolidation | souhait `rassembler`, ou difficulté `ressaisir` ou `rassembler`, ou source `papier` |
| `redaction` | Rédaction assistée | souhait `premier_jet`, ou difficulté `rediger` |
| `analyse` | Calculs et analyse | souhait `calculs`, ou difficulté `calculer` |
| `alertes` | Alertes et suivi | souhait `alerter` |
| `diffusion` | Diffusion et collaboration | souhait ou difficulté `diffuser` |
| `recherche` | Recherche d'information | souhait ou difficulté `retrouver` |

Tests obligatoires (jeu de 6 réponses écrit à la main dans le test, dont une incohérente, une « Autre », une tâche libre rattachée et une tâche `custom`) :
- totaux, potentiel moyen, tâches à fort potentiel ;
- fusion d'un département de 2 répondants dans « Autres services », et masquage de la ligne si « Autres services » a moins de 3 répondants (ses heures restant dans `heuresParAn`) ;
- `null` sous 3 réponses retenues ;
- **anti-fuite** : chaque réponse du jeu porte des sentinelles (`fonction: 'SENTINELLE-FONCTION-n'`, `ideal: 'SENTINELLE-IDEAL-n'`, `question: 'SENTINELLE-QUESTION-n'`, tâche libre `'SENTINELLE-TACHE-n'`, `deptLibre: 'SENTINELLE-DEPT-n'`, `cid`) ; `JSON.stringify(synthesePourDirection(...))` ne doit contenir aucune occurrence de `SENTINELLE` ni aucun `cid` ;
- la vue studia contient bien pistes, cas candidats (ordre heures × potentiel), questions, nombre d'incohérentes ;
- chaque règle de piste.

Commit : `feat(api): aggregate diagnostic responses for management and for the team`

---

### Task 3 : Propositions de formation (module pur)

**Files:** Create `src/lib/diagnostic-ia/propositions-diagnostic.ts` (+ test).

```ts
export interface PropositionDiagnostic { titre: string; justification: string; score: number }
export function proposerFormations(s: SyntheseStudia): PropositionDiagnostic[]
```

`part(n) = n / s.repondants`. Une règle « ≥ 25 % » se lit `part(...) >= 0.25`. Ordre de sortie : score décroissant, l'initiation toujours en premier.

| Proposition (titre exact) | Condition | Score |
|---|---|---|
| `Atelier d'initiation : regagner du temps sur vos tâches réelles` | toujours | 100 |
| `Tableurs et gros fichiers : consolider, fiabiliser, analyser` | intérêt `chiffres` ≥ 25 % **et** piste `analyse` ou `collecte` avec des heures | part de l'intérêt × 100 |
| `Rédaction assistée : rapports, procédures, e-mails` | intérêt `redaction` ≥ 25 % **et** piste `redaction` avec des heures | idem |
| `Alertes et relances : suivre le travail de l'équipe` | intérêt `organisation` ≥ 25 % **et** piste `alertes` avec des heures | idem |
| `Réunions efficaces et comptes rendus` | intérêt `reunions` ≥ 25 % | idem |
| `Zéro ressaisie : formulaires, consolidation, alertes` | intérêt `automatiser` ≥ 25 % | idem |
| `Atelier métier <département> : vos tâches les plus lourdes` | pour chaque département de la fiche ayant ≥ 3 répondants, 4 au plus (les plus lourds en heures) | 60 |
| `Programme référents : former vos relais internes` | intérêt `referent` cité par ≥ 2 personnes | 55 |
| `Clinique à 30 jours : lever les blocages après l'atelier` | frein « Je ne sais pas par où commencer » ou « Peur de faire des erreurs » ≥ 25 % | 50 |

Les scores calculés sont arrondis et bornés entre 26 et 99. La justification est une phrase chiffrée, par exemple : « 12 personnes sur 26 veulent rédiger plus vite ; 1 840 h par an de tâches de rédaction. » Aucun prix (les prix viennent de `tarifs.ts` au devis). Si `s.repondants < 3` : liste vide.

Tests : une ligne du tableau par test (déclenchée / non déclenchée), l'ordre, la borne des scores, la liste vide sous 3 répondants, aucun montant ni « FCFA » dans les textes.

Commit : `feat(api): turn diagnostic signals into training proposals`

---

### Task 4 : Actions admin

**Files:** Modify `src/lib/diagnostic-ia/admin-actions.ts` (+ test), `src/lib/entreprise/propositions.ts` (type `origine`).

- `Proposition.origine` devient `'analyse' | 'manuelle' | 'diagnostic'`. Vérifier que `enregistrerAnalyse` ne retire que les propositions d'origine `analyse` (c'est déjà le cas) ; ajouter un test qui le garantit pour une proposition d'origine `diagnostic`.
- `proposerFormationsDiagnostic(id): Promise<{ ok: true; ajoutees: number; mises_a_jour: number; retirees: number } | Echec>` :
  1. `requireAdmin()` ; la demande doit être `publie` ou `clos` (sinon « Publiez le questionnaire avant de proposer des formations. ») ;
  2. `lireReponses` ; en cas d'erreur de lecture : « Les réponses sont illisibles pour le moment. » ;
  3. `synthesePourStudia` ; moins de 3 répondants retenus : « Il faut au moins 3 réponses cohérentes. » ;
  4. `proposerFormations`, puis écriture dans `company_proposals` pour `company_id` de la demande, toutes en `type: 'sur_mesure'`, `catalogue_ref: null`, `origine: 'diagnostic'`, `cree_par: userId` :
     - clé d'une proposition : `cleProposition` (titre normalisé) ;
     - nouvelle → insérée ; existante `proposee` d'origine `diagnostic` → justification et score mis à jour ; existante retenue, écartée ou d'une autre origine → non touchée ;
     - une proposition `proposee` d'origine `diagnostic` que le nouveau calcul ne reprend plus → retirée ;
     - erreur `23514` (contrainte d'origine absente en base) → « Appliquez la migration 20261218120000_company_diagnostics.sql pour activer les propositions issues du diagnostic. » ;
  5. `revalidatePath` de la fiche du diagnostic et de `/admin/entreprise/<company_id>`.
- `supprimerReponse(id, reponseId)` : `requireAdmin()` ; supprime la ligne **seulement si** elle appartient à ce diagnostic (`.eq('id', reponseId).eq('diagnostic_id', id)`) ; « Réponse introuvable. » si aucune ligne supprimée.
- Tests : refus d'un non-admin avant tout accès à la base pour les deux actions ; chaque branche ci-dessus ; une réponse d'un autre diagnostic n'est pas supprimée.

Commit : `feat(api): propose trainings from a diagnostic and delete a duplicate response`

---

### Task 5 : Exports

**Files:** Create `src/lib/diagnostic-ia/export.ts` (+ test), `src/app/api/admin/diagnostics/[id]/export/route.ts` (+ test).

- `exporterCsv(reponses, fiche, catalogue): string` : une ligne par tâche, séparateur `;`, `BOM` et `celluleCsv` de `src/lib/studia-live/export-csv.ts` (qui neutralise les formules). Colonnes : reçue le · département · fonction · niveau · tâche · tâche libre (oui/non) · fréquence · durée · heures par an · potentiel · sources · difficultés · forme · destinataires · souhaits · résultat idéal · intérêts · formats · freins · question · incohérente (oui/non) · envois. Libellés lisibles (référentiels), listes jointes par ` | `.
- `exporterJson(reponses): string` : tableau des `contenu` avec `recue_le`, `incoherente`, `envois` ; **sans `cid`**.
- `nomFichier(nomEntreprise, extension)` : `diagnostic-<slug>-<AAAA-MM-JJ>.<ext>`, slug ASCII.
- Route `GET /api/admin/diagnostics/[id]/export?format=csv|json` : `requireAdmin()` d'abord ; 404 si identifiant invalide ou demande introuvable ; 409 si aucune réponse ; en-têtes `Content-Disposition: attachment`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
- Tests : une cellule commençant par `=`, `+`, `-` ou `@` est neutralisée ; pas de `cid` dans le JSON ; non-admin refusé ; formats ; 404 et 409.

Commit : `feat(api): export diagnostic responses as CSV and JSON for admins`

---

### Task 6 : Écrans

**Files:** Create `src/components/diagnostic-ia/SyntheseDirection.tsx`, `src/components/admin/DiagnosticSynthese.tsx`, `src/components/admin/DiagnosticReponses.tsx` ; modify `src/components/diagnostic-ia/SuiviDemande.tsx`, `src/app/entreprise/diagnostic/page.tsx`, `src/app/(admin)/admin/entreprise/diagnostics/[id]/page.tsx`, `src/components/admin/EntreprisePropositions.tsx`.

Un composant partagé `BarresComptees` (dans `src/components/diagnostic-ia/`) affiche une `LigneComptee[]` en barres horizontales proportionnelles, chaque barre ayant son libellé et sa valeur en texte (pas d'information portée par la seule couleur), dans une liste accessible.

**Gérant** — `SyntheseDirection({ synthese }: { synthese: SyntheseDirection | null })`, composant serveur, affiché par `SuiviDemande` sous le partage pour `publie` et `clos` :
- `null` → « Pas encore assez de réponses pour une synthèse (3 au minimum). »
- sinon : titre « Ce que vos équipes nous ont dit » ; quatre chiffres clés (répondants, heures par an, jours de travail, potentiel moyen sur 100) ; « Les tâches qui pèsent le plus » (tableau : tâche, personnes, heures par an) ; « Par département » (tableau : département, répondants, effectif, heures) ; puis « Ce qui coûte le plus », « D'où vient l'information », « Sujets à approfondir », « Formats préférés », « Freins » en `BarresComptees` ; mention finale « Synthèse établie sur des réponses anonymes. Les départements de moins de 3 répondants sont regroupés. »
- La page `src/app/entreprise/diagnostic/page.tsx` lit les réponses et calcule `synthesePourDirection` **côté serveur** ; seul l'objet agrégé est passé aux composants. Aucune réponse brute ne doit atteindre un composant client.

**Admin** — dans la fiche `[id]/page.tsx`, pour `publie` et `clos`, sous le partage :
- `DiagnosticSynthese({ synthese }: { synthese: SyntheseStudia })` (serveur) : les mêmes blocs que la direction, sans fusion des départements, plus « Pistes de solution » (`BarresComptees` en heures), « Cas candidats pour l'atelier » (tableau : tâche, département, fonction, heures, potentiel, résultat idéal), « Questions posées » (liste), et le nombre de réponses incohérentes écartées.
- Barre d'actions : bouton « Proposer des formations » (client, appelle `proposerFormationsDiagnostic`, affiche « n ajoutée(s), n mise(s) à jour, n retirée(s) » et un lien « Voir le dossier de l'entreprise » vers `/admin/entreprise/<company_id>`), liens « Exporter en CSV » et « Exporter en JSON ».
- `DiagnosticReponses({ diagnosticId, reponses })` (client) : tableau des réponses (reçue le, département, fonction, heures, tâches, incohérente, envois) avec un bouton « Supprimer » par ligne (`window.confirm('Supprimer cette réponse ? Cette action est définitive.')`, puis `supprimerReponse`). Les textes libres passent par JSX uniquement.
- Si la lecture des réponses a échoué ou est tronquée : bandeau d'avertissement explicite au-dessus de la synthèse.

**Dossier entreprise** — `EntreprisePropositions.tsx` : une proposition d'origine `diagnostic` porte la mention « Issue du diagnostic IA » (même style que « Ajoutée à la main »).

Vérification : `npx tsc --noEmit`, `npx eslint` sur les fichiers touchés, `npx vitest run`. À l'écran : page de travail provisoire non committée avec des données fictives (une douzaine de réponses), parcourue à 375 px et à 1 280 px, puis supprimée ; dire ce qui a été vu et ce qui ne l'a pas été.

Commit : `feat(builder): show the diagnostic synthesis to managers and admins`

---

### Task 7 : Relecture, PR

- Relecture indépendante du diff `main..HEAD`, avec en priorité : fuite d'une donnée individuelle vers le gérant (objet passé aux composants, seuils), contrôle d'accès des exports et des actions, suppression d'une réponse d'un autre diagnostic, écrasement de propositions déjà décidées.
- `npx tsc --noEmit && npx vitest run` propres.
- Après accord de l'utilisateur : pousser et ouvrir la PR vers `main` (français, Contexte / Changements / Tests effectués / Risques, terminée par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`).

## Relecture du plan face à la spécification

| Spécification | Tâche |
|---|---|
| § 6.3 agrégats direction, seuil de 3, aucune donnée individuelle, incohérentes exclues | 2, 6 |
| § 3.3 tableau de bord complet, liste brute, suppression d'un doublon, incohérentes signalées | 2, 4, 6 |
| § 3.3 export CSV et JSON | 5 |
| § 7 signaux, correspondance, écriture dans `company_proposals`, aucun prix | 3, 4 |
| § 11 tests de la synthèse, des propositions, des accès | 2, 3, 4, 5 |

Écarts assumés :
- Les propositions issues du diagnostic sont toutes « sur mesure » : le rattachement à une formation publiée se fait à la main dans le dossier entreprise (action « lier une formation » existante). Le rattachement automatique par secteur de la spécification § 7.3 supposerait une correspondance entre intérêts et formations qui n'existe pas dans le catalogue.
- La vue direction ne détaille pas les départements par tâche, pour ne pas réduire l'anonymat.
