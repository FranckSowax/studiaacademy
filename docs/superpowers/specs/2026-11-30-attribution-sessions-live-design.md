# Attribution des sessions Studia Live aux formateurs

Date : 2026-11-30 — Statut : validé à l'oral, à relire

Deuxième de trois chantiers. Le premier (admin des paiements, inscriptions et
accès) est en ligne. Le troisième (refonte de l'espace professeur) s'appuiera
sur celui-ci.

## Problème

L'admin ne peut pas dire « telle session, tel formateur ».

- Dans Studia Live, une session appartient à celui qui l'a créée
  (`live.live_sessions.formateur_id`) et lui seul l'anime : les règles d'accès
  de Studia Live reposent sur `formateur_id = auth.uid()`.
- Studia Live ne transmet à Academy que les sessions **clôturées** de la
  section Studia Academy (`GET /api/integrations/studia-academy/sessions`).
- Aucun échange ne permet de changer l'animateur d'une session.
- Dans Academy, « formateur » ou « intervenant » n'est qu'un nom en texte libre.

## Objectif

Depuis l'admin d'Academy :

1. voir toutes les sessions Studia Live de la section Studia Academy, quel que
   soit leur état ;
2. donner la main sur une session à un formateur désigné : il devient son
   animateur dans Studia Live ;
3. que le formateur retrouve ses sessions dans son espace Academy.

## Décisions prises avec le propriétaire

- Seules les sessions Studia Live sont concernées (pas les événements en
  présentiel, ni les formations en ligne, ni les Formations IA).
- L'admin **choisit parmi les sessions existantes** de Studia Live ; aucune
  session n'est créée dans Academy.
- Sont attribuables : les collaborateurs **actifs au rôle « formateur »**
  (table `collaborators`), créés par un admin. Le « mode professeur » en
  libre-service ne donne aucun droit ici.
- L'attribution **donne la main** dans Studia Live, elle n'est pas un simple
  affichage.

## Hors périmètre

- Créer ou modifier une session Studia Live depuis Academy (titre, date,
  contenu, section).
- Les sessions de la section Studia Sup.
- Les autres parcours de Studia Live qui ne sont pas des `live_sessions`
  (par exemple `iapro_sessions`).
- Agenda, disponibilités et rémunération des formateurs.
- La mise en forme complète de l'espace formateur (chantier 3).

## Deux applications, deux livraisons

| Ordre | Dépôt | Contenu |
|---|---|---|
| 1 | `FranckSowax/studialive` | deux nouveaux échanges signés |
| 2 | `FranckSowax/studiaacademy` | onglet admin, table locale, carte formateur |

Academy doit rester utilisable si Studia Live n'a pas encore la nouvelle
version : l'onglet affiche alors « Studia Live doit être mis à jour » au lieu
d'une erreur.

## Studia Live

Les deux échanges vivent sous `/api/integrations/studia-academy/`, signés
comme les échanges existants (HMAC-SHA256 de `${timestamp}.${corps}` avec le
secret de la plateforme, vérifié par `signatureValide`). Ils ne portent que
sur les sessions dont la section est Studia Academy (`plateforme` nulle ou
`academy`, comme le fait déjà la liste des sessions clôturées).

### Lister les sessions

`GET /api/integrations/studia-academy/sessions/toutes?limite=50&decalage=0`

Réponse 200 :

```json
{
  "contrat": 1,
  "total": 37,
  "limite": 50,
  "decalage": 0,
  "sessions": [
    {
      "id": "uuid",
      "code": "NXUPU9",
      "titre": "IA pour les managers",
      "formation_code": "F2",
      "formation_label": "IA au travail",
      "date_formation": "2026-12-04",
      "statut": "preparation",
      "formateur": { "email": "prof@exemple.test", "nom": "Awa Ndong" }
    }
  ]
}
```

- `statut` ∈ `preparation`, `en_cours`, `cloturee`.
- Tri : date de formation décroissante, puis date de création décroissante.
- `limite` plafonnée à 50. Lecture légère : aucun indicateur n'est calculé
  (ceux des sessions clôturées restent fournis par la liste existante).
- `formateur` est nul si le compte de l'animateur n'existe plus.

### Changer l'animateur

`POST /api/integrations/studia-academy/sessions/{id}/formateur`

Corps : `{ "email": "prof@exemple.test", "prenom": "Awa" }`

Effet : `formateur_id` de la session devient le compte Studia Live de cette
adresse.

- **Compte** : s'il n'existe pas, il est créé comme lors d'une première entrée
  de formateur (compte limité à la plateforme Academy). S'il existe mais
  n'est pas un compte formateur de la plateforme Academy, la demande est
  refusée (`compte_incompatible`) : on ne change jamais les droits d'un
  compte existant.
- **État** : permis seulement si la session est en `preparation`. Une session
  en cours ou clôturée garde son animateur (`session_verrouillee`).
- **Section** : la session doit être de la section Studia Academy, sinon
  `session_introuvable` (la même réponse que pour un identifiant inconnu).
- **Sans effet** si l'adresse est déjà celle de l'animateur : réponse 200.

Réponse 200 : `{ "contrat": 1, "session": { "id": "…", "statut": "preparation" }, "formateur": { "email": "…", "nom": "…" } }`

Erreurs : 401 `signature_invalide`, 400 `email_invalide`, 404
`session_introuvable`, 409 `session_verrouillee`, 409 `compte_incompatible`,
503 `indisponible`.

WHY : quiconque fait accepter cette demande choisit qui anime une session.
Elle n'est donc acceptée que signée, de serveur à serveur, et Academy ne
l'émet que pour un collaborateur formateur actif (voir plus bas).

## Academy

### Données

Nouvelle table `live_sessions_attributions`, une ligne par session attribuée
depuis Academy. Écrite et lue par le serveur seul (`service_role`).

| Colonne | Rôle |
|---|---|
| `live_session_id` (uuid, unique) | identifiant de la session dans Studia Live |
| `code`, `titre`, `formation_label`, `date_formation` | copie d'affichage, rafraîchie à chaque lecture de la liste |
| `statut_live` | dernier état connu (`preparation`, `en_cours`, `cloturee`) |
| `collaborator_id` | formateur attribué (→ `collaborators`) |
| `attribue_par`, `attribue_le` | admin et date de la dernière attribution |

WHY une table locale : l'espace du formateur doit s'afficher sans dépendre
d'un appel à Studia Live à chaque visite, et l'historique « qui a attribué »
n'existe pas dans Studia Live.

La source de vérité de l'animateur reste Studia Live. Si la liste reçue
montre un animateur différent de celui enregistré (changement fait
directement dans Studia Live), l'onglet le signale et ne corrige rien tout
seul.

### Admin : onglet « Attribution »

Dans Admin → Sessions Studia Live, à côté du suivi existant.

- Liste des sessions de la section Studia Academy, lue en direct dans Studia
  Live : date, titre, formation, code, état, animateur actuel.
- Filtres : état (à venir, en cours, clôturées), formateur, recherche sur le
  titre ou le code. Par défaut : sessions en préparation.
- Sur une session en préparation : choisir un formateur dans la liste des
  collaborateurs formateurs actifs, puis « Attribuer ».
- Une session en cours ou clôturée affiche son animateur, sans action.
- Alerte, sans blocage, si le formateur choisi a déjà une session le même
  jour.
- Un formateur dont la fiche n'a pas d'adresse e-mail ne peut pas être
  choisi ; l'écran dit pourquoi.

Déroulé d'une attribution :

1. l'action vérifie le rôle admin effectif et relit la fiche du collaborateur
   (rôle formateur, active, e-mail présent) ;
2. elle appelle Studia Live ;
3. seulement si Studia Live confirme, elle enregistre la ligne locale ;
4. elle envoie l'e-mail au formateur (et à l'ancien formateur s'il perd la
   session).

