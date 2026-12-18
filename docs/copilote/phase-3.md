# Copilote — phase 3 : qualification guidée et corrections

*17 décembre 2026. Branche `feat/copilote-phase3`, empilée sur la phase 2. Aucune migration.*

## Ce que fait la phase

- **Corriger, confirmer, effacer, rendre à l'analyse** chaque information du panneau (« Ce qu'on sait ») :
  - *Confirmer* : une information détectée ou incertaine devient « Confirmée » et garde le lien vers son message ;
  - *Corriger* : saisie libre, liste pour le format et le type de formation, mois pour la période, nombre pour le budget et le nombre de personnes ;
  - *Effacer* : l'information reste effacée même si une ré-analyse la retrouve ;
  - *Rendre à l'analyse* : la correction est retirée, la valeur détectée revient.
- **Corriger l'intention** : liste des intentions dans l'en-tête du panneau ; le plan d'écran et la qualification s'adaptent aussitôt ; « Rendre l'intention à l'analyse » la rétablit. L'intention retenue est recopiée sur la conversation (`copilot_intent`).
- **Question prioritaire** : la première information manquante donne la question à poser, avec « Mettre dans la réponse » (insérée à la position du curseur, jamais envoyée ; le volet se ferme sur petit écran) et « Copier ».
- **Journal** : chaque geste est inscrit dans `wa_copilot_audit` (`field.correct`, `field.confirm`, `field.clear`, `field.reset`, `intent.force`) avec la clé et l'état, **sans la valeur saisie** (seule l'intention, qui n'est pas une donnée personnelle, y figure).

Route : `PUT /api/inbox/conversations/:id/copilot/fields` (`{ kind, key, state, value }`) et `DELETE` (`{ kind, key }`), réservées à l'équipe de la messagerie ; la valeur est revalidée côté serveur. Fichiers : `src/lib/copilot/corrections.ts`, `src/components/inbox/CopilotPanel.tsx`, prop `injection` de `InboxComposer`.

## Ce qu'elle ne fait volontairement pas

- Aucune réponse suggérée (phase 4), aucun envoi.
- Pas d'historique des corrections à l'écran : il est dans le journal.

## Vérifications

- `npx vitest run` : tous verts, dont 9 nouveaux tests (correction qui survit à une ré-analyse, confirmation qui garde la source, effacement puis retour, intention forcée puis rétablie, journal sans valeur, refus : clé inconnue, valeur invalide, conversation inconnue, copilote coupé ; route : accès, corps invalide, PUT et DELETE).
- Recette locale (1760 px) sur une conversation de recette : question insérée dans la zone de réponse sans envoi ; « Nombre de personnes » corrigé à 4 → qualification 2/3 et question suivante mise à jour ; « Objectif » effacé puis rendu à l'analyse ; intention forcée à « Paiement » → section Paiement et qualification 2/2, puis rétablie ; six entrées au journal, aucune valeur ; aucun message envoyé.

## Retour arrière

Retirer le code. Les corrections déjà saisies restent dans `wa_copilot_fields` sans effet (la table vient de la phase 1).
