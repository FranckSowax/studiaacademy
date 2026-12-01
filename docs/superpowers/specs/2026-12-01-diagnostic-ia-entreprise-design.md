# Diagnostic IA entreprise — spécification

Date : 1er décembre 2026 · Statut : à valider

Référence : « Le générateur de questionnaires de diagnostic IA » (document interne du
28 novembre 2026, cas SOBRAGA). Cette spécification en reprend les barèmes, les référentiels
et les règles d'écriture, et décrit comment la plateforme les met en œuvre.

## 1. But

`/entreprise` devient la porte d'entrée d'un diagnostic IA. Un RH ou un gérant connecté décrit
son entreprise dans un formulaire court. L'équipe Studia déclenche la génération d'un
questionnaire adapté à son secteur et à ses départements, le relit, puis le publie. Le gérant
reçoit un lien à partager à ses équipes. Les réponses donnent à chaque employé un bilan
personnel, à la direction une synthèse, et à Studia la base pour proposer des formations.

Le but commercial est d'initier l'entreprise à l'IA : le diagnostic prépare l'atelier
d'initiation, puis les formations suivantes.

## 2. Décisions prises

| Sujet | Décision |
|---|---|
| Ancien diagnostic (QCM de compétences) | Supprimé : pages, API, composants et code associés. Ses tables restent en base, sans y toucher. |
| Déclenchement du modèle | Par un admin uniquement, une génération par demande, avec plafond quotidien. |
| Publication | Relecture et validation par un admin avant tout lien public. |
| Anonymat des employés | Ni nom ni e-mail. Département et fonction seulement. |
| Attente du gérant | « Votre questionnaire est en préparation », sans estimation chiffrée. |
| Réponses | Collectées dans la plateforme ; elles servent aussi de base aux propositions de formation. |
| Base technique | Le dossier entreprise côté admin (tables `company_*`), le client OpenRouter, les jetons et la limitation de débit existants. |

## 3. Parcours

### 3.1 Le gérant

1. `/entreprise` : présentation du diagnostic (ce que c'est, 8 minutes par employé, ce que la
   direction reçoit) et bouton « Demander mon diagnostic ». Les secteurs et le slider restent
   sous cet encart.
2. Non connecté : passage par `/login?redirect=/entreprise/diagnostic` (mécanisme de retour
   existant).
3. `/entreprise/diagnostic` : formulaire court, en une page.
4. Après envoi : écran « Votre questionnaire est en préparation ». L'équipe Studia est prévenue
   sur WhatsApp.
5. À la publication : e-mail et WhatsApp au gérant avec le lien court, et l'écran devient son
   tableau de suivi : lien, QR code, message prêt à transférer, taux de réponse par
   département, puis la synthèse.

Une seule demande en cours par compte. Une nouvelle demande est possible quand la précédente
est close ou refusée.

### 3.2 Le formulaire court (fiche entreprise)

| Champ | Forme | Obligatoire |
|---|---|---|
| Nom de l'entreprise | texte, 120 caractères | oui |
| Secteur | liste des 12 secteurs de `src/lib/secteurs.ts` | oui |
| Activité précise | texte court (« brasserie et embouteillage ») | oui |
| Ville | texte | non |
| Départements | 1 à 12 lignes : libellé, famille de métier (liste), effectif visé | oui, au moins 1 |
| Suite bureautique | Microsoft 365 · Google Workspace · autre · je ne sais pas | oui |
| Licence IA | aucune · Copilot Chat · Copilot payant · ChatGPT · Gemini · je ne sais pas | oui |
| Logiciels métier | texte libre court | non |
| Contact | nom, e-mail, WhatsApp (préremplis depuis le compte) | oui |

Familles de métier : production, maintenance, qualité-HSE, logistique et achats, finance et
comptabilité, RH, commercial et relation client, direction et management, informatique,
administration.

### 3.3 L'admin

Nouvelle page `/admin/entreprise/diagnostics` : liste des demandes par statut. Sur une demande :

- **Générer** : appelle le modèle. Bouton désactivé pendant l'appel et quand le plafond du jour
  est atteint.
- **Relire** : le catalogue s'affiche par département. L'admin peut renommer, retirer ou
  ajouter une tâche, changer les départements d'une tâche, corriger l'accroche. Les contrôles
  automatiques tournent à chaque enregistrement ; la publication est refusée tant qu'ils
  échouent.
