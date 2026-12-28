-- Vidéo de présentation 16:9 de la préparation EG@ sur sa fiche concours.
-- Fichier servi par le site : public/concours-videos/prepa-eg-ingenieurs.mp4. Rejouable.
update public.concours
set prepa_video_url = 'https://www.studia.academy/concours-videos/prepa-eg-ingenieurs.mp4', updated_at = now()
where slug = 'concours-eg-ecoles-ingenieurs';
