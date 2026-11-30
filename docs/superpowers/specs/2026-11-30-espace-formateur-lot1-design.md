# Espace formateur — lot 1 : l'espace et ses notifications de session

Date : 2026-11-30 — Statut : validé à l'oral, à relire

Troisième chantier, livré en deux lots. Ce document couvre le lot 1. Le lot 2
(rémunération, messagerie avec l'administration, et leurs notifications) aura
sa propre spécification ; il ajoutera deux entrées au menu défini ici.

## Problème

L'espace `/professeur` a été conçu pour des enseignants en libre-service :
correction de copies, devoirs QCM, Kahoot, classes. Les formateurs désignés par
l'admin, qui animent les sessions Studia Live, n'y trouvent qu'un accueil
minimal : un bouton vers Studia Live et, depuis le chantier 2, une carte « Mes
sessions ». Ils n'ont ni vue de leurs résultats, ni liste de leurs
participants, ni alerte quand une session leur est confiée.

## Objectif

Faire de `/professeur` l'espace des formateurs de Studia Academy, sur le modèle
de l'espace étudiant : une vue d'ensemble avec indicateurs, leurs sessions et
leurs résultats, leurs participants, leurs ressources, et une cloche de
notifications.

## Décisions prises avec le propriétaire

- **QCM et Kahoot** : retirés du menu et de l'accueil. Rien n'est supprimé : le
  code, les données et les liens déjà envoyés aux élèves restent.
- **Public** : les formateurs désignés (collaborateur actif au rôle
  « formateur »). Le mode professeur en libre-service n'est plus proposé ; ceux
  qui l'ont déjà activé gardent leurs corrections de copies et leurs classes.
- **Modules** : Vue d'ensemble, Mes sessions, Mes participants, Ressources. Les
  outils IA ne sont pas au menu.
- **Notifications** dans l'espace seulement (pas d'e-mail en plus) : session
  attribuée ou retirée, rappel la veille, résultats disponibles.

## Hors périmètre

- Rémunération et messagerie (lot 2).
- Supprimer le code ou les données QCM et Kahoot.
- Modifier une session ou ses résultats : l'espace est en lecture seule.
- Export, statistiques comparées entre formateurs.
- Toute évolution de Studia Live.

## Qui voit quoi

Trois situations, décidées côté serveur à chaque page.

| Compte | Ce qu'il voit sur `/professeur` |
|---|---|
| Formateur désigné | l'espace formateur complet |
| Ancien « mode professeur » sans être formateur | la rubrique « Outils scolaires » seule (correction de copies, classes) |
| Formateur désigné qui avait aussi activé le mode professeur | l'espace formateur, plus la rubrique « Outils scolaires » |
| Tout autre compte connecté | un message : « Espace réservé aux formateurs de Studia Academy », avec un lien vers son tableau de bord |

- L'assistant d'activation du mode professeur n'est plus affiché, et son
  action serveur refuse toute nouvelle activation.
- Un administrateur n'a pas d'accès particulier à cet espace : il a le sien.

« Formateur désigné » reprend la règle existante (`estFormateurDesigne`,
`src/lib/studia-live/etat.ts`) : fiche collaborateur liée au compte, ou à
défaut fiche portant son e-mail confirmé et encore libre ; rôle formateur,
fiche active.

## QCM et Kahoot

- Les entrées « Devoirs QCM » et « Kahoot » disparaissent du menu ; les
  compteurs correspondants disparaissent de l'accueil.
- Les pages de gestion (`/professeur/qcm…`, `/professeur/kahoot…`) redirigent
  vers `/professeur`. On ne peut donc plus en créer depuis l'interface.
- Restent en place, inchangés : les pages publiques des élèves
  (`/devoir/[token]`, `/kahoot/[id]`, `/live/[code]`), les routes d'API, les
  tables. Un lien déjà envoyé continue de fonctionner.

## Habillage

