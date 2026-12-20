# Copilote — phase 7 : transfert, score d'opportunité et mesures

*20 décembre 2026. Branche `feat/copilote-phase7`, créée depuis `main` (phases 1 à 6 déjà fusionnées). **Aucune migration.***

## Ce que fait la phase

### Transfert à un collègue

- Panneau, section « Tâches » : « Transférer » → collègue actif et motif facultatif. Échéance de réponse : 4 h.
- **La conversation ne change de responsable que si le collègue accepte.** Il répond depuis « Mes actions » (groupe « Transferts en attente », affiché même si l'échéance tombe après minuit) ou depuis le panneau.
- Refus : le responsable ne change pas et l'auteur reçoit une tâche « Transfert refusé par … ».
- Garde-fous : un transfert en attente à la fois par conversation ; seul le destinataire répond, une seule fois ; seul l'auteur (ou un administrateur) annule ; on ne transfère pas la conversation suivie par un autre, sauf administrateur. Le client n'est pas informé.
- Un transfert est une tâche de type `transfer` (phase 6), désormais retirée du formulaire « Nouvelle ».

### Score d'opportunité

- Section « Dossier » : score sur 100 et « pourquoi ? » qui montre chaque règle et son poids (`src/lib/copilot/score.ts`) : intention explicite 20, offre identifiée 15, budget ou financeur 15, format 10, période ou échéance 10, client actif depuis moins de 48 h 10, sélection ou panier envoyé 10, inscription en attente 10.
- Une règle sans objet pour l'intention sort du calcul (une entreprise n'a pas de panier) : elle ne pénalise pas.
- Pas de score pour une réclamation, un partenariat, un client déjà inscrit, une inscription payée ou un dossier perdu.
- Calculé à la lecture par le code, sans modèle. **Il ne déclenche rien.**

### Mesures (administrateurs)

- Page `/messagerie/mesures`, lien « Mesures » dans l'en-tête : trente derniers jours, comptés sur le journal et les tâches, sans lire aucun message.
- Intentions et part d'« incertaine », intentions corrigées et vers quoi, informations les plus corrigées, suggestions écartées (et motif), choisies, envoyées telles quelles ou réécrites, étapes et motifs de perte, tâches, transferts.
- **Pistes de révision** : phrases proposées quand un seuil est franchi (au moins 20 conversations analysées pour les intentions). Rien n'est modifié automatiquement.

## Limites connues

- La liste des conversations affiche et trie toujours l'ancien score du modèle (🔥). Il peut différer du score expliqué : le remplacer demande d'enregistrer le score en base, donc une migration.
- Les tâches ouvertes du responsable précédent lui restent après un transfert accepté.
- Deux collègues qui proposent un transfert à la même seconde peuvent créer deux demandes : la limite « un à la fois » est vérifiée par le code, pas par la base.
- Les seuils des pistes sont des hypothèses, à ajuster avec l'usage réel.

## Vérifications

- `npx vitest run` : 2078 verts, dont les nouveaux tests de `phase7.test.ts` (score, transfert, mesures au-delà de 1 000 lignes, routes et rôles).
- Navigateur et base locale réelle : mesures du journal local, score détaillé, transfert proposé puis accepté depuis « Mes actions », conversation attribuée. Aucun message créé ; données de test effacées.
- Le refus n'a été vérifié que par les tests.

## Retour arrière

Retirer le code. Aucune donnée à défaire.
