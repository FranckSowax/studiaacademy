# Agent messagerie Studia Academy, dans le Terminal

Même principe que l'agent Oh My Gab : un script tourne sur le Mac, regarde s'il y a du nouveau, et lance Claude seulement dans ce cas. Jade répond la première ; l'agent prend ce qu'elle laisse à l'équipe, après 3 minutes.

## Installation (une fois)

1. Mettre ce dossier sur le Mac, par exemple `~/Documents/agent-studia`, puis dans le Terminal : `cd ~/Documents/agent-studia`
2. `zsh lancer-agent.sh installer` : crée la clé d'accès et la copie.
3. Sur Railway, service studiaacademy, Variables : ajouter `AGENT_MESSAGERIE_KEY` et coller. Attendre la fin du redéploiement.
4. `zsh lancer-agent.sh test` : passage à blanc. Lire ce que l'agent aurait répondu.
5. `zsh lancer-agent.sh rejeu` : même essai sur les 8 derniers messages reçus, utile quand personne n'attend.

Claude Code doit être installé et connecté (`claude --version`).

## Tous les jours

| Commande | Effet |
|---|---|
| `caffeinate -i zsh lancer-agent.sh releve` | répond en continu, Mac gardé éveillé |
| `zsh lancer-agent.sh surveiller` | tableau en direct, dans une seconde fenêtre |
| `zsh lancer-agent.sh parler` | discuter : « réponds au 07 … », « qui attend ? » |

Relève toutes les 3 minutes aux heures de pointe, 5 ou 10 sinon, pause de 1 h 30 à 7 h. `Ctrl+C` arrête.

## Ce qu'il ne fait pas

- Il n'écrit pas si un collègue a écrit il y a moins de 30 minutes, ou moins de 24 h quand la conversation lui est attribuée (sauf si le client attend depuis 45 minutes : Jade tente d'abord de reprendre à 30).
- Il transmet réclamations, paiements, remises, entreprises et vocaux : notification sur le Mac, note dans la conversation, qui reste ouverte.
- Un prix, une date ou un lien absent de la page ou de l'offre citée est bloqué par le serveur.
- Une seule réponse par message du client. Rien aux clients silencieux depuis plus de 7 jours.

## Réglages

- Consignes : `consignes.md`. Décisions datées : `decisions-franck.md`. Pris en compte au passage suivant.
- Journaux : `logs/`, gardés 30 jours. Ils contiennent des messages de clients.
- Compte Claude : l'abonnement claude.ai du Mac. Pour passer par une clé API facturée à l'usage : `UTILISER_CLE_API=1` devant la commande.
- Couper l'accès : supprimer `AGENT_MESSAGERIE_KEY` sur Railway.
