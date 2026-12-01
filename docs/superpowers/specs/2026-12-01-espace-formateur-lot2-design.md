# Espace formateur — lot 2 : rémunération, messagerie, notifications

Date : 2026-12-01 — Statut : choix par défaut proposés, à valider avant la fusion

Suite du lot 1 (`2026-11-30-espace-formateur-lot1-design.md`), qui a livré l'espace
`/professeur` des formateurs désignés. Ce lot ajoute deux entrées au menu du
formateur, « Rémunération » et « Messages », un espace « Formateurs » côté admin,
et les notifications qui vont avec.

## Choix retenus (par défaut, modifiables avant la fusion)

| Sujet | Choix |
|---|---|
| Mode de rémunération | Un forfait en FCFA par session Studia Live animée, saisi par l'admin. Plus des lignes libres (libellé, date, montant) pour le reste : présentiel, préparation, prime. |
| Qui est payé pour une session | Le formateur qui l'a **animée** (adresse enregistrée par Studia Live), à défaut celui à qui elle était **attribuée**. |
| Statuts | « À payer », puis « Payé » (date de paiement, référence facultative). « Annulé » pour une erreur : la ligne disparaît chez le formateur mais reste dans l'historique admin. |
| Messagerie | Un seul fil par formateur avec l'administration. Texte seul, sans pièce jointe. |
| Qui répond côté équipe | Les admins (`requireAdmin`). Les agents de la messagerie WhatsApp n'y ont pas accès. |
| Formateur sans compte | Ses rémunérations sont enregistrées, mais il ne peut ni lire ni écrire de message : l'admin le voit et ne peut pas lui écrire. |
| Notifications formateur | Dans l'espace (comme le lot 1) : nouvelle rémunération, paiement effectué, nouveau message. |
| Notifications admin | Un compteur de messages non lus dans le menu admin, et un WhatsApp à l'équipe (`STUDIA_TEAM_PHONE`) au premier message non lu d'un fil. |

## Hors périmètre

- Paiement réel du formateur (virement, Mobile Money) : l'admin note seulement qu'il a payé.
- Taux horaire et calcul automatique : la durée réelle d'une session n'est pas connue.
- Relier une session en présentiel à une fiche formateur (le formateur n'y est qu'un nom libre).
- Pièces jointes, accusés de lecture détaillés, messages entre formateurs.
- Factures, attestations, export comptable.

## Formateur

### Menu

Deux entrées entre « Ressources » et « Notifications » : **Rémunération**
(`/professeur/remuneration`) et **Messages** (`/professeur/messages`). L'entrée
Messages porte le nombre de messages non lus, comme Notifications.

### Rémunération

- Trois chiffres : **à payer**, **payé cette année**, **payé au total** (FCFA,
  `formatNumber`).
- Liste des lignes non annulées, les plus récentes d'abord : date, libellé
  (titre de la session ou texte libre), montant, statut ; pour une ligne payée,
  la date de paiement et la référence.
- Aucune ligne : « Vos rémunérations apparaîtront ici dès que l'administration
  les aura enregistrées. »
- Lecture seule.

### Messages

- Le fil, du plus ancien au plus récent, avec l'auteur (« Vous » ou
  « Studia Academy ») et l'heure (fuseau de Libreville).
- Un champ d'envoi (2 000 caractères au plus) et « Envoyer ».
- Ouvrir la page marque comme lus les messages de l'administration.
- La page se recharge seule toutes les 30 secondes tant qu'elle est ouverte et
  visible.

## Admin

### Liste des formateurs — `/admin/formateurs`

