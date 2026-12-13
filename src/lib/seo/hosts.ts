/** Domaines techniques de l'hébergeur : ils servent le site, mais ne doivent pas être indexés. */
const SUFFIXES_TECHNIQUES = ['.up.railway.app', '.railway.internal']

/**
 * Indique si la requête arrive par une adresse technique de l'hébergeur plutôt que par
 * l'adresse publique du site.
 *
 * WHY: Google indexait studiaacademy-production.up.railway.app en doublon de
 * www.studia.academy. On ne redirige pas : des webhooks et des liens déjà envoyés
 * passent par cette adresse. On demande seulement aux moteurs de ne pas l'indexer.
 *
 * @example
 * estHoteTechnique('studiaacademy-production.up.railway.app') // true
 * estHoteTechnique('www.studia.academy') // false
 */
export function estHoteTechnique(hote: string | null | undefined): boolean {
  if (!hote) return false
  const nom = hote.trim().toLowerCase().replace(/:\d+$/, '')
  return SUFFIXES_TECHNIQUES.some((suffixe) => nom.endsWith(suffixe))
}
