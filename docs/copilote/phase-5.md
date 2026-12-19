# Copilote — phase 5 : recommandations et envois sans doublon

*17 décembre 2026. Branche `feat/copilote-phase5`, empilée sur la phase 4.*

## Ce que fait la phase

### Recommandations du catalogue

- Section « Recommandations » dans le panneau, affichée dès que la section « Offre » est prête (intention d'achat et offre identifiée, ou qualification complète). Lecture seule, sans appel au modèle.
- **Classement en code pur** (`src/lib/copilot/recommend.ts`) : le format connu filtre strictement (en ligne → formations ; présentiel → événements), puis des règles visibles et pondérées s'additionnent : offre demandée +40, thème +25, secteur +10, budget +10, période +10, ville +5 (total 100). Quand le sujet est connu (offre, thème ou secteur), une offre doit le remplir : le budget seul ne suffit pas.
- Pour chaque offre (trois au plus) : critères remplis avec leur poids, écarts (« au-dessus du budget annoncé », « pas à la période souhaitée »…), fraîcheur (formation publiée, événement publié à venir ; un événement passé n'est jamais proposé). Les règles du classement s'affichent à la demande.
- Les critères viennent du panneau (analyse + corrections de l'équipe) ; le catalogue de `loadOffers`. « Mettre dans la réponse » place la fiche WhatsApp **composée par le système** (titre, prix et lien lus en base, comme les « réponses rapides » existantes) ; rien n'est envoyé.

### Envois sans doublon

- Chaque envoi de la messagerie porte un **identifiant de demande** créé par le navigateur : texte, fichier de la médiathèque, cover proposée, sélection d'offres, panier envoyé. Il est gardé jusqu'au succès et réutilisé par un nouvel essai.
- Le serveur l'enregistre **avant** d'envoyer (`src/lib/inbox/send-requests.ts`, table `wa_send_requests`, clé primaire = identifiant) :
  - déjà envoyée → rien ne repart, réponse « déjà traité » (le panier affiche « Cet envoi a déjà été traité : rien n'est reparti ») ;
  - en cours depuis moins de 2 min → refus 409 « Envoi déjà en cours » ;
  - échouée, ou interrompue depuis plus de 2 min → un nouvel essai part.
- Aucun texte de message n'est stocké : seulement un nombre de messages envoyés ou l'identifiant du panier.
- Sans identifiant (ancien écran resté ouvert), ou si la table `wa_send_requests` n’existe pas encore (application déployée avant la migration), l’envoi part comme avant, sans protection ; le serveur le signale en log.

Migration : `supabase/migrations/20261230120000_inbox_send_requests.sql`.

## Ce qu'elle ne fait volontairement pas

- Pas de brouillon partagé ni d'aperçu groupé de plusieurs objets : le panier et la sélection d'offres existants restent les outils d'envoi groupé.
- Les sessions de Formations IA (panier) ne sont pas recommandées : elles restent dans le panier, qui calcule leurs prix.
- Un envoi groupé dont une partie a échoué compte comme parti : la reprise des échecs reste celle du panier (« renvoyer les échecs »).

## Vérifications

- `npx vitest run` : 1836 verts, dont 15 nouveaux (classement, filtres, écarts, hors sujet ; recommandations depuis le panneau avec correction ; `runOnce` : rejeu, en cours, interrompu, échec puis reprise, identifiant invalide ou réutilisé ; route d'envoi : double envoi → un seul appel).
- Contre la base locale réelle : migration appliquée deux fois ; deux demandes simultanées → une seule exécution, l'autre refusée « en cours » ; rejeu → résultat gardé ; aucun droit pour `anon`.
- Navigateur : le composeur envoie l'identifiant et le **réutilise** au nouvel essai (requête interceptée, aucun message envoyé).
- **Non vérifié en local** : les recommandations sur le vrai catalogue — la base locale n'a pas les tables `formations` (migrations de catalogue absentes) ; le panneau affiche alors « Recommandations indisponibles » sans gêner le reste. Couvert par les tests avec un catalogue de test.

## Retour arrière

Retirer le code (les routes acceptent toujours les envois sans identifiant). Puis, si voulu :

```sql
DROP TABLE IF EXISTS public.wa_send_requests;
```
