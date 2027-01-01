import { avertirSiNonConfigure } from '@/lib/studia-live/demarrage'

/** Exécuté une fois au démarrage du serveur Next.js. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    avertirSiNonConfigure()
    // Import différé : ce fichier est compilé aussi pour le runtime edge.
    const { planifierReprise } = await import('@/lib/jade/reprise-planifiee')
    planifierReprise()
  }
}
