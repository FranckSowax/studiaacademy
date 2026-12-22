# Prompt — Onglet « Diffusion » de Studia Academy (campagnes WhatsApp / Facebook / Instagram)

> Adaptation à Studia Academy du prompt générique « Diffusion multicanal » (Twinsk,
> `twinsk-main/docs/prompts/diffusion-campagnes-multicanal.md`), via sa première
> adaptation Mi Casa Gabon. Toutes les règles marquées **PIÈGE** du prompt d'origine
> restent valables : elles viennent de bugs réels. Ce document ne décrit que **ce qui
> change** pour Studia Academy et les valeurs du §0 ; pour le reste (verrou atomique,
> cadences, bilan par canal, journal, interface), le prompt d'origine fait foi.

---

## §0 — Adaptation (rempli)

| # | Point | Valeur Studia Academy |
|---|---|---|
| 1 | **Source des « produits »** | Les **offres de la messagerie** (`loadOffers()`, `src/lib/inbox/offers.ts`) : formations **publiées** (`formations.is_published`), collection **Upgrade Métier** (formations rattachées à un secteur) et **événements présentiels publiés à venir** (`presentiel_sessions.is_published`, `date_debut` ≥ maintenant). Une offre est **publiable** si elle a une **image de couverture** joignable par une adresse publique (`coverUrlAllowed` : chemin du site ou fichier https du site / du stockage Supabase). Le prix est toujours connu (`prix_fcfa`, 0 = « Gratuit »). Les formations IA (`fia_formations`) ne sont pas diffusées dans ce premier lot. |
| 1b | **Catégories** | Une catégorie = la **rubrique** d'une formation (`formations.categorie`, sinon « Formations en ligne ») ; toutes les Upgrade Métier forment la catégorie « Upgrade Métier » ; tous les événements la catégorie « Événements ». Ordre : catégories de formations dans l'ordre du catalogue (`ordre`), puis Upgrade Métier, puis Événements. |
| 2 | **WhatsApp non officiel** | **WAHA** auto-hébergé sur Railway (session `StudiaAcademy`, `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_SESSION`), client `src/lib/whatsapp/index.ts`. `POST /api/sendText`, `/api/sendImage`, `/api/sendVideo` (groupe `…@g.us`, chaîne `…@newsletter`), `POST /api/{session}/status/image|video` (statut), `GET /api/{session}/groups`, `GET /api/{session}/channels`, santé `GET /api/sessions/{session}` → **connecté = `status === "WORKING"`**. **Pas de boutons ni de fiche catalogue native** : l'échelle de repli du §5.1 se réduit à « image + légende avec le lien en clair ». |
| 3 | **Comptes Meta** | Page Facebook et compte Instagram professionnel de Studia Academy. Variables Railway : `META_PAGE_ID`, `META_PAGE_TOKEN` (jeton de Page longue durée), `META_IG_USER_ID`, `META_GRAPH_VERSION` (facultatif). Sans elles, Facebook / Instagram s'affichent « non configurés » et sont passés sans erreur. |
| 4 | **Stockage** | Table **existante** `wa_settings` (clé/valeur JSON, RLS active, clé de service seulement — migration `20261031120000_wa_inbox.sql`). Clés : `diffusion:1` … `diffusion:12`, `diffusion_media`. Nouvelle table `playbook_log` (journal) : migration `supabase/migrations/20261220120000_diffusion_journal.sql`, appliquée par l'utilisateur avant la fusion. |
| 4b | **Médiathèque** | Les annonces référencent un fichier de la **médiathèque de la messagerie** (`wa_media_library`, bucket privé `inbox-media`, images et vidéos mp4) au lieu d'une URL libre : on téléverse là où l'équipe téléverse déjà. Au moment d'envoyer, le serveur **signe une URL d'une heure** : publique, non géobloquée, lisible par WAHA et par Meta (c'est le « proxy public » du §5.6). |
| 5 | **Authentification** | `getInboxIdentity()` (`src/lib/inbox/identity.ts`) : rôle effectif `public.current_staff_role()` = **agent messagerie**, admin ou super admin. Les formateurs, élèves et visiteurs reçoivent `403`. Page `/messagerie/diffusion` (le layout `(inbox)` refait la vérification), routes sous `/api/inbox/diffusion/…` qui vérifient chacune l'identité. |
| 6 | **Fuseau et devise** | `getAppConfig()` : fuseau `country.timezone` (`Africa/Libreville`), montants via `formatMoney` (**FCFA**). Rien en dur ailleurs. |
| 7 | **Canal d'alerte** | **E-mail** (`src/lib/email/send.ts`) aux **admins actifs** de la table `collaborators` qui ont une adresse — WhatsApp étant justement le canal en panne. Toujours aussi : bandeau rouge dans l'onglet Diffusion + ligne au journal. Au plus une alerte toutes les 3 heures par processus. |
| 8 | **Lien profond** | Formation : `<site>/formations/en-ligne/<slug>` (la fiche a un aperçu de partage avec l'image de couverture). Upgrade Métier : même fiche. Événement : `<site>/formations/presentiel`. Chaque lien porte `utm_source=<canal>`, `utm_medium=diffusion`, `utm_campaign=diffusion-<n>`. Adresse du site : `getAppConfig().brand.siteUrl` = **https://www.studia.academy** (jamais le domaine nu). |

## Ce qui change par rapport au prompt d'origine

- **Catalogue → catégories d'offres.** `offer_id` est remplacé par `categories: string[]`
  (vide = toutes les catégories publiables). Changer la liste remet le curseur à zéro.
- **Rotation à l'intérieur d'une catégorie.** Une catégorie compte souvent plus d'offres
  que le nombre publié par créneau : à chaque tour complet de la boucle des catégories,
  la fenêtre avance de `maxProductsPerHour` offres (enroulement en fin de liste). Toutes
  les formations finissent par passer, sans tirage au hasard.
- **Légende WhatsApp** = la fiche d'offre déjà envoyée par la messagerie (`offerCard`) :
  titre, sous-titre, type, durée ou date et lieu, prix, lien d'inscription.
- **En-tête de créneau** : « 🎓 *{Catégorie}* » + nombre d'offres + rappel du site.
- **Suppression automatique** : ce même passage horaire supprime les fichiers de la médiathèque de plus
  de 3 jours (annonce, fichier dans le bucket `inbox-media`, ligne `wa_media_library`).
- **Cron** : route `POST /api/inbox/jobs/diffusion`, protégée par `INBOX_CRON_SECRET`
  (`Authorization: Bearer …`) comme les autres tâches de la messagerie ; refus si le secret
  n'est pas configuré. À appeler chaque heure à la minute 10 (service cron Railway).
  Pas de planificateur interne : un passage manqué est rattrapé au créneau suivant.
- **Cadences** : 1 500 ms entre deux messages WhatsApp, 4 000 ms entre deux annonces de
  la médiathèque, campagnes en série — inchangé.
- **Pas de création / renommage de groupe** depuis l'onglet dans ce premier lot : on
  choisit un groupe existant du numéro connecté.
- **Le prestataire de paiement n'est jamais nommé** dans les textes publiés.

## Variables d'environnement

```
WAHA_BASE_URL / WAHA_API_KEY / WAHA_SESSION   déjà en place (messagerie)
INBOX_CRON_SECRET                              déjà en place (≥ 16 caractères)
META_PAGE_ID                                   id de la Page Facebook
META_PAGE_TOKEN                                jeton de Page longue durée
                                               (pages_manage_posts, pages_read_engagement,
                                                instagram_basic, instagram_content_publish)
META_IG_USER_ID                                id du compte Instagram professionnel relié
META_GRAPH_VERSION                             facultatif (défaut v23.0)
```

## Critères d'acceptation (adaptés)

1. Connecté en **Agent messagerie**, je vois « Diffusion » dans l'en-tête de la
   messagerie ; un formateur ou un élève qui ouvre `/messagerie/diffusion` est renvoyé,
   et les routes `/api/inbox/diffusion…` lui répondent `403`.
2. Je crée une campagne, je choisis un groupe WhatsApp, je laisse « toutes les
   catégories », j'active les offres à 9 h et 18 h : à 9 h 10 le groupe reçoit l'en-tête
   d'une catégorie puis 3 offres avec couverture, prix et lien de la fiche.
3. Au créneau suivant, c'est la catégorie suivante ; après la dernière, la boucle revient
   au début et passe aux offres suivantes de chaque catégorie.
4. Une formation non publiée, sans couverture ou un événement passé ne part jamais.
5. Trois déclenchements dans la même heure : rien ne part deux fois.
6. WhatsApp déconnecté : e-mail aux admins, Facebook / Instagram continuent s'ils sont
   configurés, bandeau rouge dans l'onglet.
7. Un groupe déjà pris par une campagne est refusé avec le nom de cette campagne.
8. Je supprime une campagne : son emplacement redevient libre, son journal reste lisible.
