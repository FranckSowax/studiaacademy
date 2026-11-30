// ============================================
// Rattrapage des cadeaux impayés — règle pure (sans E/S)
// ============================================
// Quels cadeaux « en attente de paiement » il faut annuler (et dont il faut
// rendre les places) parce que leur paiement n'aboutira pas.

export interface CadeauImpaye {
  id: string
  /** Date de création, ISO. */
  creeLe: string
}

export interface PaiementCadeau {
  cadeauId: string
  statut: 'en_attente' | 'paye' | 'echec' | 'rembourse'
}

/** Délai après lequel un cadeau resté sans aucun paiement est abandonné. */
export const DELAI_SANS_PAIEMENT_HEURES = 24

/**
 * Identifiants des cadeaux impayés à annuler : tous leurs paiements ont échoué,
 * ou ils n'ont aucun paiement depuis plus de 24 h.
 * WHY: un paiement « en attente » ou « payé » protège le cadeau — il peut
 * encore aboutir, la base tranche ; on n'annule jamais sur une simple lenteur.
 *
 * @example
 * cadeauxAAnnuler([{ id: 'a', creeLe }], [{ cadeauId: 'a', statut: 'echec' }], new Date().toISOString())
 * // ['a']
 */
export function cadeauxAAnnuler(cadeaux: CadeauImpaye[], paiements: PaiementCadeau[], maintenant: string): string[] {
  const parCadeau = new Map<string, PaiementCadeau['statut'][]>()
  for (const p of paiements) {
    const liste = parCadeau.get(p.cadeauId) ?? []
    liste.push(p.statut)
    parCadeau.set(p.cadeauId, liste)
  }
  const limite = Date.parse(maintenant) - DELAI_SANS_PAIEMENT_HEURES * 3600 * 1000
  return cadeaux
    .filter((c) => {
      const statuts = parCadeau.get(c.id) ?? []
      if (statuts.some((s) => s === 'en_attente' || s === 'paye')) return false
      if (statuts.includes('echec')) return true
      return Date.parse(c.creeLe) < limite
    })
    .map((c) => c.id)
}
