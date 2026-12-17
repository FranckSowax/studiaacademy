# Copilote de messagerie — profil d'activité (phase 0)

*Rédigé le 17 décembre 2026, à valider avant toute ligne de code.*
*Référence : prompt maître « Copilote de messagerie adaptatif ». Consigne de Franck : copilote dans la messagerie, **aucune réponse automatique pour le moment**.*

Sources lues : `docs/messagerie.md`, `src/lib/inbox/*` (analyse, offres, panier, recherches, envoi, identité), `src/components/inbox/*`, migrations `wa_*`, `fia_*`, `formations`, `src/lib/entreprise/*`, `src/lib/formations-ia-pricing.ts`, `src/lib/config/app-config.ts`.
**Non lu** : aucune conversation réelle. La base de production n'est pas accessible depuis cette session et la base locale ne contient que des données de recette. La taxonomie ci-dessous vient donc du code et de l'offre, pas d'un échantillon : c'est la principale réserve de ce profil (question 1).

---

## 1. L'activité en dix lignes

1. Studia Academy, à Libreville (Gabon), vend des formations professionnelles, surtout autour de l'intelligence artificielle.
2. Quatre familles d'offre : formations **en ligne** (table `formations`, dont la collection « Upgrade Métier » par secteur), **événements en présentiel** (`presentiel_sessions`), **Formations IA en présentiel** à date fixe (`fia_formations` + `fia_sessions`, places limitées) et **offre Entreprise** (catalogue B2B F1–F8, dossier, diagnostic, proposition, devis, bilan).
3. Les clients sont des particuliers (salariés, indépendants, étudiants) et des structures (entreprises, institutions) qui forment une équipe.
4. Le canal principal est WhatsApp, via WAHA, dans la messagerie partagée `/messagerie`, ouverte à toute l'équipe active (admins et agents).
5. Les prix sont en FCFA et viennent toujours de la base ; certaines Formations IA sont « sur devis » (prix nul), le tarif groupe s'applique dès 3 participants.
6. Le paiement se fait par mobile money (Airtel Money, Moov Money) via le portail de paiement du site.
7. Le parcours particulier va du premier message à l'inscription (panier → `fia_inscrire` ou page de la formation), puis au paiement.
8. Le parcours entreprise passe par un dossier dans l'admin (`/admin/entreprises`) : séances, analyse, proposition, devis, bilan.
9. L'équipe écrit en français, sur un ton chaleureux et direct, avec quelques émojis (voir `offers-rules.ts`, `cart-messages.ts`).
10. Une qualification IA existe déjà (jalon 5) : stade d'achat, intention, objections, prochaine action, bilan quotidien. Le copilote la prolonge ; il ne la double pas.

---

## 2. Paramètres d'adaptation

Degré de certitude : **S** = sûr (vu dans le code ou la base), **P** = probable (déduit), **H** = hypothèse à confirmer.