Une ligne par fiche au rôle « formateur » (actives d'abord) : nom, compte relié
ou non, sessions animées, montant à payer, messages non lus. Lien vers la fiche.

Entrée « Formateurs » dans le menu admin, après « Collaborateurs », avec le
nombre total de messages non lus.

### Fiche — `/admin/formateurs/[id]`

1. **En-tête** : nom, e-mail, WhatsApp, compte relié ou non, totaux à payer et payé.
2. **Sessions animées sans rémunération** : les sessions Studia Live clôturées
   animées par ce formateur qui n'ont pas encore de ligne active, avec un champ
   montant et « Enregistrer ».
3. **Rémunérations** : toutes les lignes, y compris annulées (grisées). Pour une
   ligne à payer : « Marquer payé » (date, du jour par défaut, et référence
   facultative) et « Annuler ». Pour une ligne payée : « Annuler le paiement »
   (repasse à payer). Formulaire « Ajouter une ligne libre » (libellé, date,
   montant).
4. **Messages** : le même fil que le formateur voit, avec un champ d'envoi.
   Ouvrir la fiche marque comme lus les messages du formateur. Si la fiche n'a
   pas de compte : le champ est désactivé, avec « Ce formateur n'a pas encore
   de compte : il ne pourrait pas lire votre message. »

## Règles

- **Montants** : entiers FCFA, de 1 à 10 000 000.
- **Une seule ligne active par session** (non annulée) : une contrainte en base
  l'impose ; enregistrer une seconde fois pour la même session est refusé avec
  « Cette session a déjà une rémunération. »
- Une ligne de session garde une copie du titre et de la date : la fiche et la
  session peuvent changer ensuite.
- **Animateur d'une session** : celui de `live_sessions_suivi.donnees.formateur.email`,
  comparé sans tenir compte de la casse à l'e-mail des fiches ; s'il n'est pas
  connu, la fiche de `live_sessions_attributions`. Une session sans l'un ni
  l'autre n'est proposée à personne.
- **Transitions** : à payer → payé ; payé → à payer (annulation du paiement) ;
  à payer → annulé ; payé → annulé. Une ligne annulée ne change plus.
- **Message** : 1 à 2 000 caractères après suppression des espaces en bord.
  Trente messages par heure et par auteur au plus.

## Notifications

| Événement | Destinataire | Titre | Lien |
|---|---|---|---|
| Rémunération enregistrée (session ou ligne libre) | formateur | « Nouvelle rémunération : <montant> FCFA » | `/professeur/remuneration` |
| Ligne marquée payée | formateur | « Paiement effectué : <montant> FCFA » | `/professeur/remuneration` |
| Message de l'administration | formateur | « Nouveau message de Studia Academy » | `/professeur/messages` |
| Message d'un formateur | équipe | WhatsApp « Nouveau message de <nom> dans l'espace formateur » | — |

- Les notifications formateur passent par `notifierCollaborateur` du lot 1
  (formateur sans compte : aucune notification, sans erreur).
- **Messages sans avalanche** : une notification « Nouveau message » n'est créée
  que s'il n'en existe pas déjà une non lue pour ce formateur ; le WhatsApp à
  l'équipe ne part qu'au premier message non lu d'un fil.
- L'échec d'une notification ou d'un WhatsApp n'empêche jamais l'action.

## Données

Une migration. RLS activée sans politique, droits retirés à `anon` et
`authenticated` : tout passe par le serveur, après contrôle du compte.

**`formateur_remunerations`** : `id`, `collaborator_id` (→ `collaborators`,
`on delete restrict`), `live_session_id` (uuid, facultatif), `libelle`,
`date_prestation`, `montant` (entier, contrôle 1 à 10 000 000), `statut`
(`a_payer | paye | annule`), `paye_le`, `reference_paiement`, `cree_par`,
`created_at`, `updated_at` (déclencheur). Index unique partiel sur
`live_session_id` quand il est renseigné et que le statut n'est pas `annule`.

**`formateur_messages`** : `id`, `collaborator_id` (→ `collaborators`,
`on delete restrict`), `auteur` (`formateur | admin`), `auteur_user_id`,
`corps` (1 à 2 000 caractères), `lu_le`, `created_at`. Index sur
`(collaborator_id, created_at)` et index partiel des non lus.

## Sécurité

- Côté formateur, tout passe par `lireAccesFormateur()` : un compte qui n'est
  pas formateur désigné est redirigé, et seules les lignes et messages de **sa**
  fiche sont lus (`collaborator_id` relu en base, jamais reçu du navigateur).
- Côté admin, chaque page et chaque action commence par `requireAdmin()`.
- Les montants et statuts ne sont jamais acceptés du formateur.
- Les messages s'affichent en texte (JSX), jamais en HTML.

## Découpage du code

| Unité | Rôle |
|---|---|
| `src/lib/formateur/remuneration-regles.ts` | règles pures : montant, transitions, totaux, animateur d'une session |
| `src/lib/formateur/remuneration.ts` | lectures serveur (formateur, admin, sessions sans rémunération) |
| `src/lib/formateur/remuneration-actions.ts` | actions admin : enregistrer, ligne libre, payé, annuler |
| `src/lib/formateur/messages-regles.ts` | règles pures : corps, non-lus, regroupement par jour |
| `src/lib/formateur/messages.ts` | lectures serveur du fil et des non-lus |
| `src/lib/formateur/messages-actions.ts` | envoyer (formateur, admin), marquer lu |
| `src/app/(professeur)/professeur/{remuneration,messages}` | pages formateur |
| `src/app/(admin)/admin/formateurs/{,[id]}` | pages admin |
| `src/components/formateur/…`, `src/components/admin/…` | tableaux, fil, formulaires |

Modifiés : `acces-regles.ts` (menu), `TeacherSidebar` et le layout (deux
compteurs), le menu admin, la page Notifications (déjà compatible avec des
liens `/professeur/…`).

## Erreurs

- Migration non appliquée : chaque page affiche « Appliquez la migration
  20261219120000_formateur_remuneration_messages.sql pour activer cette page. »
- Lecture impossible : message « momentanément indisponible », jamais un faux zéro.

## Tests

- Règles pures : montants, transitions, totaux (année, à payer, annulées
  exclues), animateur (casse, repli sur l'attribution, aucun), corps de
  message, non-lus.
- Actions : refus d'un non-admin et d'un non-formateur avant tout accès à la
  base ; un formateur ne lit et n'écrit que dans son fil ; seconde rémunération
  pour une même session refusée ; notifications créées sans doublon ; WhatsApp
  à l'équipe au premier non-lu seulement ; un échec d'envoi n'empêche pas
  l'action.
- Vérification à l'écran des quatre pages sur des données fictives.

## Mise en ligne

Une migration, à appliquer avant la fusion. Aucune variable nouvelle.
