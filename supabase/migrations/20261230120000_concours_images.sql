-- ============================================================
-- Concours : affiche officielle ou logo de l'institution.
--
-- image_url     : copie hébergée chez nous (bucket public « concours-images »),
--                 jamais un lien direct vers le site de l'institution.
-- image_type    : « affiche » (avis ou affiche du concours) ou « logo ».
-- image_origine : URL du fichier d'origine (évite de re-télécharger la même image).
-- image_page    : page officielle où l'image a été trouvée.
--
-- Le bucket est écrit par la clé service (API de l'agent, actions admin).
-- ============================================================

alter table public.concours
  add column if not exists image_url     text,
  add column if not exists image_type    text check (image_type is null or image_type in ('affiche', 'logo')),
  add column if not exists image_origine text,
  add column if not exists image_page    text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('concours-images', 'concours-images', true, 3 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
