-- ============================================================
-- Concours : vidéo de présentation de la préparation (16:9) et prix retenu
-- pour chaque demande.
-- ============================================================

-- Vidéo de présentation de la préparation (YouTube, Vimeo ou fichier MP4/WebM en https).
alter table public.concours add column if not exists prepa_video_url text;

-- Prix annoncé au candidat au moment de sa demande (FCFA TTC) : inscription seule 10 000,
-- sinon prix de la formule conseillée (inscription offerte).
alter table public.concours_inscriptions
  add column if not exists prix_fcfa integer check (prix_fcfa is null or prix_fcfa >= 0);