| Paramètre | Valeur proposée pour Studia | Source | Certitude |
|---|---|---|---|
| **Intentions** | voir 2.1 (8 intentions + « prise de contact » + « incertaine ») | `analysis.ts` (`INTENTS`, 9 valeurs), familles d'offre | P |
| **Critères de l'offre** | format (en ligne / présentiel / en entreprise), thème (`formations.categorie`), type de formation (`type_formation`), secteur métier (`secteur_slug`), budget (FCFA), période souhaitée, ville, nombre de participants | colonnes `formations`, `presentiel_sessions`, `fia_sessions`, règle de tarif groupe | S |
| **Faits du contact** | métier ou poste, objectif, niveau numérique, structure, rôle dans la décision, financeur (soi-même / employeur), échéance, moyen de paiement envisagé, nombre de personnes à former | qualification existante (`preferred_format`, `payment_mentioned`), dossier entreprise | P |
| **Objet recommandable** | formation en ligne publiée, événement publié à venir, session de Formation IA ouverte | `loadOffers()` (`offers.ts`), panier (`cart.ts`) | S |
| **Fraîcheur** | `is_published` ; date de début future ; `places_restantes` > 0 et statut `planifiee`/`confirmee` pour une session IA ; `places_max` pour une formation à places limitées | vue des places restantes, migration `places_limitees` | S |
| **Pipelines et étapes** | particulier : découverte → intéressé → en réflexion → prêt à acheter → inscrit, paiement en attente → client payé (+ perdu) ; entreprise : distinct, voir 2.3 | `PURCHASE_STAGES`, `factStageFromInscriptions`, dossier entreprise | S (particulier) / H (entreprise) |
| **Documents** | sélection d'offres (fiches + récapitulatif + lien panier), inscription Formation IA avec lien de paiement, médiathèque (brochures) ; devis entreprise en option | `offers-rules.ts`, `cart.ts`, `library.ts`, `entreprise/devis.ts` | S |
| **Règles de prix** | prix de la base, sans validation ; tarif groupe automatique dès 3 ; « sur devis » jamais chiffré dans la messagerie ; aucune remise connue | `formations-ia-pricing.ts`, `offers.ts` | S, remises H |
| **Interdits de contenu** | montant (FCFA, F CFA, XAF, « 50 000 F », « 50k »), date ou délai chiffré, lien, nombre de places restantes, promesse de certificat reconnu, de diplôme, d'emploi ou de prise en charge, informations sur un autre client | principes du prompt + secteur formation | P |
| **Facteurs du score** | voir 2.4 (option, plus tard) | — | H |
| **Stratégies de réponse** | qualifier, faire avancer, traiter une objection | prompt maître ; objections existantes (`OBJECTIONS`) | P |
| **Gestes du client** | **aucun** (consigne : pas de réponse automatique ; WAHA Core n'envoie pas de boutons fiables) | consigne, `docs/messagerie.md` §3 | S |
| **Passage de main** | réclamation ou remboursement ; paiement annoncé par le client (vérifier la réception) ; demande de remise ; demande entreprise (vers la personne qui tient les dossiers) ; question sur une prise en charge ou une attestation officielle | pratique du métier | H |
| **Réglages** | interrupteur général du copilote, plafonds d'analyses et de suggestions par jour et par conversation, nombre de messages lus par l'analyse, délai avant qu'une relance soit due | `analysisSettings()` (variables d'environnement) | P |

### 2.1 Intentions proposées

Chaque intention change ce que montre le panneau ; sinon elle serait fusionnée.

| Clé | Définition | Contre-exemple | Ce que le panneau montre |
|---|---|---|---|
| `explore_offer` | Cherche à se former sans savoir encore quoi | « Combien coûte *Clavier Express* ? » → `specific_offer` | questions de qualification, puis recommandations |
| `specific_offer` | Demande prix, date, lieu ou contenu d'une offre nommée | « Je veux me former à l'IA » → `explore_offer` | fiche de l'offre, sessions ouvertes, panier |
| `payment` | Inscrit ou sur le point de payer : moyen, confirmation, reçu | « C'est combien ? » → `specific_offer` | inscriptions du numéro, état du paiement, passage de main si paiement annoncé |
| `company` | Former une équipe ou une structure, demande de devis | un salarié qui paie seul sa formation → `explore_offer` | faits entreprise, lien vers le dossier entreprise, pas de recommandations grand public |
| `off_catalog` | Thème, format ou lieu absent du catalogue | une offre existe mais la date ne convient pas → objection « date » | recherche client (`W-XXXXXXXX`) |
| `learner_support` | Déjà client : accès, replay, attestation, problème technique | question avant achat → `specific_offer` | historique d'inscriptions, réponses rapides, passage de main |
| `complaint` | Mécontentement, remboursement, litige | une simple objection de prix → objection | passage de main obligatoire, aucune suggestion commerciale |
| `partnership` | Formateur, partenaire, prestataire, candidature, presse | une entreprise qui veut former ses salariés → `company` | faits du contact, transfert, aucun catalogue |
| `first_contact` | Salut, rien de demandé encore | — | question d'ouverture |
| `uncertain` | Le modèle ne sait pas trancher | — | qualification manuelle |

Correspondance avec l'existant : `information`/`pricing`/`schedule` → `explore_offer` ou `specific_offer` ; `enrollment`/`payment` → `payment` ou `specific_offer` ; `support` → `learner_support` ; `partnership` est scindé en `company` et `partnership`. L'ancien champ reste lu pour les analyses déjà en base (version 1).

### 2.2 Informations requises par intention (question prioritaire)

| Intention | Ordre de priorité |
|---|---|
| `explore_offer` | objectif → format → thème → budget → période |
| `specific_offer` | offre visée → format/ville (si présentiel) → nombre de participants → période |
| `payment` | inscription concernée → moyen de paiement |
| `company` | structure → nombre de personnes → thèmes → rôle dans la décision → échéance |
| `off_catalog` | thème → format → période |
| `learner_support` | formation suivie → nature du problème |

### 2.3 Pipeline entreprise (hypothèse)

