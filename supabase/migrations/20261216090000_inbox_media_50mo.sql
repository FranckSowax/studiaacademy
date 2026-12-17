-- ============================================================
-- Médiathèque : vidéos jusqu'à 50 Mo
-- ============================================================
-- La médiathèque accepte des fichiers jusqu'à 50 Mo. Au-delà de 16 Mo (limite de WhatsApp),
-- une vidéo ne part que sur Facebook et Instagram via la Diffusion ; la Messagerie reste à 16 Mo.

UPDATE storage.buckets
SET file_size_limit = 50 * 1024 * 1024
WHERE id = 'inbox-media';
