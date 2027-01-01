# Jade — réponse automatique sur WhatsApp

*20 décembre 2026. Choix de Franck : réponse automatique active dès la mise en ligne.*

## Ce qu'elle fait

À chaque message d'un client reçu par le webhook WAHA, Jade attend 8 secondes (le client écrit souvent en plusieurs fois), relit les derniers messages, le dossier du copilote et le catalogue, puis :

- **répond** (texte), et peut envoyer la fiche d'au plus 2 offres du catalogue (prix et lien construits par le serveur, jamais par le modèle) ;
- **passe la main** : phrase au client, conversation remise « ouverte » et non lue pour l'équipe ;
- **STOP** : confirme au client et ne lui écrit plus jamais ;
- **ne dit rien** (simple merci).

Ses messages portent l'auteur `jade`. Elle ne devient jamais responsable d'une conversation.

## Concours : elle lit la page

`src/lib/jade/concours.ts`. À chaque réponse, Jade lit les fiches publiées (`/concours/…`).

- **Boutons « Me prévenir »** : réponse écrite par le serveur depuis la fiche nommée, sans modèle. Dates à venir si elles sont publiées ; sinon : pas encore publiées, vérifiées tous les jours, avec le lien de l'encart « alerte WhatsApp » de la page (`#alerte`, compte et numéro requis) et l'annonce sur les réseaux sociaux. Jade n'inscrit personne elle-même. Version courte pour les concours suivants dans les 24 h. Elle répond même après un passage de main (la conversation reste alors à traiter), mais pas si un humain a écrit. Si le texte des boutons change, adapter `isDatesAlertRequest`.
- **Autres questions** (« qui peut candidater à la BEAC ? ») : les 4 fiches au plus dont parle le client sont jointes au modèle, qui répond avec leur contenu. Le filtre accepte alors l'adresse de ces pages et les chiffres qui y figurent mot pour mot ; tout autre prix, date ou lien reste refusé.

## Quand elle se tait

- un humain de l'équipe a écrit dans la conversation depuis moins de 24 h (interface ou téléphone) ;
- elle ou l'agent du Terminal a passé la main depuis moins de 24 h, ou le client a dit STOP ;
- le message n'a pas de texte (vocal, image seule) : l'équipe le traite ;
- un message plus récent du client est arrivé (c'est lui qui déclenche la réponse) ;
- 40 réponses dans la conversation en 24 h ;
- réclamation reconnue par le copilote : passage de main direct, sans modèle.

## Quand elle reprend après 30 minutes

Toutes les 5 minutes (`src/lib/jade/reprise-planifiee.ts`, sur Railway en production seulement), Jade reprend les conversations « ouvertes » dont le dernier message du client attend depuis 30 minutes à 6 heures sans réponse, même si un collègue avait la main. Ensuite elle garde la main jusqu'à ce qu'un collègue réécrive.

- **Réservé à l'équipe** : plainte, paiement, remise, entreprise, prise en charge, demande d'une personne, et tout ce que l'agent du Terminal a transmis. Jade ne reprend pas tant qu'une personne n'a pas répondu (24 h).
- Si elle juge à la reprise qu'il faut transmettre, elle n'écrit rien au client : la conversation reste à traiter.
- Une tentative par message du client. L'envoi porte le même identifiant que celui de l'agent du Terminal (`idEnvoi`) : un seul des deux part.

| Situation | Qui répond |
|---|---|
| Nouveau message, personne n'a la main | Jade, tout de suite |
| Un collègue a écrit, le client répond | le collègue ; sinon Jade à 30 minutes |
| Jade a transmis (hors sujets réservés), le client réécrit | l'agent du Terminal après 3 minutes ; sinon Jade à 30 minutes |
| Sujet réservé à l'équipe | l'agent du Terminal prévient l'équipe ; une personne répond |
| Vocal, image, ou ce que Jade laisse à la reprise | l'agent du Terminal (après 45 minutes si la conversation est attribuée) |

## Ce que l'agent du Terminal reprend

`agents/messagerie-terminal` (Mac de l'équipe) passe par `/api/agent/messagerie`, clé `AGENT_MESSAGERIE_KEY`. Il ne prend une conversation ouverte qu'après 3 minutes, si aucun humain n'y est actif. Ses messages (auteur `agent-terminal`) ne comptent pas comme ceux d'un humain : Jade peut reprendre. Règles : `src/lib/agent-messagerie/regles.ts`.

## Garde-fous

- Le filtre du copilote (`reply-strategies.ts`) relit chaque texte : montant, date, durée chiffrée, lien, places, promesse de diplôme, d'emploi, de prise en charge ou de remboursement. Un texte refusé n'est jamais envoyé ; Jade passe la main.
- Réponse illisible du modèle : passage de main.
- Panne du modèle ou de WhatsApp : rien n'est envoyé, la conversation reste à l'équipe.

## Arrêts

- Urgence : variable d'environnement `JADE_DISABLED=true`.
- Réglages (`wa_settings`, clé `copilot_settings`, via `PUT /api/inbox/copilot/settings`, administrateurs) : `jadeEnabled`, `jadeRepliesPerConversationPerDay` (1–200, défaut 40), `jadeQuietHours` (1–168, défaut 24). Couper le copilote (`enabled: false`) coupe aussi Jade.

## Journal

`wa_copilot_audit` : `jade.reply`, `jade.handover` (motif), `jade.stop`, `jade.resume` (résultat de la reprise), `jade.blocked` (motif du filtre). Aucun texte de message.

## Avantages de Studia Live

`src/lib/jade/prompt.ts` : `STUDIA_LIVE_AVANTAGES` et `RYTHME_EN_LIGNE`, donnés par Franck le 20 décembre 2026. Toute modification s'écrit **sans chiffres** : le filtre rejetterait les réponses qui les reprennent.

## Limites connues

- Le STOP arrête Jade, pas la prospection : l'équipe doit retirer le contact des envois.
- Modèle : Claude Sonnet 5.6 par OpenRouter (`src/lib/jade/model.ts`), raisonnement au niveau `low` car ce modèle refuse qu'on le coupe. `JADE_MODEL` permet d'en changer sans toucher au code ; il faut `OPENROUTER_API_KEY`. L'analyse et les suggestions du copilote gardent leur propre modèle (`INBOX_COPILOT_MODEL`, sinon `INBOX_ANALYSIS_MODEL`).
- Deux messages du client à quelques secondes d'intervalle pendant l'appel au modèle : la première réponse est abandonnée, la suivante répond aux deux.