- **Publier** : crée le lien, prévient le gérant.
- **Refuser** : avec un motif, envoyé au gérant.
- **Clore** : le lien n'accepte plus de réponses.
- **Tableau de bord complet** : tout ce que voit la direction, plus les pistes de solution, les
  cas candidats, la liste brute des réponses (suppression d'un doublon), les réponses signalées
  incohérentes, l'export CSV et JSON.
- **Proposer des formations** : voir § 7.

Sans modèle disponible, l'admin peut partir du **pack générique** (§ 5.4) et le retoucher à la
main : la publication ne dépend jamais du modèle.

### 3.4 L'employé

`/d/<code>` : aucun compte. Six écrans, aux couleurs Studia Academy, pensés pour le téléphone.

| # | Écran | Contenu |
|---|---|---|
| 0 | Accueil | « Où part votre temps ? », promesse (8 min, 3 tâches, 1 bilan), confidentialité, nom de l'entreprise, accroche du secteur |
| 1 | Profil | département (liste + « Autre » avec famille de métier), fonction, rapport aux outils d'IA (0 à 3) |
| 2 | Vos tâches | jusqu'à 3 tâches dans le catalogue filtré par département, plus tâches libres |
| 3 | Détail (1 à 3 fois) | fréquence, durée, puis heures par an et potentiel en direct ; sources, difficultés, forme du résultat, destinataires, souhaits, résultat idéal |
| 4 | Et au-delà | sujets à approfondir, format préféré, freins, question libre |
| 5 | Bilan | badge, heures par an, jours de travail, potentiel moyen, tâches classées ; impression |

Les réponses sont gardées dans le navigateur à chaque écran : l'employé peut fermer et
reprendre. L'envoi se fait à l'arrivée sur le bilan, puis est retenté tant qu'il échoue.

La question « ordinateur portable » et la transmission d'un document type du document de
référence ne sont pas reprises dans cette première version.

## 4. États d'une demande

```
demande ──générer──▶ a_valider ──publier──▶ publie ──clore──▶ clos
   │                     │
   └──────refuser────────┴──▶ refuse
```

`generation` est un état transitoire posé pendant l'appel au modèle (verrou contre le double
clic) ; un échec ramène à `demande` avec le message d'erreur conservé.

## 5. Génération

### 5.1 Ce que le modèle écrit

Uniquement la partie variable : le catalogue de tâches, l'accroche d'accueil, trois exemples de
fonction, les libellés sectoriels des six centres d'intérêt. Tout le reste (écrans, questions de
détail, barèmes, référentiels) est du code fixe et versionné (`referentiels_version`).

Une tâche : `{ id, label, d: [ids de départements] | ["*"], kw: [mots-clés], pistes: [...] }`.
Pas d'émoji : les icônes viennent d'une liste fermée d'icônes Lucide choisie par famille.

### 5.2 Appel

