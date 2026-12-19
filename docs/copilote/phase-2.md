# Copilote — phase 2 : analyse sourcée et panneau en lecture

*17 décembre 2026. Branche `feat/copilote-phase2`, empilée sur la phase 1.*

## Ce que fait la phase

- **Analyse v2** (`src/lib/copilot/analyze.ts`, règles dans `analysis-rules.ts`) : le modèle reçoit la date du jour et les derniers messages (40 par défaut), numérotés `#1`, `#2`… avec l'auteur et la date complète, e-mails et numéros masqués, médias décrits par leur type. Il rend un JSON : intention, intentions secondaires, confiance, langue, lignes qui fondent l'intention, critères, faits sourcés, freins, résumé.
- **Relecture par le code** (`validateCopilotAnalysis`) : intention hors liste → « incertaine » ; numéros de ligne traduits en références de messages (le modèle ne voit aucun identifiant) ; un fait doit venir d'une ligne **du client** ; un partenariat, une réclamation, une prise de contact ne portent aucun critère de formation ; textes et listes bornés.
- **Garde-fous** : interrupteur, verrou (pas deux analyses en même temps), plafond par conversation et par jour (réglage, 6 par défaut), erreurs distinguées et dites en clair (modèle non configuré, indisponible, réponse inexploitable, analyse en cours, plafond atteint).
- **Quand analyser** : à l'ouverture du panneau si aucune analyse n'existe, si son format est ancien, ou si un message du client est arrivé depuis ; et à la demande (« Ré-analyser »). Une seule tentative automatique par état du fil.
- **Plan d'écran** (`panel-plan.ts`) : les sections dépendent de l'intention. Recherche sans informations → questions d'abord, offres ensuite ; partenariat → ni offres ni panier ; réclamation → passage de main en tête ; entreprise → lien vers l'espace Entreprise ; exploration libre du catalogue toujours présente, étiquetée.
- **Panneau latéral** (`src/components/inbox/CopilotPanel.tsx`), bouton « Copilote » dans l'en-tête du fil : colonne à droite à partir de 1600 px de large, volet par-dessus le fil en dessous (fermé par défaut). Il affiche l'intention et sa provenance (analyse, corrigée par l'équipe, ancienne qualification), la confiance, la langue si ce n'est pas le français, le résumé, les messages qui fondent l'intention (clic → le message est surligné dans le fil), la qualification avec la question prioritaire, et « ce qu'on sait » avec l'état de chaque information.
- **État dégradé** : sans analyse v2, l'intention de la qualification v1 sert de repli, étiquetée « Ancienne qualification » ; si le modèle ne répond pas, la dernière analyse reste affichée avec la raison.

Route : `GET /api/inbox/conversations/:id/copilot` (état, sans appel au modèle), `POST` (analyse puis état). Toute l'équipe de la messagerie y a accès.

Variables facultatives : `INBOX_COPILOT_MODEL` (sinon `INBOX_ANALYSIS_MODEL`), `INBOX_COPILOT_MAX_TOKENS` (défaut 6000).

## Ce qu'elle ne fait volontairement pas

- Aucune correction depuis l'écran (phase 3), aucune réponse suggérée (phase 4), aucun envoi.
- Le volet « Analyse » v1 de la zone de réponse reste en place : son bouton « Faire » n'a pas encore d'équivalent dans le panneau.
- L'analyse horaire planifiée ne lance pas le copilote : il n'analyse qu'à l'ouverture du panneau.

## Vérifications

- `npx vitest run` : tous les tests verts, dont 28 pour cette phase (dialogue, relecture, quand analyser, plan d'écran, service avec fausse base et faux modèle, panneau, route).
- En local, avec le modèle OpenRouter configuré (`z-ai/glm-4.7-flash`) sur une conversation de recette : intention « Offre précise », confiance élevée, paiement en secondaire, 4 informations relevées, 3 messages cités ; clic sur une preuve → bon message surligné ; colonne à 1760 px, volet à 1440 px et sur mobile.
- Deux défauts trouvés en recette et corrigés : réponse coupée par le plafond de 3 000 jetons de la v1 (le modèle raisonne avant d'écrire le JSON) → plafond propre au copilote ; année inventée (« novembre 2023 ») → date du jour et date complète de chaque ligne envoyées au modèle.

## Limites connues

- Une analyse prend 20 à 40 secondes avec le modèle actuel ; le panneau reste utilisable pendant ce temps.
- La période citée sans année reste parfois vide : le modèle préfère ne rien affirmer.
- La taxonomie n'a pas encore été confrontée à de vraies conversations.

## Mise en production (accord requis)

1. Migrations de la phase 1 puis `20261231170000_copilot_analysis_cost.sql`, comme les migrations `wa_*`.
2. Déploiement. Pour tout couper sans redéployer : `INBOX_COPILOT_DISABLED=true`, ou réglage `enabled: false` (`PUT /api/inbox/copilot/settings`).

## Retour arrière

Retirer le code suffit (la v1 n'a pas changé). Pour retirer aussi les colonnes de coût :

```sql
ALTER TABLE public.wa_copilot_analyses
  DROP COLUMN IF EXISTS input_tokens, DROP COLUMN IF EXISTS output_tokens,
  DROP COLUMN IF EXISTS cost_amount, DROP COLUMN IF EXISTS cost_currency;
```
