# Suivi après formation, lots 1 et 2 : ressources et relance de rattrapage

Date : 2026-12-17 — Statut : proposé, à relire

Premier de deux chantiers issus du dossier « Suivi après formation sur Studia
Live » (demandé par Scott, premier cas réel : atelier IA de la SOBRAGA du
20 novembre 2026, session `NXUPU9`). Le second chantier (suivi agrégé pour la
direction, calendrier automatique J+1 à J+30, tips, recommandations) fera
l'objet d'une autre spec.

## Problème

La page de compte rendu envoyée à la direction de la SOBRAGA promet :
« Chaque participant garde son espace sur Studia Live : il y retrouve les
exercices et les documents, et nous l'y relançons sur la tâche qu'il s'était
engagé à refaire. »

Aujourd'hui, dans Academy :

- un participant qui a donné un e-mail a bien un compte et voit sa session
  dans son tableau de bord (`live_participations`, `DashboardLiveSessions`),
  mais **aucune ressource** n'est attachée à une session ou à une entreprise ;
- la seule relance possible renvoie la page « finale » de Studia Live
  (`relancerParticipants`) : elle ne pose aucune question et n'enregistre
  aucune réponse ;
- un participant sans e-mail n'a aucun accès.

## Objectif

1. **Lot 1** : chaque session rattachée à une entreprise peut avoir un espace
   de ressources (fiche, demandes à copier, exercices, documents), consultable
   par les participants avec ou sans compte.
2. **Lot 2** : l'admin envoie une relance par e-mail aux participants ; chacun
   répond « fait », « pas encore » ou « j'ai besoin d'aide », et peut poser une
   question pour la clinique. L'admin voit les réponses dans le dossier de
   l'entreprise.

Critère de réussite pour la SOBRAGA : la phrase du compte rendu est vraie le
jour de l'envoi à la direction.

## Décisions proposées (à confirmer avec Scott)

- **Canal** : e-mail seul, avec l'expéditeur déjà configuré (`EMAIL_FROM`).
  Studia Live ne transmet aucun numéro de téléphone ; WhatsApp est hors
  périmètre.
- **Source des données** : Studia Live et Academy. Les données de l'espace
  `/atelier` sur Vercel ne sont pas rapatriées.
- **Participants sans e-mail** : un lien de partage de l'espace de ressources,
  que la direction transmet. Il ne donne accès qu'aux ressources.
- **Direction** : elle ne voit rien de nominatif. Dans ces deux lots, les
  réponses ne sont visibles que dans l'admin d'Academy.
- **Conservation** : les réponses sont supprimées avec le dossier de
  l'entreprise, et au plus tard 12 mois après la relance.
- **Aucun fichier interne réel d'un client** ne va dans un espace de
  ressources. Pour la SOBRAGA, seuls les documents du dossier
  `1_ressources_formation_sobraga/` (tous fictifs) sont chargés.

## Hors périmètre

- Suivi agrégé pour la direction, ajout au bilan `/bilan/[token]`.
- Calendrier automatique J+1 à J+30, tips, recommandations de formations.
- WhatsApp, collecte des numéros.
- Toute modification de Studia Live.
- Fusion des doublons en base : le dédoublonnage existant à l'affichage
  (`participantsEntreprise`) sert aussi à établir la liste des destinataires.

## Lot 1 : espace de ressources

### Modèle de données

Migration `20261225120000_formation_espaces.sql`. RLS activée sans politique
sur les deux tables, comme les autres tables `company_*` : tout passe par la
clé service.

`formation_espaces` — un espace par session rattachée :

| Colonne | Type | Rôle |
|---|---|---|
| `id` | uuid | clé |
| `company_session_id` | uuid, unique, FK `company_sessions` on delete cascade | session concernée |
| `titre` | text | ex. « Atelier d'initiation à l'IA · 20 novembre 2026 » |
| `introduction` | text, nullable | deux ou trois lignes en tête de page |
| `publie` | boolean, défaut false | l'espace n'est visible qu'une fois publié |
| `partage_empreinte` | text, nullable, unique | empreinte SHA-256 du jeton du lien de partage |
| `created_at`, `updated_at` | timestamptz | |

