// ============================================
// Médiathèque : suppression automatique après 3 jours (serveur uniquement)
// ============================================
// Appelée par la tâche planifiée horaire de la diffusion. Ne touche qu'aux fichiers listés
// dans wa_media_library : les photos des recherches clients (« requests/… », même bucket) restent.

import type { SupabaseClient } from '@supabase/supabase-js'
import { readMedia, saveMedia } from '@/lib/diffusion/runner'
import { LIBRARY_BUCKET } from './library'
import { LIBRARY_RETENTION_MS } from './library-retention'

const BATCH = 100
/** Garde-fou par passage ; le reste part au passage suivant. */
const MAX_BATCHES = 20

/**
 * Supprime les fichiers de plus de 3 jours : annonces de la diffusion, stockage Supabase, puis lignes.
 * Renvoie le nombre de fichiers supprimés ; lève une erreur si une étape échoue.
 */
export async function purgeExpiredLibrary(client: SupabaseClient, now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - LIBRARY_RETENTION_MS).toISOString()
  let deleted = 0
  for (let i = 0; i < MAX_BATCHES; i++) {
    const { data, error } = await client
      .from('wa_media_library')
      .select('id, storage_path')
      .lt('created_at', before)
      .order('created_at', { ascending: true })
      .limit(BATCH)
    if (error) throw new Error(`lecture: ${error.message}`)
    const rows = data ?? []
    if (!rows.length) break
    const ids = rows.map((r) => String(r.id))

    const expired = new Set(ids)
    const annonces = await readMedia(client)
    if (annonces.some((m) => expired.has(m.id))) {
      const failure = await saveMedia(client, annonces.filter((m) => !expired.has(m.id)))
      if (failure) throw new Error(`diffusion: ${failure}`)
    }

    // WHY: le stockage d'abord. S'il échoue, les lignes restent et le passage suivant réessaie ;
    // l'inverse laisserait dans Supabase des fichiers que plus rien ne référence.
    const { error: storageError } = await client.storage.from(LIBRARY_BUCKET).remove(rows.map((r) => String(r.storage_path)))
    if (storageError) throw new Error(`stockage: ${storageError.message}`)
    const { error: rowError } = await client.from('wa_media_library').delete().in('id', ids)
    if (rowError) throw new Error(`lignes: ${rowError.message}`)

    deleted += rows.length
    if (rows.length < BATCH) break
  }
  return deleted
}
