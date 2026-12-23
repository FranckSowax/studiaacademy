import { confirmerDocuments, preparerDocuments } from '@/lib/formateur/depots-actions'
import { BUCKET_DEPOTS, extensionDe, TYPES_DOCUMENTS } from '@/lib/formateur/depots-regles'
import { createClient } from '@/lib/supabase/client'

/**
 * Envoie des supports dans un dossier, directement du navigateur au stockage,
 * puis les fait vérifier par le serveur. Renvoie le message d'erreur, ou null.
 *
 * @example
 * const erreur = await envoyerDocuments(jeton, fichiers)
 */
export async function envoyerDocuments(jeton: string, fichiers: File[]): Promise<string | null> {
  try {
    const prep = await preparerDocuments(jeton, fichiers.map((f) => ({ nom: f.name, taille: f.size })))
    if (!prep.ok) return prep.error
    const stockage = createClient().storage.from(BUCKET_DEPOTS)
    for (const [i, envoi] of prep.envois.entries()) {
      // Un fichier en échec n'arrête pas les autres : le serveur compte ceux qui sont arrivés.
      await stockage
        .uploadToSignedUrl(envoi.chemin, envoi.token, fichiers[i], { contentType: TYPES_DOCUMENTS[extensionDe(fichiers[i].name)] })
        .catch(() => null)
    }
    const fin = await confirmerDocuments(jeton)
    if (!fin.ok) return fin.error
    const manquants = fichiers.length - fin.recus
    if (manquants > 0) return `${manquants} fichier${manquants > 1 ? 's ne sont pas arrivés' : ' n’est pas arrivé'}. Réessayez.`
    return null
  } catch {
    return 'L’envoi des fichiers a été interrompu. Réessayez.'
  }
}