Même structure que l'espace étudiant (`src/app/(dashboard)`) : menu latéral,
tiroir sur mobile, carte d'en-tête, rangée de tuiles d'indicateurs, cartes
blanches à bord `#f0ebe3`. Les couleurs et la marque « Studia Prof » actuelles
de l'espace professeur sont conservées.

Menu, dans l'ordre :

1. Vue d'ensemble — `/professeur`
2. Mes sessions — `/professeur/sessions`
3. Mes participants — `/professeur/participants`
4. Ressources — `/professeur/ressources`
5. Notifications — `/professeur/notifications`, avec le nombre de non lues

Rubrique « Outils scolaires », seulement pour un compte qui a un profil
professeur : Correction de copies, Mes classes.

En pied de menu : le bouton « Ouvrir Studia Live » existant, et le retour à
l'espace étudiant.

## Données

Aucune table nouvelle, aucune migration.

**Sessions à venir** : table `live_sessions_attributions` (chantier 2), lignes
du formateur dont l'état n'est pas clôturé et dont la date n'est pas passée.

**Sessions animées et résultats** : table `live_sessions_suivi`, qui garde
pour chaque session clôturée le résumé (`resume`) et le détail (`donnees`)
reçus de Studia Live, dont l'animateur (`donnees.formateur.email`), les
indicateurs et les participants.

Règle d'appartenance d'une session clôturée : **elle est à celui qui l'a
animée**, c'est-à-dire que l'e-mail de l'animateur dans `donnees` est celui de
la fiche du formateur (comparaison sans casse). Une session attribuée à un
formateur mais animée par un autre apparaît donc chez celui qui l'a animée.

Une session clôturée dont le détail n'a pas encore été rapatrié (`donnees`
nul) n'est attribuée à personne tant que la synchronisation ne l'a pas
complétée.

Un formateur dont la fiche n'a pas d'e-mail ne voit aucune session animée ;
l'écran le lui dit.

## Vue d'ensemble

- **En-tête** : la prochaine session (titre, date, formation, code) et le
  bouton « Ouvrir Studia Live ». Sans session à venir : « Aucune session
  prévue pour le moment ».
- **Six indicateurs** :

| Indicateur | Calcul |
|---|---|
| Sessions à venir | nombre de sessions à venir |
| Sessions animées | nombre de sessions clôturées qu'il a animées |
| Participants formés | somme des participants de ces sessions |
| Satisfaction moyenne | moyenne des satisfactions renseignées, pondérée par le nombre de participants |
| Réussite moyenne | idem sur la réussite |
| Participation moyenne | idem sur la participation |

  Une moyenne sans aucune donnée affiche « — », jamais 0.
- **Prochaines sessions** : les cinq plus proches.
- **Dernières sessions** : les cinq dernières clôturées, avec participants et
  réussite, chacune menant à sa page de résultats.

## Mes sessions

- Deux listes : « À venir » (plus proches d'abord) et « Passées » (plus
  récentes d'abord).
- Page de résultats d'une session clôturée, `/professeur/sessions/[id]` :
  - effectifs (inscrits, actifs, évalués) ;
  - réussite, participation, satisfaction, note finale moyenne ;
  - synthèse et recommandations calculées par Studia Live (priorités,
    conseils, atouts) ;
  - activités jouées, avec leur taux de bonne réponse ;
  - participants : prénom, réussite, participation, rang.
- Une session à venir n'a pas de page de résultats.

## Mes participants

- Une ligne par personne formée : prénom, nombre de sessions suivies,
  réussite moyenne, dernière session (titre et date).
- Une même personne est reconnue d'une session à l'autre par son adresse
  e-mail ; sans adresse, chaque participation compte pour une personne.
- Recherche par prénom. Tri par dernière session.

## Ressources

- Lien vers le catalogue des formations en ligne.
- Accès à Studia Live.
- Rappel en trois lignes du déroulé : la session est préparée dans Studia
  Live, lancée le jour dit, et ses résultats arrivent ici après la clôture.

## Notifications

Elles utilisent la table `notifications` et les règles d'accès existantes
(chacun ne lit que les siennes), comme l'espace étudiant.

| Événement | Déclencheur | Lien |
|---|---|---|
| Session attribuée | l'action d'attribution du chantier 2 | Mes sessions |
| Session retirée | la même action, pour l'ancien formateur | Mes sessions |
| Rappel la veille | la synchronisation nocturne des sessions Studia Live | Mes sessions |
| Résultats disponibles | la même synchronisation, quand le détail d'une session qu'il a animée vient d'être rapatrié | la page de résultats |

- Une notification n'est créée que pour un formateur qui a un compte (fiche
  liée à un utilisateur). Les autres n'en reçoivent pas ; l'e-mail
  d'attribution du chantier 2 leur parvient toujours.
