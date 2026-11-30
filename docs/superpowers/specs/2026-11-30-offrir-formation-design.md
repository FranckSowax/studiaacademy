# Offrir une formation

Date : 2026-11-30 — Statut : validé à l'oral, à relire

## Problème

On ne peut s'inscrire que pour soi. Quelqu'un qui veut offrir une formation à
un proche, ou une entreprise qui veut l'offrir à plusieurs personnes, doit
passer par l'équipe.

## Objectif

Un bouton « Offrir cette formation » sur la fiche d'une formation en ligne et
d'un événement en présentiel payant. L'acheteur saisit un ou plusieurs
bénéficiaires, paie le total en Mobile Money ; chaque bénéficiaire reçoit par
e-mail et par WhatsApp un lien personnel pour activer son cadeau.

## Décisions prises avec le propriétaire

- **Qui offre** : un client, sur le site, qui paie pour un ou plusieurs
  proches. Pas d'envoi de cadeau gratuit depuis l'admin.
- **Activation** : par lien personnel. Le bénéficiaire active lui-même.
- **Plusieurs bénéficiaires** par cadeau, payés en une fois ; chacun a son
  message et son lien.

## Hors périmètre

- Cadeau gratuit offert par l'admin (« Inscrire quelqu'un » existe déjà pour
  un compte existant).
- Formations IA.
- Bon cadeau d'un montant libre, non lié à une formation.
- Envoi programmé à une date choisie.
- Paiement en espèces : un cadeau est payé avant d'être annoncé.

## Parcours de l'acheteur

1. Sur la fiche, le bouton « Offrir cette formation » ouvre un formulaire. Il
   n'apparaît que si la formation est payante, publiée, et si le paiement
   Mobile Money intégré est actif.
2. Il saisit :
   - **ses coordonnées** : nom, numéro WhatsApp, e-mail ;
   - **de 1 à 10 bénéficiaires** : prénom, nom, et au moins un moyen de le
     joindre (e-mail ou numéro WhatsApp ; les deux de préférence) ;
   - **un mot personnel** facultatif, 500 caractères, commun à tous.
3. Le formulaire affiche le total : prix × nombre de bénéficiaires.
4. Il paie par le parcours Mobile Money existant (redirection vers la page de
   paiement, puis page de vérification).
5. Paiement confirmé : la page de vérification lui confirme l'envoi, et il
   reçoit un récapitulatif par e-mail et WhatsApp avec la liste des
   bénéficiaires.

Aucun compte n'est demandé à l'acheteur.

Contrôles avant paiement, côté serveur :

- le prix est relu en base, jamais pris du formulaire ;
- le total doit tenir dans les bornes du Mobile Money (100 à 500 000 FCFA) ;
  sinon le formulaire demande de réduire le nombre de bénéficiaires ;
- deux bénéficiaires ne peuvent pas avoir la même adresse e-mail ni le même
  numéro dans un même cadeau ;
- événement : il doit rester assez de places pour tous les bénéficiaires ; les
  places sont retenues à ce moment ;
- limite de fréquence par adresse IP, comme les autres formulaires publics.

## Parcours du bénéficiaire

Le lien ouvre `/cadeau/<jeton>`, page à son nom : la formation, « de la part
de … », le mot personnel, et le bouton « Activer mon cadeau ».

**Formation en ligne**

- Il doit être connecté ; sinon il est envoyé à la connexion ou à
  l'inscription, puis ramené sur son cadeau.
- L'activation ouvre l'accès (inscription `active`) pour le compte connecté.
- S'il a déjà accès à cette formation, rien n'est consommé : la page le lui
  dit et invite à contacter l'équipe pour réattribuer le cadeau.
- Si la formation est à places limitées et complète, l'activation est
  refusée avec le message habituel ; le cadeau reste disponible.

**Événement en présentiel**

- Aucun compte n'est demandé. Il confirme ou corrige son prénom, son nom et
  son numéro WhatsApp.
- L'activation crée sa réservation, déjà confirmée et payée. Sa place a été
  retenue à la commande : elle n'est pas décomptée une seconde fois.
- Un numéro qui a déjà une réservation pour cet événement est refusé, comme
  pour une réservation ordinaire.
- Le lien n'est plus activable après la date de l'événement.

Dans les deux cas : un lien ne sert qu'une fois ; une fois activé, la page
affiche « Cadeau activé » et mène à la formation ou rappelle la date.

## Messages envoyés

Tous partent après la confirmation du paiement, jamais avant.