- Client `src/lib/ai/openrouter.ts`, sortie JSON, modèle lu dans `DIAGNOSTIC_GENERATION_MODEL`
  (repli sur le modèle de l'analyse entreprise).
- L'instruction reprend le gabarit du document de référence. Le nom de l'entreprise et les
  contacts ne sont pas envoyés au modèle : seulement secteur, activité, départements, familles,
  outils.
- Sortie validée par un schéma Zod, puis par les contrôles automatiques.
- Modèle, jetons et coût de l'appel sont enregistrés sur la demande.

### 5.3 Contrôles automatiques

- Chaque département a 6 à 12 tâches visibles, dont au moins 2 universelles.
- « Lire et rédiger des e-mails » et « Réunions et comptes rendus » sont présentes.
- Aucun libellé ne contient un mot interdit (Copilot, ChatGPT, IA, automatiser, Power Automate,
  Excel, macro, formule, en un clic, automatique, générer…).
- Libellé de 70 caractères au plus, identifiants uniques, au moins 3 mots-clés par tâche,
  chaque département cité existe dans la fiche.

Une sortie qui échoue est enregistrée telle quelle avec la liste des défauts : l'admin corrige à
la main ou relance.

### 5.4 Pack générique

Un catalogue de secours écrit dans le code : 2 tâches universelles et 5 à 6 tâches par famille
de métier, dans un vocabulaire neutre. Il sert quand le modèle est indisponible, et de point de
comparaison dans les tests des contrôles.

### 5.5 Garde-fous contre les abus

- Le gérant ne peut jamais déclencher le modèle.
- Une demande en cours par compte ; 3 demandes par compte et par jour au plus.
- `DIAGNOSTIC_GENERATION_DAILY_CAP` (20 par défaut) : nombre d'appels au modèle par jour, tous
  admins confondus.
- Verrou d'état : deux clics ne lancent qu'un appel.

## 6. Collecte des réponses

### 6.1 Envoi

`POST /api/d/<code>/reponses`

- Refusé si la demande n'est pas `publie`.
- Corps de 30 Ko au plus, validé par un schéma Zod : identifiants pris dans les référentiels et
  dans le catalogue de la demande, textes libres bornés.
- **Le serveur recalcule** heures, potentiel et total : les valeurs envoyées par le navigateur
  ne sont pas crues.
- Limitation de débit par adresse IP et par demande (mécanisme existant).
- Doublons : identifiant de navigateur `cid`. Même `cid` et même fonction : la réponse remplace
  la précédente et le compteur d'envois augmente. Fonction différente (ordinateur partagé) :
  nouvelle réponse.
- Tâche libre : rattachée à la tâche du catalogue la plus proche par mots-clés, sinon `custom` ;
  le libellé garde les mots de l'employé.
- Département « Autre » : saisie normalisée (minuscules, accents, espaces) pour le regroupement.
- Réponse au-delà de 1 600 heures par an : marquée incohérente, gardée, exclue des projections
  montrées à la direction.

### 6.2 Barèmes (fixes, identiques partout)

- Heures par an = fréquence (690 · 230 · 46 · 11 fois par an) × durée (10 · 22 · 45 · 90 ·
  150 min) ÷ 60, arrondi.
- Potentiel de 0 à 100, borné entre 8 et 97 : fréquence (34 · 30 · 22 · 12), durée (4 · 8 · 12 ·
  14 · 16), difficultés plafonnées à 26, forme du résultat (14 · 9 · 2), sources numériques +5,
  papier ou orales +3, au moins un souhait +4.
- Libellés : 70 et plus « Fort potentiel », 50 et plus « Bon potentiel », sinon « Potentiel à
  explorer ».
- Badge : Pionnier, Gros gisement de temps (250 h et plus), Explorateur, Prêt à démarrer.

Ces règles vivent dans un seul module pur, utilisé par le navigateur et par le serveur.

### 6.3 Ce que voit la direction

Uniquement des agrégats : répondants, heures par an, jours de travail, tâches qui pèsent le
plus, difficultés et sources pondérées par les heures, centres d'intérêt, formats préférés,
freins, taux de réponse par département face à l'effectif visé.

- Un département de moins de 3 répondants est fondu dans « Autres services ».
- Jamais de réponse individuelle, de fonction, de texte libre ni de liste brute.
- Les pistes de solution et les cas candidats restent réservés à l'équipe Studia.

## 7. Des réponses aux propositions de formation

Bouton admin « Proposer des formations » sur une demande publiée ou close, à partir de
3 réponses cohérentes.

1. **Signaux** calculés par des règles, sans modèle : pistes pondérées par les heures (collecte,
   rédaction, analyse, alertes, diffusion, recherche), centres d'intérêt, freins, niveau moyen,
   départements d'au moins 3 répondants.
2. **Correspondance** signal → proposition, selon le tableau du document de référence
   (chiffres → Excel et gros fichiers ; rédaction → rédaction assistée ; organisation et
   alertes → alertes et relances ; réunions → réunions et comptes rendus ; ressaisies → zéro
   ressaisie ; département de 3 répondants et plus → atelier métier ; relais IA → programme
   référents ; freins « par où commencer » ou « erreurs » chez 25 % et plus → clinique IA).
   L'atelier d'initiation est toujours proposé en premier.
3. Chaque proposition est rattachée à une formation publiée du catalogue quand il en existe une
   pour le secteur, sinon marquée « sur mesure ».
4. Les propositions sont écrites dans `company_proposals` (origine `diagnostic`, avec les
   chiffres qui les justifient). Le circuit existant prend la suite : l'admin retient ou
   écarte, envoie le bilan, établit le devis.

Aucun prix n'est écrit dans ce module : les prix viennent de la grille `tarifs.ts` au moment du
devis.

## 8. Données

Nouvelle migration. RLS activée sans politique, droits retirés à `anon` et `authenticated` :
tout passe par le serveur, comme les autres tables `company_*`.

**`company_diagnostics`**

| Colonne | Rôle |
|---|---|
| `id`, `created_at`, `updated_at` | |
| `company_id` → `company_profiles` | entreprise |
| `demandeur_id` → `auth.users` | le compte du gérant |
| `statut` | `demande · generation · a_valider · publie · clos · refuse` |
| `code` | code public court, unique, posé à la publication |
| `fiche` (jsonb) | la fiche entreprise telle que saisie |
| `config` (jsonb) | le catalogue et l'habillage validés |
| `defauts` (jsonb) | défauts relevés par les contrôles |
| `referentiels_version` | version des référentiels fixes |
| `modele`, `jetons_entree`, `jetons_sortie`, `cout` | trace de la génération |
| `genere_le`, `publie_le`, `clos_le`, `motif_refus`, `erreur` | |

**`company_diagnostic_responses`**

| Colonne | Rôle |
|---|---|
| `id`, `diagnostic_id` | |
| `cid`, `fonction_norm` | unicité `(diagnostic_id, cid, fonction_norm)` |
| `departement_id`, `departement_libre` | |
| `contenu` (jsonb) | la réponse validée, valeurs recalculées par le serveur |
| `total_heures`, `incoherente` | |
| `envois`, `premiere_reception`, `recue_le` | |

`company_proposals.origine` accepte en plus la valeur `diagnostic`.

`company_profiles` n'est pas modifiée : cette table n'a pas de migration dans le dépôt. La
fiche vit dans `company_diagnostics.fiche`. Si le compte n'a pas encore d'entreprise, elle est
créée avec le nom, le secteur, la ville et le contact.

Le code public est stocké en clair, volontairement : le gérant doit pouvoir le réafficher et
l'imprimer en QR code. Il ne donne accès qu'au questionnaire, jamais aux réponses.

## 9. Suppression de l'ancien diagnostic

Retirés du code : `/entreprise/diagnostic/*` (ancien contenu), `/diagnostic/[token]`,
`/api/diagnostic/*`, les composants et actions de création, d'analyse et de pack, la banque de
30 questions, le score par domaine, l'analyse RH par Mistral, la liste en lecture dans la fiche
admin.

- `/diagnostic/<ancien jeton>` affiche « Ce diagnostic n'est plus disponible » avec un lien vers
  `/entreprise`.
- Les tables de l'ancien système ne sont ni modifiées ni supprimées.
- `company_profiles` et la fiche admin de l'entreprise restent.

## 10. Livraison en lots

| Lot | Contenu | Visible pour |
|---|---|---|
| 1 | Suppression de l'ancien diagnostic, migration, règles et barèmes testés, formulaire de demande, page admin, génération, relecture | gérant, admin |
| 2 | Publication, questionnaire `/d/<code>`, collecte, bilan personnel | gérant, employés |
| 3 | Synthèse direction, tableau de bord admin, exports, propositions de formation | gérant, admin |

La suppression passe en premier parce que le nouveau parcours reprend la route
`/entreprise/diagnostic`. La publication arrive au lot 2, avec la page du questionnaire : à la
fin du lot 1, une demande relue attend à l'état `a_valider` et le gérant voit « en
préparation ». Une migration à appliquer avant la fusion du lot 1.

## 11. Tests

- Barèmes : heures, potentiel (bornes, plafond des difficultés), libellés, badge.
- Contrôles du catalogue : chaque règle, sur le pack générique et sur des sorties fautives.
- Lecture de la sortie du modèle : JSON valide, tronqué, hors schéma.
- Collecte : recalcul côté serveur, doublon, ordinateur partagé, tâche libre, département
  « Autre », incohérence, demande non publiée, corps trop gros, limitation de débit.
- Synthèse direction : seuil de 3 répondants, exclusion des incohérentes, aucune donnée
  individuelle dans la sortie.
- Propositions : chaque ligne du tableau de correspondance.
- Accès : un gérant ne lit que sa demande ; les actions admin exigent `requireAdmin()`.

## 12. Hors périmètre

- Génération des exercices d'atelier à partir des réponses.
- Création d'une session Studia Live depuis une demande.
- Estimation chiffrée affichée au gérant avant les réponses.
- Relances automatiques à J+5 et clôture automatique à J+8 (le message de relance est fourni,
  l'envoi reste manuel).
- Logo et couleurs de l'entreprise sur le questionnaire.

## 13. Points à connaître

- Les tables de l'ancien système et `company_profiles` n'ont pas de migration dans le dépôt :
  leur forme exacte en production n'a pas été vérifiée. Le lot 1 ne s'appuie que sur les
  colonnes déjà lues par le code actuel.
- La qualité du catalogue dépend du modèle choisi : la relecture par un admin reste
  obligatoire.
- Le mode hors ligne se limite à la reprise dans le navigateur et à la nouvelle tentative
  d'envoi ; pas de repli par fichier ou par e-mail.
