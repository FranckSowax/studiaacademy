# Copilote — phase 4 : réponses suggérées

*17 décembre 2026. Branche `feat/copilote-phase4`, empilée sur la phase 3. Aucune migration.*

## Ce que fait la phase

- **Section « Réponses suggérées »** dans le panneau, à la demande (« Proposer des réponses ») : une proposition par stratégie — *Qualifier*, *Faire avancer*, *Traiter une objection* — dans la langue du contact. « Utiliser » la place dans la zone de réponse ; **rien n'est envoyé** : le collaborateur relit, modifie au besoin et envoie.
- **Contexte donné au modèle** : date du jour, intention retenue, informations connues (corrections de l'équipe comprises), question prioritaire, freins exprimés, et si l'équipe a écrit en dernier (→ relance). Consigne : répondre à ce que le contact vient de dire, ne pas reposer une question connue, une seule étape simple, pas d'urgence inventée, et **aucun prix, date, durée, disponibilité, lien, caractéristique non fournie ni promesse** ; tout passe par la conversation WhatsApp.
- **Le filtre du code est la garantie** (`filterSuggestions`, phase 1) : toute proposition contenant un interdit, en double, vide ou trop longue est écartée ; l'écran dit combien et pourquoi. Si le modèle n'a rien proposé pour *Qualifier* alors qu'une information manque, la question prioritaire (écrite par l'équipe) la remplace, étiquetée « question du copilote ».
- **Pas de suggestion pour une réclamation** (passage de main).
- **Mesure d'usage**, au journal, sans aucun texte : `suggestion.generate` (gardées, écartées par motif), `suggestion.use` avec `chosen`, puis `sent_as_is` ou `sent_modified` quand le message part.
- **Bornes** : plafond par conversation et par jour (réglage `suggestionsPerConversationPerDay`, 20 par défaut), délai d'attente du modèle porté à 110 s.

Route : `POST /api/inbox/conversations/:id/copilot/suggestions` (propositions) et `PUT` (mesure d'usage). Fichiers : `src/lib/copilot/suggest.ts`, `suggestion-rules.ts`, section dans `CopilotPanel.tsx`, prop `onTextSent` de `InboxComposer`.

## Réglage du modèle

Les suggestions appellent le modèle **sans raisonnement** (`reasoning: { enabled: false }`, OpenRouter) ; l'analyse garde un raisonnement court. Mesuré en recette avec `z-ai/glm-4.7-flash` : avec raisonnement, plus de 115 s sans réponse ; sans, environ 35 s et un JSON valide. Un modèle qui impose le raisonnement répondrait 400 : il faudrait alors choisir un autre modèle pour `INBOX_COPILOT_MODEL`.

## Ce qu'elle ne fait volontairement pas

- Pas de suggestion automatique à chaque message (coût et 35 s d'attente) : à la demande seulement.
- Les textes proposés ne sont pas conservés.

## Vérifications

- `npx vitest run` : 1821 verts, dont 13 nouveaux (consigne, contexte, relecture, filtre et comptes, question prioritaire en repli, réclamation sans appel au modèle, plafond, copilote coupé, modèle en panne ou réponse inexploitable, mesure d'usage, route).
- Recette locale avec le vrai modèle sur une conversation de recette : trois propositions affichées ; « Utiliser » remplit la zone de réponse et journalise `chosen` ; aucun message envoyé. Deux défauts trouvés et corrigés : délai dépassé avec raisonnement, et canal inventé (« par email ») ; le troisième constat (stratégie *Qualifier* omise) est comblé par la question prioritaire.
- **Non vérifié en local** : `sent_as_is` / `sent_modified` après un vrai envoi (l'envoi aurait pu partir sur WhatsApp) ; couvert par les tests unitaires.

## Retour arrière

Retirer le code. Rien en base.
