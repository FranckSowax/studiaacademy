/**
 * Vidéos de la page /formateurs. `null` : son emplacement n'apparaît pas.
 * Fichiers 16:9 dans public/formateurs/, moins de 10 Mo, avec une image d'attente.
 */
export interface VideoPage {
  src: string
  affiche: string
  titre: string
}

/** Le concept en images, de la description à la validation. Annonce l'essai de 24 h : la page ne l'affiche qu'avec lui. */
export const VIDEO_CONCEPT: VideoPage | null = {
  src: '/formateurs/concept.mp4',
  affiche: '/formateurs/concept.jpg',
  titre: 'Le parcours du formateur avec Studia, en vidéo',
}

/** Comment marche Studia Live, avec de vraies captures. */
export const VIDEO_STUDIA_LIVE: VideoPage | null = {
  src: '/formateurs/studia-live.mp4',
  affiche: '/formateurs/studia-live.jpg',
  titre: 'Comment marche Studia Live, en vidéo',
}
