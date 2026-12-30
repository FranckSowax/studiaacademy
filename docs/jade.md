# Jade — réponse automatique sur WhatsApp

*20 décembre 2026. Choix de Franck : réponse automatique active dès la mise en ligne.*

## Ce qu'elle fait

À chaque message d'un client reçu par le webhook WAHA, Jade attend 8 secondes (le client écrit souvent en plusieurs fois), relit les derniers messages, le dossier du copilote et le catalogue, puis :

- **répond** (texte), et peut envoyer la fiche d'au plus 2 offres du catalogue (prix et lien construits par le serveur, jamais par le modèle) ;
- **passe la main** : phrase au client, conversation remise « ouverte » et non lue pour l'équipe ;
- **STOP** : confirme au client et ne lui écrit plus jamais ;
- **ne dit rien** (simple merci).

Ses messages portent l'auteur `jade`. Elle ne devient jamais responsable d'une conversation.

## Demandes « prévenez-moi quand les dates seront publiées »

Réponse fixe, sans modèle (`DATES_ALERT_TEXT`, `src/lib/jade/prompt.ts`), au message prérempli des boutons « Me prévenir » des pages concours : passer régulièrement sur le site, dates vérifiées tous les jours, annonce sur les réseaux sociaux. Aucun message individuel n'est promis. Une demande pour un autre concours dans les 24 h reçoit une version courte. Jade répond même si elle a passé la main depuis moins de 24 h (la conversation reste alors à traiter), mais pas si un humain a écrit. Les demandes formulées autrement suivent la même consigne dans le prompt. Si le texte des boutons change, adapter `isDatesAlertRequest`.

## Quand elle se tait

- un humain de l'équipe a écrit dans la conversation depuis moins de 24 h (interface ou téléphone) ;
- elle a passé la main depuis moins de 24 h, ou le client a dit STOP ;
- le message n'a pas de texte (vocal, image seule) : l'équipe le traite ;
- un message plus récent du client est arrivé (c'est lui qui déclenche la réponse) ;
- 40 réponses dans la conversation en 24 h ;
- réclamation reconnue par le copilote : passage de main direct, sans modèle.

## Garde-fous

- Le filtre du copilote (`reply-strategies.ts`) relit chaque texte : montant, date, durée chiffrée, lien, places, promesse de diplôme, d'emploi, de prise en charge ou de remboursement. Un texte refusé n'est jamais envoyé ; Jade passe la main.
- Réponse illisible du modèle : passage de main.
- Panne du modèle ou de WhatsApp : rien n'est envoyé, la conversation reste à l'équipe.

## Arrêts

- Urgence : variable d'environnement `JADE_DISABLED=true`.
- Réglages (`wa_settings`, clé `copilot_settings`, via `PUT /api/inbox/copilot/settings`, administrateurs) : `jadeEnabled`, `jadeRepliesPerConversationPerDay` (1–200, défaut 40), `jadeQuietHours` (1–168, défaut 24). Couper le copilote (`enabled: false`) coupe aussi Jade.

## Journal

`wa_copilot_audit` : `jade.reply`, `jade.handover` (motif), `jade.stop`, `jade.blocked` (motif du filtre). Aucun texte de message.

## Avantages de Studia Live

`src/lib/jade/prompt.ts` : `STUDIA_LIVE_AVANTAGES` et `RYTHME_EN_LIGNE`, donnés par Franck le 20 décembre 2026. Toute modification s'écrit **sans chiffres** : le filtre rejetterait les réponses qui les reprennent.

## Limites connues

- Le STOP arrête Jade, pas la prospection : l'équipe doit retirer le contact des envois.
- Modèle : Claude Sonnet 5.6 par OpenRouter (`src/lib/jade/model.ts`), raisonnement au niveau `low` car ce modèle refuse qu'on le coupe. `JADE_MODEL` permet d'en changer sans toucher au code ; il faut `OPENROUTER_API_KEY`. L'analyse et les suggestions du copilote gardent leur propre modèle (`INBOX_COPILOT_MODEL`, sinon `INBOX_ANALYSIS_MODEL`).
- Deux messages du client à quelques secondes d'intervalle pendant l'appel au modèle : la première réponse est abandonnée, la suivante répond aux deux.
