# Copilote — phase 6 : dossier, tâches, relances et « Mes actions du jour »

*17 décembre 2026. Branche `feat/copilote-phase6`, empilée sur la phase 5.*

## Ce que fait la phase

### Dossier de la conversation (panneau)

- Section « Dossier » : parcours (particulier ou entreprise, d'après l'intention ; modifiable), **étape choisie par l'équipe**, date de l'étape, motif de perte.
- Chaque étape a sa donnée minimale, vérifiée par le serveur (`pipeline.ts`, déjà en phase 1). Une étape impossible est grisée avec la raison au survol (« aucune inscription payée pour ce numéro ») ; le serveur refuse de même un appel direct (400 avec la raison).
- **Proposition, jamais d'application seule** : « D'après les faits : Prêt à acheter » + bouton « Appliquer ». Les preuves sont listées à la demande : intention connue, offre identifiée, format et thème connus, sélection ou panier réellement parti (`wa_carts` envoyé, `wa_send_requests` « selection » envoyée), inscription en attente ou payée (`fia_inscriptions` du numéro), structure + effectif + thème, dossier entreprise relié.
- « Perdu… » exige un motif de la liste du parcours ; choisir ensuite une autre étape rouvre le dossier (mêmes règles).
- Parcours entreprise : **lien simple** vers un dossier entreprise existant (recherche par nom, relier, délier ; lien vers `/admin/entreprise/<id>`). Pas de synchronisation d'étapes (question 4 du profil, réponse par défaut).

### Tâches et relances

- Types : relance, rendez-vous, vérification, transfert. Échéance proposée : la relance suit le réglage « délai avant relance » (48 h par défaut), vérification et transfert 4 h, rendez-vous 24 h. Destinataire : soi par défaut, ou un collègue actif de la messagerie.
- **Une relance porte son brouillon et n'est jamais envoyée par le serveur.** Le jour venu, « Mettre dans la réponse » place le brouillon dans la zone de réponse ; l'humain relit et clique « Envoyer ».
- **Annulée quand le client répond** : une relance ouverte dont le client a écrit après sa création est fermée « Le client a répondu » à la lecture suivante (écriture conditionnelle, sans tâche planifiée ni crochet sur la réception).
- En cas de passage de main (réclamation, paiement annoncé…), le formulaire propose « Vérification » par défaut.
- « Fait » ou « Annuler » (confirmation demandée) ; une tâche déjà fermée n'est pas refermée (409).

### « Mes actions du jour »

- Page `/messagerie/actions`, lien « Mes actions » dans l'en-tête de la messagerie.
- Tâches ouvertes **en retard** ou **dues aujourd'hui** (jour compté dans le fuseau de l'entreprise), « Les miennes » ou « Toute l'équipe », avec le nom du contact et un lien qui ouvre la conversation. Rafraîchie chaque minute.

### Journal

`stage.change` (ancienne et nouvelle étape, motif, proposition suivie ou non), `task.create` (type, délai en heures, confiée à un autre ou non), `task.done`, `task.cancel`, `company.link`. **Jamais** le brouillon ni l'intitulé d'une tâche.

Migration : `supabase/migrations/20261231190000_copilot_tasks.sql` — table `wa_copilot_tasks` (une relance sans brouillon est refusée par la base), colonne `wa_conversations.copilot_company_id` (clé étrangère vers `company_profiles` posée si la table existe). Les colonnes d'étape existent depuis la phase 1.

## Ce qu'elle ne fait volontairement pas

- Aucun envoi programmé, aucune relance automatique, aucun changement d'étape automatique.
- Pas de « validations en attente » (prix proposé : option écartée au profil) ni de file de transferts à accepter : un transfert est une tâche confiée à un collègue.
- Pas de compteur « Mes actions » dans l'en-tête de la messagerie (une requête de plus toutes les 15 s) : à ajouter si l'équipe le demande.

## Vérifications

- `npx vitest run` : 1857 verts, dont 21 nouveaux (règles des tâches et du fuseau ; preuves et vue du dossier ; création, destinataire inactif refusé, double fermeture 409, relance annulée par une réponse, « Mes actions » ; étape refusée puis acceptée avec inscription payée, motif de perte, sélection envoyée comme preuve, lien entreprise ; routes 403/400/409, copilote coupé).
- Base locale réelle : migration appliquée deux fois ; RLS active, aucun droit `anon`/`authenticated` ; relance sans brouillon refusée par la contrainte.
- Navigateur (compte admin de test local) : proposition « Prêt à acheter » appliquée ; relance et vérification créées ; journal sans brouillon ni intitulé ; « Mettre dans la réponse » remplit la zone sans envoyer ; « Mes actions » affiche la vérification d'aujourd'hui et pas la relance de samedi ; « Fait » la ferme ; après un message simulé du client, la relance passe « Le client a répondu ». Données de test effacées ensuite ; aucun message WhatsApp parti.
- **Non vérifié en local** : le lien entreprise sur de vrais dossiers (la base locale n'a pas `company_profiles`) — couvert par les tests.

## Retour arrière

Retirer le code. Puis, si voulu :

```sql
DROP TABLE IF EXISTS public.wa_copilot_tasks;
ALTER TABLE public.wa_conversations DROP CONSTRAINT IF EXISTS wa_conversations_copilot_company_fk;
DROP INDEX IF EXISTS public.wa_conversations_copilot_company_idx;
ALTER TABLE public.wa_conversations DROP COLUMN IF EXISTS copilot_company_id;
```
