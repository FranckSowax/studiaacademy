// ============================================
// Génération d'une formation : extraction de la source puis sommaire (serveur)
// ============================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { extractSource, type SourceInput } from '@/lib/formations/source-extract'
import { genererSommaire } from '@/lib/mistral'

export interface DemandeGeneration {
  titre: string
  niveau: string
  objectif?: string
  matiere?: string
  source: SourceInput
}

/**
 * Crée une génération, en extrait le texte source et propose le sommaire à
 * valider. `surCreation` reçoit l'identifiant avant l'extraction, qui peut
 * durer une à deux minutes. L'appelant a vérifié le rôle admin.
 *
 * @example
 * const r = await creerGeneration(supabase, user.id, { titre, niveau, source: { type: 'texte', texte } })
 */
export async function creerGeneration(
  supabase: SupabaseClient,
  userId: string,
  demande: DemandeGeneration,
  surCreation?: (id: string) => Promise<void>,
): Promise<{ id: string | null; error: string | null }> {
  const { data: gen, error } = await supabase
    .from('formation_generations')
    .insert({
      created_by: userId,
      titre: demande.titre,
      niveau: demande.niveau,
      objectif: demande.objectif ?? null,
      matiere: demande.matiere ?? null,
      source_type: demande.source.type,
      status: 'extracting',
    })
    .select('id')
    .single()
  if (error) return { id: null, error: error.message }
  const id = gen.id as string

  try {
    await surCreation?.(id)

    // 1. Extraire le texte de la source
    const sourceContent = await extractSource(demande.source)
    if (!sourceContent.trim()) throw new Error('Aucun contenu extrait de la source')

    await supabase.from('formation_generations').update({ source_content: sourceContent }).eq('id', id)

    // 2. Générer le sommaire
    const outline = await genererSommaire({
      titre: demande.titre,
      niveau: demande.niveau,
      objectif: demande.objectif,
      source_content: sourceContent,
    })

    await supabase
      .from('formation_generations')
      .update({ outline: outline.sections ?? [], status: 'outline_ready' })
      .eq('id', id)
    return { id, error: null }
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erreur'
    await supabase.from('formation_generations').update({ status: 'extracting', error_message: message }).eq('id', id)
    return { id, error: message }
  }
}
