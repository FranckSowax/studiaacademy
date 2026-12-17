-- ============================================================
-- Concours, certifications, recrutements : nouvelle famille « recrutement »
-- (offres d'emploi et appels à candidatures sans épreuve écrite commune).
-- Les fiches de recrutement direct quittent « concours_emploi ».
-- ============================================================

alter table public.concours drop constraint if exists concours_famille_check;
alter table public.concours add constraint concours_famille_check check (famille in (
  'certification', 'test_langue', 'concours_emploi', 'concours_ecole',
  'programme_jeunes_pro', 'volontariat', 'competition', 'recrutement'));

-- BEAC (recrutements directs), Commission CEMAC, BDEAC, BCEAO : sélection sur dossier et entretiens.
update public.concours set famille = 'recrutement'
where ref_agent in ('CC-010', 'CC-012', 'CC-013', 'CC-023') and famille = 'concours_emploi';
