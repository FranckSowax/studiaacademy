import type { VideoPage } from '@/lib/formateur/videos'

/** Vidéo 16:9 avec les commandes du navigateur, son compris. Rien n'est téléchargé avant la lecture. */
export function LecteurVideo({ video }: { video: VideoPage }) {
  return (
    <video controls playsInline preload="none" poster={video.affiche} aria-label={video.titre} className="aspect-video w-full rounded-2xl bg-[#141828]">
      <source src={video.src} type="video/mp4" />
    </video>
  )
}