Si l'étape 3 échoue après un succès de l'étape 2, l'admin est prévenu et peut
relancer l'attribution : la demande à Studia Live est sans effet la seconde
fois.

### Formateur

- **E-mail** quand une session lui est attribuée (titre, date, code, lien vers
  son espace) et quand elle lui est retirée.
- **Carte « Mes sessions »** sur son accueil (`/professeur`) : ses sessions à
  venir, les plus proches en premier, avec le bouton « Ouvrir Studia Live »
  existant ; puis ses cinq dernières sessions clôturées.
- Il ne voit que les lignes dont `collaborator_id` est sa fiche.

L'accueil du formateur ne gagne que cette carte dans ce chantier ; sa refonte
est le chantier 3.

## Sécurité

- Les deux échanges Studia Live sont signés et rejetés sans signature valide.
- Côté Academy, l'attribution est réservée aux administrateurs (rôle effectif
  `current_staff_role`), vérifiée dans l'action elle-même.
- L'adresse e-mail envoyée à Studia Live vient toujours de la fiche
  collaborateur relue en base, jamais du navigateur.
- La table locale n'a aucune règle d'accès client.
- Aucun secret ni ticket n'est journalisé.

## Erreurs montrées à l'admin

| Cas | Message |
|---|---|
| Studia Live injoignable | « Studia Live ne répond pas. Réessayez dans un instant. » |
| Studia Live pas à jour (404 sur la liste) | « Studia Live doit être mis à jour pour gérer l'attribution. » |
| `session_verrouillee` | « Cette session a déjà démarré : son animateur ne peut plus changer. » |
| `compte_incompatible` | « Cette adresse a déjà un compte Studia Live d'un autre type. Utilisez une autre adresse pour ce formateur. » |
| Formateur sans e-mail | « Ajoutez une adresse e-mail à la fiche de ce formateur. » |
| E-mail non parti | l'attribution reste faite ; l'admin est prévenu |

## Tests

Studia Live :

- liste : section respectée, tous les états présents, pagination, signature
  refusée ;
- changement d'animateur : compte créé au besoin, compte incompatible refusé,
  session en cours ou clôturée refusée, session d'une autre section
  introuvable, demande répétée sans effet.

Academy :

- règles pures : formateurs attribuables, état qui permet l'attribution,
  détection de doublon de date, traduction des erreurs de Studia Live ;
- lecture et décodage des deux réponses de Studia Live (réponses simulées) ;
- vérification à l'écran de l'onglet et de la carte.

## Mise en ligne

1. Studia Live : fusionner et déployer les deux échanges.
2. Academy : appliquer la migration de la table locale, puis fusionner.
3. Essai : attribuer une session de test en préparation, vérifier qu'elle
   apparaît dans le tableau de bord Studia Live du formateur et dans sa carte
   « Mes sessions ».

## Points à confirmer avant le plan

- Le dépôt Studia Live à utiliser sur le poste (plusieurs copies existent,
  sur des branches différentes) et sa branche de déploiement.
- Si la plateforme d'une session peut être nulle pour une session de Studia
  Sup ancienne : la règle « nulle = Academy » est reprise de la liste
  existante, sans autre vérification.
