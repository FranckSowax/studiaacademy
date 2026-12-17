import type { createAdminClient } from '@/lib/supabase/admin'
import { BUCKET_RESSOURCES, lireRessources, retirerFichiers } from './ressources-acces'
import { cheminFichier, lireRessourceInput, validerFichier } from './ressources-regles'

/**
 * Crée une ressource et, s'il y en a un, envoie son fichier dans le bucket
 * privé. Serveur uniquement : l'appelant a déjà vérifié le rôle admin et
 * l'appartenance de l'espace à l'entreprise.
 */

type Admin = ReturnType<typeof createAdminClient>
type Echec = { ok: false; error: string }

export async function enregistrerRessource(
  admin: Admin,
  espaceId: string,
  saisie: unknown,
  fichier: File | null,
): Promise<{ ok: true; id: string } | Echec> {
  const lu = lireRessourceInput(saisie)
  if (!lu.ok) return lu
  const controle = fichier ? validerFichier(fichier) : null
  if (controle && !controle.ok) return controle
  if (!fichier && !lu.valeurs.texte && lu.valeurs.demandes.length === 0) {
    return { ok: false, error: 'Ajoutez un texte, des demandes ou un fichier.' }
  }

  const rubrique = (await lireRessources(admin, [espaceId])).filter((r) => r.groupe === lu.valeurs.groupe)
  const ordre = rubrique.reduce((max, r) => Math.max(max, r.ordre), 0) + 1
  const { data, error } = await admin.from('formation_ressources').insert({ espace_id: espaceId, ...lu.valeurs, ordre }).select('id').single()
  if (error || !data) {
    console.error(`[ressources] ressource non créée (${error?.code})`)
    return { ok: false, error: 'Enregistrement impossible. Réessayez dans un instant.' }
  }
  const id = (data as { id: string }).id
  if (!fichier || !controle?.ok) return { ok: true, id }

  const chemin = cheminFichier(espaceId, id, controle.extension)
  const envoi = await admin.storage
    .from(BUCKET_RESSOURCES)
    .upload(chemin, Buffer.from(await fichier.arrayBuffer()), { contentType: fichier.type || 'application/octet-stream', upsert: false })
  if (envoi.error) {
    // Pas de ressource sans son fichier : on retire la ligne qui vient d'être créée.
    await admin.from('formation_ressources').delete().eq('id', id)
    console.error('[ressources] envoi du fichier impossible')
    return { ok: false, error: 'Le fichier n’a pas pu être enregistré. Réessayez.' }
  }
  const pose = await admin.from('formation_ressources').update({ fichier_chemin: chemin, fichier_nom: fichier.name.slice(0, 160) }).eq('id', id)
  if (pose.error) {
    // La ligne ne connaît pas son fichier : on retire les deux plutôt que de laisser un orphelin.
    console.error(`[ressources] chemin du fichier non enregistré (${pose.error.code})`)
    await retirerFichiers(admin, [chemin])
    await admin.from('formation_ressources').delete().eq('id', id)
    return { ok: false, error: 'Le fichier n’a pas pu être enregistré. Réessayez.' }
  }
  return { ok: true, id }
}