contact → besoin qualifié (structure + nombre + thème connus) → dossier ouvert dans l'admin → proposition ou devis envoyé → accepté → formation réalisée. Motifs de perte : budget, calendrier, concurrent, sans suite. **Question 4** : faut-il relier la conversation au dossier entreprise existant, ou garder un pipeline propre à la messagerie ?

### 2.4 Score d'opportunité (option, plus tard)

Aujourd'hui, `intent_score` est donné par le modèle : il n'est pas explicable. Proposition, à mettre en place quand il y aura du volume : intention explicite 20, offre identifiée 15, format connu 10, période connue 10, budget ou financeur connu 15, client actif depuis moins de 48 h 10, panier envoyé 10, inscription en attente 10. Total 100. Une règle qui ne s'applique pas à une intention sort du calcul.

---

## 3. Ce qui existe et que le copilote réutilise

| Besoin | Existant | Fichiers |
|---|---|---|
| Conversations, messages, attribution, note interne, clôture | oui | `wa_conversations`, `wa_messages`, `conversation-rules.ts`, `send.ts` |
| Accès et rôles | toute l'équipe active ; admin / collab | `identity.ts` (`getInboxIdentity`) |
| Appel au modèle | OpenRouter (modèle en variable d'environnement), Mistral en repli, coût suivi, plafond quotidien | `lib/ai/openrouter.ts`, `analyze.ts` |
| Analyse validée et tolérante | `validateAnalysis`, `extractModelJson`, masquage des e-mails et numéros, 30 derniers messages | `analysis.ts` |
| Correction du stade par les faits | inscriptions `fia_inscriptions` du même numéro | `factStageFromInscriptions`, `retainedStage` |
| Catalogue proposable et fiches WhatsApp | formations, Upgrade Métier, événements ; textes reconstruits côté serveur | `offers.ts`, `offers-rules.ts`, `OffersPanel.tsx` |
| Panier et inscription au nom du client | `fia_inscrire`, prix recalculés, envoi en plusieurs messages avec reprise | `cart.ts`, `cart-messages.ts`, `CartPanel.tsx` |
| Demandes hors catalogue | recherches `W-XXXXXXXX` | `requests.ts`, `RequestPanel.tsx` |
| Phrases rapides, médiathèque, liens | oui | `quick-replies.ts`, `library.ts`, `links.ts` |
| Bilan quotidien et tâches planifiées | analyse horaire, bilan de nuit | `api/inbox/jobs/*` |
| Réglages clé/valeur validés à la lecture | `wa_settings` | `settings.ts` |
| Dossier, devis et analyse entreprise | oui, dans l'admin | `src/lib/entreprise/*` |

## 4. Ce qui manque

1. **Faits sourcés** : l'analyse ne cite aucun message. Il faut des numéros de ligne `#n` traduits en identifiants de message, et des preuves pour l'intention.
2. **Corrections humaines** stockées à part, jamais écrasées par une ré-analyse.
3. **Version du schéma d'analyse** et **verrou** (l'analyse horaire et le bouton « Ré-analyser » peuvent se croiser).
4. **Panneau latéral** à côté du fil : aujourd'hui l'analyse est un volet du champ de saisie, ouvert à la demande.
5. **Réponses suggérées** filtrées par le code, avec mesure d'usage.
6. **Envoi idempotent** : ni le texte, ni la sélection, ni le panier ne portent d'identifiant de demande ; un double-clic peut envoyer deux fois.
7. **Tâches et relances** datées, portant leur brouillon, annulées quand le client répond ; vue « Mes actions du jour ».
8. **Journal d'audit** du copilote (sans corps de message).
9. **Interrupteur général** du copilote.

## 5. Modules retenus et écartés

**Socle (retenu)** : analyse v2 (intention, faits sourcés, critères, langue, preuves) ; qualification guidée et corrections ; panneau piloté par l'intention ; réponses suggérées filtrées ; envoi idempotent des envois existants ; dossier (étape, prochaine action, tâches, relances, « Mes actions du jour ») ; audit, réglages, interrupteur.

**Options retenues** :
- *Recommandations du catalogue* : le catalogue est interrogeable (`loadOffers`, sessions IA). Classement en code pur, trois offres au plus, critères remplis et écarts affichés.
- *Transfert entre collaborateurs* : l'équipe compte plusieurs personnes, l'attribution existe déjà.
- *Score d'opportunité et mesures* : après les phases du socle, une fois le volume suffisant.

