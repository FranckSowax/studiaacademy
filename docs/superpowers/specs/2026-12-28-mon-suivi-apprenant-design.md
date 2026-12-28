# « Mon suivi » : la suite de la formation dans le compte de l'apprenant

Demande de Franck, 28/12/2026, pour la SOBRAGA. Remplace le parcours de réponse
des lots 1 et 2 (2026-12-17-suivi-post-formation-lots-1-2-design.md).

## Ce qui ne convenait pas

- La relance menait à une page sans compte, pas au profil de l'apprenant.
- Les ressources étaient derrière un petit bouton, sans conseils.
- Une seule question (« avez-vous refait votre tâche ? »), sans comparaison dans le temps.

## Ce qui est en place

- `/dashboard/suivi` : adresse courte. Ouvre la formation suivie, avec retour après connexion.
- `/dashboard/suivi/[espaceId]` : formation, diagnostic des tâches, ressources et conseils.
- Diagnostic : 3 tâches au plus, temps **avant** la formation (déclaré), puis à **30 et 90 jours**
  de `date_formation`. Une échéance se remplit jusqu'à l'ouverture de la suivante ; le serveur la choisit.
- Relance : un bouton vers « Mon suivi ». Les participants à jour ne sont pas relancés.
  Toujours 2 envois au plus : un par échéance.
- Admin : chiffres d'ensemble et liste nominative réservée à Studia. Rien de nominatif pour la direction.
- Conservation : 12 mois, purge par la tâche de nuit.

## Limites

- Le temps « avant » est déclaratif : le diagnostic d'entreprise est anonyme et ne peut pas être relié à une personne.
- « À 3 mois » est une lecture de la demande dictée (« un mois et 1000 »), d'après le calendrier du rapport de l'atelier.

## Mise en service

1. Appliquer `20270104120000_formation_suivi.sql`.
2. Exécuter à part `supabase/sobraga-suivi-contenu.sql` (conseils et demandes de l'atelier, espace non publié).
3. Relire puis publier l'espace dans le dossier de l'entreprise, et envoyer la relance.
