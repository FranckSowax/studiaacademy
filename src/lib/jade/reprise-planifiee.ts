// Passage de reprise de Jade, lancé au démarrage du serveur (src/instrumentation.ts).

/** Toutes les 5 minutes : Jade reprend les conversations restées sans réponse. */
const RESUME_EVERY_MS = 5 * 60_000

/**
 * Ne tourne que sur Railway en production : ni en local, ni sur les aperçus,
 * qui peuvent lire la même base.
 */
export function planifierReprise(env: Record<string, string | undefined> = process.env): boolean {
  if (env.RAILWAY_ENVIRONMENT_NAME !== 'production') return false
  let running = false
  setInterval(async () => {
    if (running) return
    running = true
    try {
      const { jadeResumeWaiting } = await import('./service')
      const replied = await jadeResumeWaiting()
      if (replied) console.info(`[jade] reprise : ${replied} réponse(s)`)
    } catch (error) {
      console.error('[jade] reprise :', error instanceof Error ? error.message.slice(0, 120) : 'erreur')
    } finally {
      running = false
    }
  }, RESUME_EVERY_MS).unref()
  return true
}
