// ============================================
// Rattrapage des cadeaux impayés (serveur uniquement)
// ============================================
// Appelé par la tâche planifiée nocturne. Annule (et rend les places de) tout
// cadeau resté « en attente de paiement » alors que son paiement a échoué ou
// n'a jamais été ouvert : l'annulation faite à l'échec ou à la commande peut
// elle-même échouer et n'était jamais retentée. Les règles sont dans
// `rattrapage-regles.ts`.

import { createAdminClient } from '@/lib/supabase/admin'
import { cadeauxAAnnuler, type PaiementCadeau } from './rattrapage-regles'

type Admin = ReturnType<typeof createAdminClient>

/** Plafond de cadeaux examinés par nuit : les plus anciens d'abord. */
const CADEAUX_PAR_NUIT = 200

/**
 * Annule les cadeaux impayés dont le paiement ne viendra pas. Ne lève jamais ;
 * ne journalise ni nom, ni adresse, ni identifiant de cadeau. La fonction SQL
 * ne fait rien si le cadeau a été payé entre-temps.
 *
 * @example
 * const { examines, annules } = await rattraperCadeauxImpayes(createAdminClient())
 */
export async function rattraperCadeauxImpayes(
  admin: Admin,
  maintenant: Date = new Date(),
): Promise<{ examines: number; annules: number }> {
  const resultat = { examines: 0, annules: 0 }
  try {
    const { data, error } = await admin
      .from('cadeaux')
      .select('id, created_at')
      .eq('statut', 'en_attente_paiement')
      .order('created_at', { ascending: true })
      .limit(CADEAUX_PAR_NUIT)
    // WHY: sans lecture fiable, on n'annule rien plutôt que d'annuler à tort.
    if (error) throw new Error('lecture impossible')
    const cadeaux = (data ?? []).map((c) => ({ id: c.id as string, creeLe: c.created_at as string }))
    resultat.examines = cadeaux.length
    if (cadeaux.length === 0) return resultat

    const { data: lignes, error: erreurPaiements } = await admin
      .from('paiements_mobile_money')
      .select('cible_id, statut')
      .eq('cible_type', 'cadeau')
      .in('cible_id', cadeaux.map((c) => c.id))
    if (erreurPaiements) throw new Error('lecture impossible')
    const paiements: PaiementCadeau[] = (lignes ?? []).map((p) => ({
      cadeauId: p.cible_id as string,
      statut: p.statut as PaiementCadeau['statut'],
    }))

    for (const id of cadeauxAAnnuler(cadeaux, paiements, maintenant.toISOString())) {
      const { data: annule, error: erreurRpc } = await admin.rpc('annuler_cadeau', { p_cadeau_id: id })
      if (erreurRpc) {
        console.error(`[cadeaux] rattrapage: annulation impossible: ${erreurRpc.code ?? ''}`)
        continue
      }
      if (annule === true) resultat.annules += 1
    }
  } catch {
    console.error('[cadeaux] rattrapage des cadeaux impayés impossible')
  }
  return resultat
}