- **Pas de doublon** : avant de créer un rappel ou une notification de
  résultats, on vérifie qu'il n'en existe pas déjà une du même type pour la
  même session et le même destinataire.
- L'échec d'une notification n'empêche jamais l'action qui la déclenche.
- Page Notifications : liste, « tout marquer comme lu », marquage à
  l'ouverture d'un lien. Le menu affiche le nombre de non lues.

## Sécurité et vie privée

- Toutes les lectures de sessions et de participants passent par le serveur
  avec le `service_role`, après vérification que le compte est un formateur
  désigné ; elles sont filtrées par l'e-mail de sa fiche, relu en base.
- La page de résultats refuse (404) une session qu'il n'a pas animée, même si
  son identifiant est connu.
- **Les adresses e-mail des participants ne sont jamais envoyées au
  navigateur du formateur** : elles servent, côté serveur, à regrouper les
  participations d'une même personne. Les réponses individuelles aux
  activités ne sont pas montrées non plus.
- L'admin garde l'accès complet dans son suivi (`/admin/studia-live`).

## Découpage du code

| Unité | Rôle |
|---|---|
| `src/lib/formateur/acces.ts` | qui est le compte : formateur désigné, ancien professeur, ni l'un ni l'autre ; fiche et e-mail du formateur |
| `src/lib/formateur/sessions-regles.ts` | règles pures : appartenance d'une session, indicateurs, moyennes pondérées, regroupement des participants |
| `src/lib/formateur/sessions.ts` | lecture des sessions à venir, animées, d'une session, des participants (serveur) |
| `src/lib/formateur/notifications.ts` | création sans doublon, lecture, marquage (serveur) |
| `src/components/formateur/…` | menu, tuiles, cartes, tableaux |
| `src/app/(professeur)/professeur/…` | pages : accueil, sessions, sessions/[id], participants, ressources, notifications |

Modifiés : le menu et l'habillage de l'espace professeur, l'accueil, l'action
d'attribution (`attribution-actions.ts`), la synchronisation (`suivi.ts`), les
pages QCM et Kahoot (redirection), l'action d'activation du mode professeur.

## Erreurs

- Synchronisation jamais faite ou table de suivi absente : les indicateurs
  affichent « — » et un message explique que les résultats arrivent après la
  première synchronisation.
- Fiche sans e-mail : message invitant à demander à l'administration de la
  compléter.

## Tests

- Règles pures : appartenance (casse, détail absent), indicateurs et moyennes
  pondérées (valeurs manquantes), sessions à venir et passées, regroupement
  des participants (avec et sans e-mail), absence de doublon de notification.
- Accès : les quatre situations du tableau « Qui voit quoi ».
- Vérification qu'aucune adresse de participant ne figure dans les données
  passées aux composants client.
- Vérification à l'écran des cinq pages.

## Mise en ligne

Aucune migration. Fusionner suffit. Le rappel de la veille dépend de la
tâche planifiée nocturne de synchronisation, déjà en place.
