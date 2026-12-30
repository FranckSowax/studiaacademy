import { MessageCircle } from 'lucide-react'
import { lienWhatsApp } from '@/lib/formations-ia'

/**
 * Bouton WhatsApp toujours visible, en bas à droite : icône seule sur mobile pour
 * ne pas couvrir le contenu. Passe sous le menu mobile (z-50) et son voile (z-40).
 *
 * @example
 * <BoutonWhatsApp message="Bonjour, j’ai une question sur un concours" />
 */
export function BoutonWhatsApp({ message }: { message: string }) {
  return (
    <a
      href={lienWhatsApp(message)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Poser une question sur WhatsApp"
      className="fixed bottom-4 right-4 z-30 inline-flex h-12 w-12 items-center justify-center gap-2 rounded-full bg-[#0b7a55] text-sm font-semibold text-white shadow-lg shadow-black/25 ring-1 ring-white/30 transition-colors hover:bg-[#086044] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b7a55] sm:bottom-6 sm:right-6 sm:w-auto sm:px-4"
    >
      <MessageCircle className="h-5 w-5" aria-hidden />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  )
}
