# Admin — gestion des paiements, des inscriptions et des accès

Date : 2026-11-29 — Statut : validé à l'oral, à relire

Premier de trois chantiers. Les deux suivants (attribution des sessions aux
professeurs et intervenants, refonte de l'espace professeur) auront chacun
leur spécification.

## Problème

Le paiement Mobile Money en ligne fonctionne, mais l'admin ne le voit pas :

- aucune page ne lit `paiements_mobile_money` ni `fia_paiements` ;
- un dossier « à régulariser » (argent reçu, accès non ouvert) n'apparaît que
  dans les journaux du serveur ;
- sur une inscription, l'admin peut seulement valider ou refuser. Il ne peut ni
  inscrire quelqu'un à la main, ni retirer un accès ouvert, ni noter un
  remboursement ;
- la fiche utilisateur est en lecture seule.

## Objectif

Depuis l'admin, sans passer par la base :

1. suivre toutes les transactions Mobile Money et traiter celles qui posent
   problème ;
2. donner ou retirer l'accès à une formation en ligne ;
3. noter un remboursement et retirer l'accès correspondant.

## Hors périmètre

- Page de gestion des inscriptions Formations IA (`fia_inscriptions`). Leurs
  paiements apparaissent dans la page Paiements, en lecture et revérification.
- Calcul du chiffre d'affaires du tableau de bord (inchangé).
- Remboursement effectif : il se fait chez l'administrateur du portail. L'admin
  Studia ne fait que le noter.
- Événements en présentiel : confirmer et annuler une réservation existent déjà.

## Structure

Une page dédiée aux paiements, et les actions d'accès là où l'admin travaille
déjà. Écartés : un hub « Ventes » à onglets (refait des pages qui marchent) et
tout depuis la fiche utilisateur (oblige à chercher la personne avant de voir
un paiement).

| Écran | Changement |
|---|---|
| `/admin/paiements` | nouvelle page |
| `/admin/formations/inscriptions` | bouton « Inscrire quelqu'un », action « Retirer l'accès » |
| `/admin/users/[id]` | bloc « Accès » avec les deux mêmes actions |
| barre latérale admin | entrée « Paiements » après « Inscriptions » |

## Page Paiements

### Données

Une seule liste, construite côté serveur à partir des deux registres :

- `paiements_mobile_money` (cible : inscription en ligne ou réservation
  d'événement) ;
- `fia_paiements` (cible : inscription Formations IA).

Chaque ligne est ramenée à une forme commune :

| Champ | Source |
|---|---|
| origine | `inscription` ou `fia` (désigne le registre) |
| type | formation en ligne, événement, Formation IA |
| personne | nom et téléphone du dossier réglé |
| objet | titre de la formation ou de l'événement |
| montant facturé | `montant` |
| montant payé | `montant_paye` (vide tant que non confirmé) |
| opérateur | `methode` |
| statut affiché | voir ci-dessous |
| référence | `reference` |
| transaction | `reference_psp` |
| dates | `created_at`, `date_confirmation` |
| notes, réponse du portail | `notes`, `reponse_psp` (dans le détail) |

Statut affiché, dérivé de `statut` et `a_regulariser` :

| En base | Affiché |
|---|---|
| `en_attente` | En attente |
| `paye`, `a_regulariser = false` | Payé |
| `paye`, `a_regulariser = true` | À régulariser |
| `echec` | Échec |
| `rembourse` | Remboursé |

### Écran

- En tête, sur la période choisie : encaissé (somme des montants payés),
  nombre en attente, nombre à régulariser, nombre d'échecs.
- Filtres : statut affiché, type, période (défaut : 30 derniers jours),
  recherche sur nom, téléphone ou référence.
- Les dossiers à régulariser sont toujours listés en premier, quelle que soit
  la période.
- Tableau paginé (50 lignes), tri par date décroissante.
- Clic sur une ligne : panneau de détail avec les notes, la réponse brute du
  portail et les actions.

### Actions

Toutes sont des actions serveur réservées aux administrateurs.

**Revérifier** — sur une ligne en attente ou en échec. Appelle le même
contrôle que la page de retour et la tâche de fond (`verifierLigne`), sans le
plafond d'une vérification toutes les 3 s. Affiche le nouveau statut.

**Régulariser** — sur une ligne à régulariser. Motif obligatoire.

- Inscription en ligne : passe l'inscription à `active` (`granted_at`,
  `granted_by`), lève `a_regulariser`, ajoute le motif aux notes, envoie le
  message WhatsApp d'accès ouvert.
- Réservation d'événement : passe la réservation à `confirmed`, même suite.
- Formation IA : passe le dossier à `payee`, lève le drapeau.
- Refusée si le dossier cible est introuvable.

**Classer sans suite** — sur une ligne à régulariser dont l'accès a déjà été
réglé autrement. Motif obligatoire. Lève `a_regulariser` sans toucher au
dossier.

**Marquer remboursé** — sur une ligne payée ou à régulariser. Motif
obligatoire.

- Passe le paiement à `rembourse`, enregistre la date et l'auteur.
- Inscription en ligne active : accès retiré (statut `revoked`, voir plus bas).
- Réservation confirmée ou retenue : annulée, place libérée.
- Formation IA : dossier passé à `annulee`.
- Une ligne remboursée n'a plus d'action.

Chaque action filtre sur le statut lu, pour qu'un double clic ou deux admins
simultanés ne produisent qu'un seul effet.

## Accès aux formations en ligne

### Nouveau statut `revoked`

`formation_enrollments.status` accepte une cinquième valeur, `revoked`
(« Accès retiré »), distincte de `rejected` (demande refusée avant tout accès).

- La progression de l'élève est conservée.
- L'élève ne peut plus suivre la formation : `revoked` est traité partout
  comme une absence d'accès.
- Il peut refaire une demande, comme après un refus.
- La place est libérée (statut hors de `STATUTS_AVEC_PLACE`).
- Le motif est visible par l'élève sur la fiche de la formation, comme le
  motif d'un refus.

### Inscrire quelqu'un

Formulaire ouvert depuis la page Inscriptions ou depuis la fiche utilisateur
(personne déjà choisie dans ce cas).

- Personne : recherche par e-mail, nom ou téléphone parmi les comptes
  existants. Pas de création de compte ici.
- Formation : parmi les formations publiées.
- Motif : « Offert », ou « Payé hors ligne » avec montant et mode (espèces,
  transfert).
- Note facultative.
- Envoi d'un message WhatsApp d'accès ouvert si un numéro est connu (case
  cochée par défaut).

Effet : inscription créée ou mise à jour en `active`, avec `granted_at`,
`granted_by`, le mode et le montant. Refusé si la personne a déjà un accès
ouvert, ou si la formation à places limitées est complète.

### Retirer un accès

Sur une inscription `active` ou `completed`. Motif obligatoire. Passe
l'inscription à `revoked`, garde le motif dans `admin_note`. Pas de message
automatique : l'admin prévient la personne lui-même.

Un accès retiré peut être rouvert par « Inscrire quelqu'un ».

## Sécurité et traçabilité

- Lecture de la page et actions : administrateurs uniquement (`requireAdmin`
  sur la page, `assertAdmin` dans chaque action). Les agents et formateurs n'y
  ont pas accès.
- Les deux registres de paiement restent fermés aux clients (`service_role`
  seul) ; la page lit par le client admin côté serveur.
- Chaque action enregistre son auteur, sa date et son motif sur la ligne
  concernée.
- Aucun appel au portail depuis le navigateur.

## Base de données

Une migration, idempotente, sans perte de données :

- `formation_enrollments.status` accepte `revoked`. La table a été créée hors
  migrations : la contrainte actuelle est à lire en base avant d'écrire le
  `alter`.
- `paiements_mobile_money` et `fia_paiements` : colonnes `traite_par uuid` et
  `traite_le timestamptz` (auteur et date de la dernière action admin).
- Deux fonctions SQL, appelées par les actions, pour que paiement et dossier
  changent dans la même transaction : régulariser et rembourser, pour chacun
  des deux registres.

## Découpage du code

| Unité | Rôle |
|---|---|
| `src/lib/admin/paiements-regles.ts` | règles pures : statut affiché, actions permises selon l'état, forme commune d'une ligne, totaux |
| `src/lib/admin/paiements.ts` | lecture des deux registres et jointure des dossiers (serveur) |
| `src/lib/admin/paiements-actions.ts` | actions serveur : revérifier, régulariser, classer, rembourser |
| `src/lib/formations/acces-regles.ts` | règles pures : qui peut être inscrit, quel accès peut être retiré |
| `src/lib/formations/admin-actions.ts` | ajout de `grantEnrollment` et `revokeEnrollment` |
| `src/components/admin/PaiementsManager.tsx` | tableau, filtres, panneau de détail |
| `src/components/admin/InscrireQuelquUn.tsx` | formulaire d'inscription manuelle, partagé par les deux écrans |
| `src/app/(admin)/admin/paiements/page.tsx` | page |

## Erreurs

- Portail muet pendant une revérification : message « Le portail ne répond
  pas, réessayez », statut inchangé.
- Action sur une ligne déjà traitée par quelqu'un d'autre : « Ce paiement a
  déjà été traité. Actualisez la page. »
- Message WhatsApp non parti : l'action reste faite, l'admin est prévenu.

## Tests

- Règles pures (vitest) : statut affiché, actions permises pour chaque état,
  totaux de l'en-tête, transitions d'accès, `revoked` sans accès ni place.
- Actions serveur : refus sans droit admin, motif obligatoire, effet unique en
  cas de double appel.
- Vérification à l'écran de la page Paiements et des deux formulaires.

## Mise en ligne

1. Appliquer la migration sur la base de production.
2. Fusionner. Aucune variable d'environnement nouvelle.
