/**
 * Vidéos de la page /formateurs. `null` : son emplacement n'apparaît pas.
 * Fichiers 16:9 dans public/formateurs/, moins de 10 Mo, avec une image d'attente.
 */
export interface VideoPage {
  src: string
  affiche: string
  titre: string
}

/** Le concept en images, de la description à la validation. */
export const VIDEO_CONCEPT: VideoPage | null = null

/** Comment marche Studia Live, avec de vraies captures. */
export const VIDEO_STUDIA_LIVE: VideoPage | null = null
