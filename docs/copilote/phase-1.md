# Copilote — phase 1 : socle de données et de configuration

*17 décembre 2026. Profil validé par Franck le même jour (choix par défaut des questions ouvertes).*

## Ce que fait la phase

Aucun écran. Elle pose ce que les phases suivantes lisent :

| Fichier | Rôle |
|---|---|
| `src/lib/copilot/taxonomy.ts` | 10 intentions (8 métier + prise de contact + incertaine), définition et contre-exemple, version du schéma, correspondance avec l'intention v1 |
| `src/lib/copilot/criteria.ts` | critères de l'offre (format, thème, type, secteur, budget, période, ville, participants, offre nommée) et leur validation |
| `src/lib/copilot/facts.ts` | faits du contact, sourcés par numéro de ligne ; traduction ligne → identifiant de message |
| `src/lib/copilot/fields.ts` | fusion analyse / corrections humaines (détectée, incertaine, corrigée, confirmée, effacée, inconnue) |
| `src/lib/copilot/qualification.ts` | informations requises par intention et question prioritaire |
| `src/lib/copilot/pipeline.ts` | pipelines particulier et entreprise, donnée minimale de chaque étape, motifs de perte |
| `src/lib/copilot/reply-strategies.ts` | trois stratégies de réponse et filtre d'interdits (montant, date, lien, places, promesse) |
| `src/lib/copilot/settings-rules.ts` | réglages bornés, relus à la lecture ; verrou d'analyse |
| `src/lib/copilot/audit-rules.ts` | actions journalisables, nettoyage des détails |
| `src/lib/copilot/service.ts` | serveur : réglages, journal, verrou (client de base injectable) |
| `src/app/api/inbox/copilot/settings/route.ts` | lecture des réglages (équipe), modification (admins, journalisée) |
| `supabase/migrations/20261228120000_copilot_foundation.sql` | colonnes `copilot_*`, tables `wa_copilot_analyses`, `wa_copilot_fields`, `wa_copilot_audit` |

**Interrupteur** : réglage `enabled` (clé `copilot_settings` de `wa_settings`), et arrêt d'urgence `INBOX_COPILOT_DISABLED=true` qui l'emporte sur la base.

## Ce qu'elle ne fait volontairement pas

- Aucun appel au modèle, aucun écran, aucun envoi.
- La qualification v1 (`src/lib/inbox/analysis.ts`, volet « Analyse ») continue de fonctionner sans changement.
- Aucune réponse automatique, à aucune phase prévue.

## Vérifications

- `npx vitest run src/lib/copilot` : 61 tests (modules purs, services avec fausse base, route par rôle).
- Migration appliquée deux fois sur la base locale (idempotente) ; modification du journal refusée ; aucun droit pour `anon` / `authenticated`.
- Verrou d'analyse exercé contre l'API locale : premier appel accepté, second refusé, reprise après péremption, libération.

## Limites connues

- Le filtre d'interdits est volontairement large : « 1-2 personnes » est lu comme une date, une année comme un montant. Une suggestion écartée à tort coûte moins qu'un chiffre inventé.
- La taxonomie n'a pas été confrontée à de vraies conversations (question 1 du profil). Les mesures de la phase 7 diront où elle se trompe.
- Le pipeline entreprise exige que la conversation soit reliée à un dossier pour dépasser « Besoin qualifié » ; ce lien arrive en phase 6.

## Mise en production (accord requis avant chaque étape)

1. Appliquer la migration sur le projet STUDIA ACADEMY, comme pour les migrations `wa_*` :
   `npx supabase db query --linked -f supabase/migrations/20261228120000_copilot_foundation.sql`
   puis `npx supabase migration repair --status applied 20261228120000 --linked`.
2. Déployer l'application. Rien ne change pour l'équipe tant que la phase 2 n'est pas livrée.

## Retour arrière

Le code ne lit ces tables qu'à travers des routes nouvelles : retirer le code suffit. Pour retirer aussi le schéma (perd les corrections et le journal du copilote) :

```sql
DROP TABLE IF EXISTS public.wa_copilot_audit, public.wa_copilot_fields, public.wa_copilot_analyses;
DROP FUNCTION IF EXISTS public.wa_copilot_audit_no_update();
DROP INDEX IF EXISTS public.wa_conversations_copilot_stage_idx;
ALTER TABLE public.wa_conversations
  DROP COLUMN IF EXISTS copilot_intent, DROP COLUMN IF EXISTS copilot_pipeline,
  DROP COLUMN IF EXISTS copilot_stage, DROP COLUMN IF EXISTS copilot_stage_at,
  DROP COLUMN IF EXISTS copilot_lost_reason, DROP COLUMN IF EXISTS copilot_lock_at;
DELETE FROM public.wa_settings WHERE key = 'copilot_settings';
```