`formation_ressources` :

| Colonne | Type | Rôle |
|---|---|---|
| `id` | uuid | clé |
| `espace_id` | uuid, FK `formation_espaces` on delete cascade | |
| `groupe` | enum `fiche`, `demandes`, `exercices`, `documents` | rubrique d'affichage |
| `titre` | text | |
| `texte` | text, nullable | consigne ou note (texte brut) |
| `demandes` | jsonb, défaut `[]` | liste de textes, chacun avec un bouton « Copier » |
| `fichier_chemin` | text, nullable | chemin dans le bucket privé |
| `fichier_nom` | text, nullable | nom affiché au téléchargement |
| `ordre` | integer | tri dans la rubrique |

Fichiers : bucket Supabase privé `formation-ressources`, 10 Mo au plus par
fichier, types acceptés pdf, txt, csv, xlsx, docx. Aucune URL publique : le
téléchargement passe par une route qui vérifie l'accès puis redirige vers une
URL signée de 5 minutes.

### Accès participant

Une seule page, `/ressources/[jeton]`, `noindex`, lecture seule. Le jeton est
soit le jeton de partage de l'espace, soit le jeton personnel d'une relance
(lot 2). Les deux suivent `bilan-jeton.ts` : 43 caractères, seule l'empreinte
est stockée.

- Jeton inconnu, espace non publié ou lien révoqué : page « lien
  indisponible », sans autre information.
- Limitation de débit par adresse IP avec `consumeRateLimit`, comme le bilan
  public.
- Participant connecté : la carte de sa session dans
  `DashboardLiveSessions` affiche un bouton « Mes ressources » quand un espace
  publié existe pour cette session. Une route serveur vérifie que le compte a
  une ligne `live_participations` pour le code de la session, puis affiche la
  même page sans jeton (`/dashboard/ressources/[espaceId]`).

Contenu de la page, dans cet ordre : titre et introduction, la fiche, les
demandes prêtes à l'emploi, les exercices, les documents. Chaque demande a un
bouton « Copier ». En pied de page, une phrase dit à quoi sert la page et qui
voit quoi.

### Admin

Nouvelle section « Ressources et suivi » dans le dossier de l'entreprise
(`admin/entreprise/[id]`), placée après `EntrepriseSessions`. Pour chaque
session rattachée :

- créer l'espace, modifier titre et introduction, publier ou dépublier ;
- ajouter une ressource : rubrique, titre, texte, fichier facultatif, et une
  zone « demandes, une par ligne » ;