| Destinataire | Canal | Contenu |
|---|---|---|
| Chaque bénéficiaire | e-mail et WhatsApp, selon ce qui a été saisi | qui lui offre quelle formation, le mot personnel, son lien |
| Acheteur | e-mail et WhatsApp | confirmation du paiement, liste des bénéficiaires |

- Un envoi qui échoue n'annule rien : le résultat de chaque canal est
  enregistré, et l'admin peut renvoyer.
- Le mot personnel est inséré comme texte, jamais comme mise en forme.

## Bilan envoyé à l'acheteur

Demande ajoutée par le propriétaire : celui qui offre reçoit par e-mail un
bilan de la progression et de l'activité de ses bénéficiaires.

- **Rythme** : un e-mail par semaine tant qu'un bénéficiaire est en cours,
  puis un dernier, qui clôt le suivi, uniquement quand TOUS les bénéficiaires
  non annulés ont activé leur cadeau ET terminé. Tant qu'un bénéficiaire n'a
  pas activé ou n'a pas terminé, le rythme hebdomadaire normal continue.
- **Pas d'e-mail pour rien** : une semaine sans aucun fait nouveau
  (activation, leçon terminée, quiz passé, formation terminée) ne produit pas
  d'envoi.
- **Un seul e-mail par cadeau**, qui récapitule tous ses bénéficiaires.
- **Contenu, par bénéficiaire** :
  - cadeau pas encore activé, ou activé le … ;
  - formation en ligne : leçons terminées sur le total et pourcentage, leçons
    terminées depuis le dernier bilan, date de la dernière activité, dernier
    score de quiz s'il y en a un, « Formation terminée le … » le cas échéant ;
  - événement : place confirmée ou non.
- **Arrêt** : après le bilan final, ou six mois après le paiement. Un cadeau
  annulé ou remboursé n'en reçoit plus.
- **Sans adresse e-mail de l'acheteur**, aucun bilan n'est envoyé : le
  formulaire le précise à côté du champ, qui reste facultatif.
- **Déclencheur** : la tâche planifiée nocturne déjà en place. Le bilan part
  donc au plus tôt sept jours après le paiement, puis tous les sept jours.

**Le bénéficiaire en est informé.** La page de son cadeau indique, avant
l'activation : « {acheteur} recevra chaque semaine un bilan de votre
progression dans cette formation. » Le bilan ne contient que ce qui est listé
ci-dessus : ni ses réponses, ni ses documents, ni ses autres formations.

Deux colonnes sur `cadeaux` : `dernier_bilan_le` et `bilans_clos`.

## Paiement

Le paiement d'un cadeau est une ligne du registre `paiements_mobile_money`,
avec une nouvelle cible `cadeau`. Il suit donc tout ce qui existe : contrôle
du montant, tâche de réconciliation, page Paiements de l'admin.

- **Confirmé au bon montant** : le cadeau passe « payé », les messages
  partent.
- **Montant insuffisant** : le paiement est « à régulariser », rien n'est
  envoyé ; l'admin tranche dans la page Paiements. S'il régularise, le cadeau
  passe « payé » et les messages partent.
- **Échec ou expiration** : le cadeau est annulé et, pour un événement, les
  places retenues sont libérées. Un paiement qui arriverait après cette
  annulation est signalé « à régulariser ».
- **Remboursement noté par l'admin** : les liens non encore activés sont
  désactivés (et leurs places libérées pour un événement). Les cadeaux déjà
  activés ne sont pas retirés automatiquement : ils sont listés dans la note
  du paiement pour que l'équipe décide.

## Données

Deux tables nouvelles, écrites et lues par le serveur seul.

**`cadeaux`** — une ligne par achat.

| Colonne | Rôle |
|---|---|
| `cible_type`, `formation_id`, `session_id` | ce qui est offert : `formation` en ligne ou `evenement` |
| `acheteur_nom`, `acheteur_phone`, `acheteur_email` | l'acheteur |
| `message` | mot personnel |
| `prix_unitaire`, `nb_beneficiaires`, `montant` | figés à la commande |
| `statut` | `en_attente_paiement`, `paye`, `annule` |

**`cadeaux_beneficiaires`** — une ligne par bénéficiaire.

| Colonne | Rôle |
|---|---|
| `cadeau_id` | l'achat |
| `prenom`, `nom`, `email`, `phone` | le bénéficiaire |
| `jeton_hash` | empreinte du jeton du lien ; le jeton lui-même n'est jamais stocké |
| `statut` | `en_attente` (pas encore payé), `envoye`, `active`, `annule` |
| `email_envoye`, `whatsapp_envoye`, `envoye_le` | résultat des envois |
| `active_le`, `active_par` | activation, et compte qui a activé (en ligne) |
| `enrollment_id`, `reservation_id` | ce que l'activation a créé |

