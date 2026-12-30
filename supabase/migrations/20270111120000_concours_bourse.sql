-- ============================================================
-- Concours : nouvelle famille « bourse » (bourses d'études), avec son badge.
-- À appliquer APRÈS la mise en ligne du code : l'ancien code ne connaît pas
-- cette famille et ne pourrait plus afficher la fiche.
-- ============================================================

alter table public.concours drop constraint if exists concours_famille_check;
alter table public.concours add constraint concours_famille_check check (famille in (
  'certification', 'test_langue', 'concours_emploi', 'concours_ecole',
  'programme_jeunes_pro', 'volontariat', 'competition', 'recrutement', 'bourse'));

-- Bourses du gouvernement turc (Türkiye Bursları).
update public.concours set famille = 'bourse'
where ref_agent = 'CC-038' and famille = 'competition';
