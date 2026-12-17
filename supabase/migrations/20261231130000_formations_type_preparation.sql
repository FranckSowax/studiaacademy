-- ============================================================
-- Nouvelle catégorie de formation : « Préparations concours & recrutements ».
-- Les préparations de la section Concours (une formation Standard, dupliquée et
-- réorganisée en Intensif et Commando) y sont rangées. Idempotent.
-- ============================================================

alter type public.formation_type add value if not exists 'preparation_concours';