Registre des paiements : `cible_type` accepte `cadeau`, et la fonction de
confirmation sait passer un cadeau à « payé » dans la même transaction.

**Jeton** : 32 octets aléatoires. Il est tiré au moment de l'envoi et ne vit
que dans le lien ; la base n'en garde que l'empreinte. Un renvoi par l'admin
tire un nouveau jeton, ce qui invalide l'ancien lien.

## Admin

- **Page Paiements** : le paiement d'un cadeau y figure avec le type
  « Cadeau », le nom de l'acheteur et la formation.
- **Page Cadeaux** (`/admin/cadeaux`) : liste des achats payés ou en attente,
  et pour chacun ses bénéficiaires avec leur état et le résultat des envois.
  - *Renvoyer* les messages à un bénéficiaire non activé (nouveau lien).
  - *Corriger* ses coordonnées avant de renvoyer.
- Entrée « Cadeaux » dans la barre latérale, après « Paiements ».
- Réservé aux administrateurs.

## Sécurité et vie privée

- Le montant vient de la base ; le navigateur n'envoie aucun prix.
- Les bénéficiaires ne sont contactés qu'après un paiement confirmé : le
  formulaire ne peut pas servir à envoyer des messages à des tiers sans payer.
- La page `/cadeau/<jeton>` ne révèle que le prénom du bénéficiaire, le nom
  de l'acheteur, la formation et le mot personnel. Un jeton inconnu ou
  désactivé répond comme une page introuvable.
- L'activation en ligne ouvre l'accès au compte **connecté**, quel que soit
  son e-mail : le cadeau appartient à celui qui détient le lien.
- Les tentatives d'activation sont limitées par adresse IP.
- Les tables n'ont aucune règle d'accès client.

## Découpage du code

| Unité | Rôle |
|---|---|
| `src/lib/cadeaux/regles.ts` | règles pures : validation de la saisie, total, doublons, états et transitions, contenu des messages |
| `src/lib/cadeaux/jeton.ts` | tirage et empreinte du jeton |
| `src/lib/cadeaux/commande.ts` | création d'un cadeau, retenue des places, lancement du paiement |
| `src/lib/cadeaux/envoi.ts` | envoi des messages après paiement, renvoi |
| `src/lib/cadeaux/activation.ts` | lecture d'un cadeau par son jeton, activation en ligne et en présentiel |
| `src/lib/cadeaux/admin.ts`, `admin-actions.ts` | liste, renvoi, correction |
| `src/app/api/cadeaux/route.ts` | commande (formulaire public) |
| `src/app/cadeau/[jeton]/page.tsx` | page du bénéficiaire |
| `src/components/cadeaux/…` | bouton et formulaire « Offrir », page du bénéficiaire, écran admin |
| `src/lib/ebilling/paiement-cible.ts` | la cible `cadeau` : montant attendu, suite de la confirmation, page de retour, annulation à l'échec |

## Erreurs

| Cas | Ce que voit la personne |
|---|---|
| Total hors bornes | « Le Mobile Money accepte jusqu'à 500 000 FCFA par paiement : réduisez le nombre de bénéficiaires. » |
| Plus assez de places | « Il ne reste que N places pour cet événement. » |
| Paiement indisponible | le message existant ; rien n'est envoyé, les places sont libérées |
| Lien inconnu ou désactivé | page introuvable |
| Cadeau déjà activé | « Ce cadeau a déjà été activé. » |
| Bénéficiaire déjà inscrit | « Vous avez déjà accès à cette formation. Écrivez-nous pour offrir ce cadeau à quelqu'un d'autre. » |

## Tests

- Règles pures : validation des bénéficiaires (moyen de contact, doublons,
  nombre), total et bornes, transitions d'état, contenu des messages (mot
  personnel non interprété), empreinte du jeton.
- Commande : prix relu en base, places retenues puis libérées à l'échec.
- Activation : lien à usage unique, bénéficiaire déjà inscrit, événement
  passé, numéro déjà réservé.
- Vérification à l'écran du formulaire, de la page du bénéficiaire et de la
  page admin.

## Mise en ligne

1. Appliquer la migration (deux tables, cible `cadeau`, fonction de
   confirmation mise à jour).
2. Fusionner. Aucune variable d'environnement nouvelle : e-mail et WhatsApp
   utilisent les envois déjà configurés.
