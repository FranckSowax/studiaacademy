#!/bin/zsh
# Agent messagerie Studia Academy, depuis le Terminal.
#   zsh lancer-agent.sh installer   → crée la clé d'accès (une seule fois)
#   zsh lancer-agent.sh test        → un passage à blanc : rien n'est envoyé
#   zsh lancer-agent.sh rejeu       → essai sur les derniers messages reçus : rien n'est envoyé
#   zsh lancer-agent.sh releve      → répond en continu (Ctrl+C pour arrêter)
#   zsh lancer-agent.sh surveiller  → tableau en direct, sans Claude
#   zsh lancer-agent.sh parler      → discuter avec l'agent (« réponds au 07 … »)
set -u
cd "${0:A:h}"
MODE="${1:-aide}"
PY=/usr/bin/python3
REGLAGES="$HOME/.config/studia-messagerie/env"
POLL_MINUTES="${POLL_MINUTES:-3}"   # fréquence aux heures de pointe
MODELE="${MODELE:-sonnet}"
DUREE_MAX=900                       # un passage est arrêté après 15 minutes
export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin:$PATH"

# L'agent utilise l'abonnement claude.ai du Mac. Une clé API présente dans le Terminal passerait
# avant lui et serait facturée à l'usage ; UTILISER_CLE_API=1 la garde.
[ -n "${UTILISER_CLE_API:-}" ] || unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL

# L'agent n'a que la messagerie : pas d'autre commande, pas de web, pas de connecteurs.
OPTIONS=(
  --model "$MODELE" --append-system-prompt-file consignes.md
  --setting-sources project --strict-mcp-config
  --tools "Bash,Read,Write"
  --allowedTools "Bash($PY messagerie.py:*)" "Read(./decisions-franck.md)" "Edit(./brouillons/**)"
)

# Minutes avant la prochaine relève, heure de Libreville (0 = pause de nuit, 1 h 30 à 7 h).
attente_releve() {
  local hm=$((10#$(TZ=Africa/Libreville date +%H%M)))
  if   (( hm >= 130 && hm < 700 ));   then echo 0
  elif (( hm >= 900 && hm < 1300 ));  then echo $POLL_MINUTES
  elif (( hm >= 1300 && hm < 1700 )); then echo 5
  elif (( hm >= 1700 && hm < 2330 )); then echo $POLL_MINUTES
  else echo 10
  fi
}

pret() {
  [ -f "$REGLAGES" ] || { echo "Lancez d'abord : zsh lancer-agent.sh installer"; exit 1; }
  mkdir -p logs brouillons
  # Les journaux contiennent des messages de clients : gardés 30 jours.
  find logs -name '*.log' -mtime +30 -delete
}
claude_present() {
  command -v claude >/dev/null || { echo "Claude Code introuvable. Installez-le : curl -fsSL https://claude.ai/install.sh | bash"; exit 1; }
}

tour() {
  local log="logs/passages-$(date +%F).log" pid garde rc
  rm -f brouillons/*.txt(N)
  echo "=== $(date '+%F %T') début ($MODE)" >> "$log"
  claude -p "$1" "${OPTIONS[@]}" --permission-mode dontAsk --no-session-persistence >> "$log" 2>&1 < /dev/null &
  pid=$!
  ( sleep $DUREE_MAX; kill $pid 2>/dev/null ) &
  garde=$!
  wait $pid; rc=$?
  kill $garde 2>/dev/null
  echo "=== $(date '+%F %T') fin ($MODE, code $rc)" >> "$log"
  echo "$(date '+%H:%M') passage terminé (code $rc)"
}

case "$MODE" in
  installer)
    if [ -f "$REGLAGES" ]; then echo "Une clé existe déjà. Je la remets dans le presse-papiers."
    else
      mkdir -p "${REGLAGES:h}"; chmod 700 "${REGLAGES:h}"
      ( umask 077; print -r -- "STUDIA_URL=https://www.studia.academy
AGENT_MESSAGERIE_KEY=$(openssl rand -hex 32)" > "$REGLAGES" )
    fi
    sed -n 's/^AGENT_MESSAGERIE_KEY=//p' "$REGLAGES" | tr -d '\n' | pbcopy
    echo "Clé copiée. Sur Railway, service studiaacademy, onglet Variables :"
    echo "  nom : AGENT_MESSAGERIE_KEY     valeur : collez (Cmd+V)"
    echo "Puis : zsh lancer-agent.sh test" ;;
  test)
    pret; claude_present
    $PY messagerie.py etat || exit 1
    echo "\nEssai à blanc en cours (rien ne sera envoyé)…"
    export MESSAGERIE_ESSAI=1
    tour "ESSAI à blanc. Traite les conversations en attente selon tes consignes ; les commandes d'envoi sont simulées. Termine par un compte rendu : pour chaque conversation, le texte que tu aurais envoyé ou la raison de la transmission."
    tail -n 80 "logs/passages-$(date +%F).log" ;;
  rejeu)
    pret; claude_present
    echo "Essai sur les derniers messages reçus (rien ne sera envoyé)…"
    export MESSAGERIE_ESSAI=1 MESSAGERIE_REJEU=1
    tour "ESSAI sur d'anciens messages, sans aucun envoi. Traite chaque conversation de a-traiter selon tes consignes, comme si le client venait d'écrire ; les commandes d'envoi sont simulées. Termine par un compte rendu en texte simple : pour chaque conversation, le nom, le message du client, puis ta réponse mot pour mot ou la raison de la transmission."
    tail -n 120 "logs/passages-$(date +%F).log" ;;
  releve)
    pret; claude_present
    echo "Réponse en continu (pointe : toutes les $POLL_MINUTES min, pause 1 h 30 – 7 h). Ctrl+C pour arrêter."
    while true; do
      while [ "$(attente_releve)" = "0" ]; do sleep 300; done
      $PY messagerie.py nouveau
      # 0 = du travail ; 1 = rien de nouveau ; 2 = site injoignable ou clé refusée (message déjà affiché).
      if [ $? -eq 0 ]; then
        avant=$(cat logs/actions-$(date +%F).log 2>/dev/null | wc -l)
        tour "RELÈVE. Traite les conversations en attente selon tes consignes."
        tail -n +$((avant + 1)) "logs/actions-$(date +%F).log" 2>/dev/null
      fi
      attente=$(attente_releve)
      sleep $(( (attente > 0 ? attente : 5) * 60 ))
    done ;;
  surveiller)
    pret
    while true; do
      vue=$($PY messagerie.py etat 2>&1)
      clear; print -r -- "$vue"
      echo "\nDernières actions de l'agent"
      tail -n 12 "logs/actions-$(date +%F).log" 2>/dev/null || echo "  aucune aujourd'hui"
      echo "\nActualisé toutes les 30 secondes. Ctrl+C pour quitter."
      sleep 30
    done ;;
  parler)
    pret; claude_present
    exec claude "${OPTIONS[@]}" ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