- ajouter plusieurs fichiers d'un coup dans la rubrique « documents » ;
- supprimer une ressource, changer l'ordre par boutons monter/descendre ;
- générer, copier ou révoquer le lien de partage (le jeton en clair n'est
  affiché qu'à la génération) ;
- ouvrir l'aperçu de la page participant.

Toutes les actions sont des actions serveur derrière `requireAdmin()`, dans
`src/lib/entreprise/ressources-actions.ts`. Un rappel fixe est affiché
au-dessus du formulaire : « N'ajoutez jamais un document interne réel du
client. »

### Contenu SOBRAGA à charger

Saisi par l'admin avec le formulaire, à partir de
`1_ressources_formation_sobraga/` :

- fiche : `fiche_copilot_chat_sobraga.pdf` ;
- demandes : les 10 demandes de la liste `reflexe` ;
- exercices : « Premiers pas », « Exercice 1 » (2 étapes) et les 6 cas métier
  `t12` à `t78`, chacun avec son introduction, ses demandes et sa note ;
- documents : les 9 documents fictifs (txt et csv, plus les xlsx).

## Lot 2 : relance de rattrapage

### Modèle de données

Migration `20261226120000_formation_relances.sql`, mêmes règles RLS.

`formation_relances` — une ligne par envoi :

| Colonne | Type | Rôle |
|---|---|---|
| `id` | uuid | clé |
| `espace_id` | uuid, FK `formation_espaces` on delete cascade | |
| `objet` | text | objet de l'e-mail |
| `message` | text | corps saisi par l'admin |
| `par` | uuid, FK `profiles` on delete set null | admin qui a envoyé |
| `created_at` | timestamptz | |

`formation_relance_destinataires` — une ligne par personne et par envoi :

| Colonne | Type | Rôle |
|---|---|---|
| `id` | uuid | clé |
| `relance_id` | uuid, FK on delete cascade | |
| `participant_cle` | text | clé de `participantsEntreprise` |
| `prenom` | text, nullable | |
| `email` | text | |
| `jeton_empreinte` | text, unique | jeton personnel |
| `envoye` | boolean | accepté par Resend |
| `reponse` | enum `fait`, `pas_encore`, `aide`, nullable | |
| `repondu_le` | timestamptz, nullable | |
| `tache` | text, nullable | tâche refaite ou point bloquant, 300 caractères |
| `temps_avant_min`, `temps_apres_min` | integer, nullable | seulement si « fait » |
| `question_clinique` | text, nullable | 500 caractères |

`formation_desinscriptions` : `email` (minuscule, clé primaire), `created_at`.
Une adresse présente ici ne reçoit plus aucune relance, quelle que soit
l'entreprise.

### Destinataires

Calculés par une fonction pure dans `src/lib/entreprise/relance-regles.ts` :

1. participants de la session, dédoublonnés par `participantsEntreprise` ;
2. gardés seulement s'ils ont un e-mail valide ;
3. retirés s'ils sont désinscrits ou si leur compte est un compte d'équipe ;
4. pour un second envoi : seulement ceux qui n'ont pas répondu au premier.

Avant l'envoi, l'admin voit le décompte : destinataires, sans e-mail,
désinscrits. Il y a deux envois au plus par espace, espacés d'au moins 7 jours.

### Envoi

Action serveur `envoyerRelance(espaceId, { objet, message }, confirme)` dans
`src/lib/entreprise/relance-actions.ts` :

- `requireAdmin()`, espace publié exigé, confirmation explicite exigée ;
- 100 destinataires au plus par envoi ;
- un jeton personnel par destinataire, e-mails envoyés un par un avec
  `sendEmail` (texte et HTML) ;
- chaque ligne garde `envoye` vrai ou faux ; le bilan affiché à l'admin donne
  le nombre d'envois acceptés et refusés.

L'e-mail contient : le message de l'admin, un bouton « Ouvrir mes ressources »,
la question « Avez-vous refait votre tâche avec Copilot Chat ? » avec trois
liens, et un lien de désinscription. Les liens de réponse mènent à
`/ressources/[jeton]`, avec la réponse choisie en paramètre.

Texte proposé pour la SOBRAGA (modifiable avant l'envoi) :

> Objet : Atelier IA du 20 novembre : vos ressources, et où en êtes-vous ?
>
> Bonjour [prénom],
>
> Vous retrouvez ici la fiche, les 10 demandes prêtes à l'emploi, les exercices
> et les documents de l'atelier. À la fin de la séance, vous aviez choisi une
> tâche à refaire avec Copilot Chat. Où en êtes-vous ? Votre réponse nous aide
> à préparer la prochaine séance de questions-réponses.

### Réponse du participant

Sur `/ressources/[jeton]` ouvert avec un jeton personnel, un bloc « Où en
êtes-vous ? » apparaît au-dessus des ressources :

- trois boutons : « C'est fait », « Pas encore », « J'ai besoin d'aide » ;
- si « fait » : la tâche, le temps sans IA et le temps avec IA (facultatifs) ;
- si « aide » : ce qui bloque (facultatif) ;
- dans tous les cas : « Une question pour la séance de questions-réponses ? »
  (facultatif).

Règles :

- **l'ouverture du lien n'enregistre rien** : les messageries ouvrent les liens
  pour les analyser. Le paramètre du lien ne fait que présélectionner un
  bouton ; la réponse est enregistrée à la validation du formulaire ;
- la réponse reste modifiable tant que le lien est valide (60 jours après
  l'envoi) ;
- une réponse « aide » envoie un e-mail au responsable du dossier de
  l'entreprise, avec le prénom et ce qui bloque ;
- la désinscription se fait sur une page de confirmation à un bouton, et
  n'empêche pas de consulter les ressources.

### Admin

Dans la section « Ressources et suivi » du dossier :

- bouton « Relancer les participants », avec le décompte, l'objet et le
  message modifiables, et une case de confirmation ;
- après l'envoi : envoyés, répondus, répartition fait / pas encore / aide,
  temps avant et après déclarés (médianes) ;
- la liste des réponses, avec prénom, réponse, tâche et question ;
- la liste des questions pour la clinique, copiable d'un bloc.

Cette liste nominative n'existe que dans l'admin d'Academy. Elle n'est ni
exportée ni reprise dans le bilan de la direction.

## Données personnelles

- Pied de la page participant : « Cette page est réservée aux participants de
  la formation. Vos réponses sont lues par l'équipe Studia Academy. Votre
  entreprise ne reçoit que des chiffres d'ensemble, jamais votre nom. »
- Lien de désinscription dans chaque e-mail.
- La suppression du dossier d'une entreprise supprime espaces, ressources,
  relances et réponses (cascade) ; les fichiers du bucket sont supprimés par
  la même action.
- Purge à 12 mois : ajoutée à la tâche nocturne existante
  (`studia-live/jobs/sync`), qui efface les lignes de
  `formation_relance_destinataires` de plus de 12 mois.
- Aucune adresse ni contenu de réponse dans les journaux serveur.

## Erreurs

- E-mail non configuré (`isEmailConfigured()` faux) : le bouton de relance est
  désactivé avec l'explication.
- Envoi partiel : l'admin voit le nombre de refus ; il n'y a pas de nouvel
  essai automatique. Le second envoi autorisé reprend les non-répondants, donc
  aussi les refus.
- Fichier refusé (taille ou type) : message clair, rien n'est enregistré.
- Session détachée de l'entreprise : l'espace et ses relances sont supprimés
  (cascade). L'action de détachement demande une confirmation quand un espace
  existe.

## Tests

- Règles pures (Vitest) : calcul des destinataires (doublons, sans e-mail,
  désinscrits, second envoi), médianes des temps, validation des jetons.
- Actions serveur, sur le modèle de `dossier-actions.test.ts` : refus sans
  admin, refus sans confirmation, plafond de 100, espace non publié, limite de
  deux envois.
- Accès public : jeton inconnu, espace dépublié, lien expiré, ouverture du lien
  sans enregistrement de réponse.
- Vérification dans l'aperçu local avec une entreprise et une session de test.

## Ordre de livraison

1. Migration et admin du lot 1, page `/ressources/[jeton]`, bouton du tableau
   de bord.
2. Chargement du contenu SOBRAGA, publication, lien de partage transmis à la
   direction.
3. Migration et admin du lot 2, bloc de réponse, désinscription.
4. Envoi de la relance SOBRAGA, avec la date de la clinique si elle est fixée.

## À vérifier avant de commencer

- Dans l'admin de production : la session `NXUPU9` est rattachée au dossier
  SOBRAGA, et le nombre de participants avec e-mail.
- `live_participations.session_code` permet bien de retrouver la session
  (`live_sessions_suivi`) pour le bouton du tableau de bord.