**Options écartées** :
- *Réponses automatiques aux boutons* : consigne explicite (« pas de réponses automatiques pour le moment »), et WAHA Core ne garantit pas les boutons.
- *Prix proposé, marge et validation* : aucune remise ni négociation dans le code ; à rouvrir si la question 5 le demande.
- *Document commercial depuis la conversation* : le panier fait déjà office de document pour les particuliers ; le devis entreprise vit dans l'admin. Rouvrable avec la question 4.
- *Agent rédacteur* : en dernier, après un bilan d'usage, et seulement en mode brouillon.

## 6. Questions ouvertes (avec ma proposition par défaut)

1. **Échantillon de conversations** : puis-je lire, en lecture seule, 50 à 100 conversations récentes de la production pour valider la taxonomie ? Rien ne serait recopié, les exemples du profil seraient reformulés. *Par défaut : je construis avec la taxonomie 2.1 et on l'ajuste avec les mesures d'« incertaine » et de corrections.*
2. **Taxonomie** : les huit intentions de 2.1 vous conviennent-elles ? *Par défaut : oui.*
3. **Panneau** : remplacer le volet « Analyse » du champ de saisie par un panneau latéral à onglets à droite du fil (replié sur mobile) ? *Par défaut : oui, le volet actuel disparaît une fois le panneau en place.*
4. **Entreprise** : relier une conversation à un dossier entreprise existant (et pousser l'étape du pipeline depuis le dossier) ? *Par défaut : lien simple vers le dossier, pas de synchronisation d'étapes en phase 1.*
5. **Remises** : quelqu'un peut-il accorder une remise par WhatsApp, et jusqu'où ? *Par défaut : non ; toute demande de remise devient un passage de main.*
6. **Passage de main** : qui reprend une réclamation, un paiement annoncé, un dossier entreprise ? *Par défaut : un admin, via une tâche « vérification » assignée.*
7. **Modèle** : réutiliser le modèle OpenRouter déjà configuré (`INBOX_ANALYSIS_MODEL`) pour l'analyse et les suggestions ? *Par défaut : oui, avec une variable distincte facultative pour les suggestions.*
8. **Transfert de données** : les extraits envoyés à OpenRouter restent masqués (e-mails, numéros) ; les faits du contact (poste, structure) y figureront. Est-ce acceptable ? *Par défaut : oui, sans nom de personne.*
9. **Langues** : français seulement, ou aussi l'anglais ? *Par défaut : réponses suggérées dans la langue du contact, interface en français.*
10. **Personne qui valide** : vous (Franck) pour la taxonomie et le jeu d'évaluation de 20 à 40 conversations étiquetées ? *Par défaut : oui.*

## 7. Plan de livraison

Une demande de fusion par phase, vers `main`, chacune avec tests (`npx vitest run`), lint et build. Migrations additives, appliquées en production uniquement avec votre accord, une par une, comme pour `wa_*`.

| Phase | Contenu | Écran |
|---|---|---|
| 1 | Modules purs du métier (`taxonomy`, `criteria`, `facts`, `pipeline`, `reply-strategies`) ; migration : version et verrou d'analyse, corrections, audit, réglages copilote ; interrupteur | aucun |
| 2 | Analyse v2 (intention, faits sourcés, preuves, langue) ; `panelPlan` ; panneau latéral en lecture ; état dégradé sans modèle | panneau |
| 3 | Qualification guidée : corrections, confirmations, question prioritaire, clic → message source | panneau |
| 4 | Réponses suggérées (3 stratégies, filtre d'interdits, compte des écartées, mesure d'usage) | panneau + champ de saisie |
| 5 | Recommandations du catalogue ; identifiant de demande sur tous les envois existants | panneau |
| 6 | Dossier : étape, motif de perte, tâches, relances avec brouillon, « Mes actions du jour » | panneau + page |
| 7 | Options : transfert, score, mesures | — |
| 8 | Agent rédacteur (brouillon seulement), après bilan d'usage | — |

Aucune phase n'envoie de message sans qu'un humain clique sur « Envoyer ».

## 8. Points de vigilance

- Le fichier `CLAUDE.md` situé dans le dossier parent (`~/Downloads`) décrit un autre projet (Mboté, monorepo pnpm/Drizzle) : il ne s'applique pas à ce dépôt, qui reste sur Next.js, npm, Supabase et Vitest.
- La branche courante (`perf/videos-formations-legeres`) porte des modifications non commitées sans rapport : le copilote partira d'une branche dédiée créée depuis `main`.
