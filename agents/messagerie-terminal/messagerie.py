#!/usr/bin/python3
"""Messagerie Studia Academy depuis le Terminal (aucune dépendance, Python 3.9+).

  etat                        tableau des conversations en attente
  nouveau                     code 0 s'il y a du travail pour l'agent, 1 sinon
  a-traiter                   liste JSON des conversations à traiter
  chercher "07 99 49 30"      retrouve une conversation (numéro ou nom)
  lire ID [--concours a,b]    fil, pages concours et catalogue
  repondre ID --ref R [--concours a,b] [--offres k] [--fiches k]
                              envoie le texte de brouillons/ID.txt
  transmettre ID --ref R      laisse à l'équipe, motif dans brouillons/ID.txt
  classer ID --ref R          rien à répondre (« merci », « ok »)
  stop ID --ref R             le client ne veut plus être contacté

MESSAGERIE_ESSAI=1 : rien n'est envoyé ni modifié ; le serveur passe le texte au filtre.
MESSAGERIE_REJEU=1 : en plus, a-traiter donne les derniers messages reçus, même répondus.
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
# La clé vit hors du dossier de l'agent : Claude ne peut pas la lire.
REGLAGES = os.path.expanduser("~/.config/studia-messagerie/env")
ETAT = os.path.join(ICI, ".etat.json")
REJEU = os.path.join(ICI, ".rejeu.json")  # message rejoué par conversation
RELANCE_S = 3600  # travail inchangé : on relance l'agent au plus une fois par heure
ID = re.compile(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")
RAISONS = {
    "jade_d_abord": "Jade répond d'abord",
    "humain_actif": "un collègue s'en occupe",
    "deja_transmis": "transmise à l'équipe : À VOUS",
    "rien_a_repondre": "à vérifier dans la messagerie",
    "stop": "client désabonné",
    "trop_ancien": "plus de 7 jours",
}


class Erreur(Exception):
    pass


class SansRedirection(urllib.request.HTTPRedirectHandler):
    """La clé ne doit jamais suivre une redirection vers un autre site."""

    def redirect_request(self, *a, **k):
        return None


def reglages():
    r = {}
    try:
        with open(REGLAGES, encoding="utf-8") as f:
            for ligne in f:
                if "=" in ligne and not ligne.lstrip().startswith("#"):
                    k, v = ligne.split("=", 1)
                    r[k.strip()] = v.strip()
    except OSError:
        raise Erreur("Réglages absents : lancez « zsh lancer-agent.sh installer ».")
    if not r.get("STUDIA_URL", "").startswith(("https://", "http://127.0.0.1")) or not r.get("AGENT_MESSAGERIE_KEY"):
        raise Erreur("Réglages incomplets : lancez « zsh lancer-agent.sh installer ».")
    return r


def appel(chemin, corps=None):
    r = reglages()
    req = urllib.request.Request(
        r["STUDIA_URL"].rstrip("/") + "/api/agent/messagerie" + chemin,
        data=None if corps is None else json.dumps(corps).encode("utf-8"),
        headers={"Authorization": "Bearer " + r["AGENT_MESSAGERIE_KEY"], "Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.build_opener(SansRedirection).open(req, timeout=130) as rep:
            return json.load(rep)
    except urllib.error.HTTPError as e:
        try:
            msg = json.load(e)
            msg = " ".join([msg.get("error", "")] + msg.get("details", []))
        except Exception:
            msg = ""
        aide = {401: "Clé refusée : la clé du Mac et celle de Railway diffèrent.", 503: "Accès pas encore ouvert : ajoutez AGENT_MESSAGERIE_KEY sur Railway."}
        raise Erreur("HTTP %d. %s" % (e.code, aide.get(e.code) or msg))
    except (urllib.error.URLError, OSError) as e:
        raise Erreur("Connexion impossible : %s" % getattr(e, "reason", e))


def propre(t):
    """Retire les caractères de contrôle d'un texte de client avant de l'afficher."""
    return re.sub(r"[\x00-\x1f\x7f-\x9f]+", " ", str(t or "")).strip()


def duree(minutes):
    m = minutes or 0
    return "%d min" % m if m < 60 else "%d h" % (m // 60) if m < 1440 else "%d j" % (m // 1440)


def tableau(r):
    print("Messagerie Studia, %s%s" % (time.strftime("%H:%M"), "  (Jade est coupée)" if r.get("jade_coupee") else ""))
    for titre, cle in (("À traiter par l'agent", "a_traiter"), ("En attente, laissées par l'agent", "en_attente")):
        print("\n%s : %d" % (titre, len(r[cle])))
        for c in r[cle]:
            print("  %-7s %-22s %s" % (duree(c["attente_minutes"]), propre(c["nom"] or c["telephone"])[:22], propre(c["extrait"])[:70]))
            if c["raison"]:
                print("          → %s" % RAISONS.get(c["raison"], c["raison"]))


def nouveau():
    try:
        with open(ETAT) as f:
            etat = json.load(f)
    except (OSError, ValueError):
        etat = {}
    cles = sorted("%s:%s" % (c["id"], c["dernier_message"]) for c in appel("")["a_traiter"])
    lancer = bool(set(cles) - set(etat.get("vus", []))) or (bool(cles) and time.time() - etat.get("dernier", 0) >= RELANCE_S)
    with open(ETAT, "w") as f:
        json.dump({"vus": cles, "dernier": time.time() if lancer else etat.get("dernier", 0)}, f)
    return 0 if lancer else 1


def journal(ligne):
    os.makedirs(os.path.join(ICI, "logs"), exist_ok=True)
    with open(os.path.join(ICI, "logs", "actions-%s.log" % datetime.date.today()), "a", encoding="utf-8") as f:
        f.write("%s %s\n" % (time.strftime("%H:%M"), propre(ligne)))


def prevenir(texte):
    """Notification sur le Mac ; sans effet ailleurs."""
    try:
        subprocess.run(["/usr/bin/osascript", "-e", "on run a", "-e", 'display notification (item 1 of a) with title "Messagerie Studia"', "-e", "end run", texte], capture_output=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        pass


def liste(v):
    return [x.strip() for x in (v or "").split(",") if x.strip()]


def agir(a):
    brouillon = os.path.join(ICI, "brouillons", a.id + ".txt")
    corps = {"action": a.commande, "dernier_message": a.ref}
    texte = ""
    if a.commande in ("repondre", "transmettre"):
        try:
            with open(brouillon, encoding="utf-8") as f:
                texte = f.read().strip()
        except OSError:
            raise Erreur("Écrivez d'abord le texte dans brouillons/%s.txt" % a.id)
        if a.commande == "repondre":
            corps.update(texte=texte, concours=liste(a.concours), offres=liste(a.offres), fiches=liste(a.fiches))
        else:
            corps["motif"] = texte
    if os.environ.get("MESSAGERIE_ESSAI"):
        appel("/" + a.id, {"action": "essai", "proposition": corps})  # lève une erreur si le filtre refuse
        journal("ESSAI %s %s %s" % (a.commande, a.id[:8], texte))
        print("ESSAI accepté, rien n'est parti : %s" % json.dumps(corps, ensure_ascii=False))
    else:
        r = appel("/" + a.id, corps)
        journal("%s %s %s" % (a.commande, a.id[:8], texte))
        print(json.dumps(r, ensure_ascii=False))
        if a.commande == "transmettre":
            prevenir("À vous : " + texte[:150])
    if texte:
        os.remove(brouillon)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="commande", required=True)
    for n in ("etat", "nouveau", "a-traiter"):
        s.add_parser(n)
    s.add_parser("chercher").add_argument("texte")
    lire = s.add_parser("lire")
    lire.add_argument("id")
    lire.add_argument("--concours", default="")
    for n in ("repondre", "transmettre", "classer", "stop"):
        q = s.add_parser(n)
        q.add_argument("id")
        q.add_argument("--ref", required=True)
        if n == "repondre":
            for o in ("--concours", "--offres", "--fiches"):
                q.add_argument(o, default="")
    a = p.parse_args()
    if getattr(a, "id", None) and not ID.match(a.id):
        raise Erreur("Identifiant de conversation invalide.")
    if a.commande == "etat":
        tableau(appel(""))
    elif a.commande == "nouveau":
        return nouveau()
    elif a.commande == "a-traiter":
        rejeu = bool(os.environ.get("MESSAGERIE_REJEU"))
        vues = appel("?rejeu=1" if rejeu else "")["a_traiter"]
        if rejeu:
            with open(REJEU, "w") as f:
                json.dump({c["id"]: c["dernier_message"] for c in vues}, f)
        print(json.dumps(vues, ensure_ascii=False, indent=1))
    elif a.commande == "chercher":
        print(json.dumps(appel("", {"recherche": a.texte})["conversations"], ensure_ascii=False, indent=1))
    elif a.commande == "lire":
        q = {"concours": a.concours}
        if os.environ.get("MESSAGERIE_REJEU"):
            with open(REJEU) as f:
                q["jusqua"] = json.load(f).get(a.id, "")
        print(json.dumps(appel("/%s?%s" % (a.id, urllib.parse.urlencode(q))), ensure_ascii=False, indent=1))
    else:
        agir(a)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Erreur as e:
        print("Erreur : %s" % e, file=sys.stderr)
        sys.exit(2)
