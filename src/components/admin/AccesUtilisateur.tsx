'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { revokeEnrollment, type CompteTrouve } from '@/lib/formations/admin-actions'
import { peutRetirer } from '@/lib/formations/acces-regles'
import { InscrireQuelquUn, type FormationChoix } from '@/components/admin/InscrireQuelquUn'

export interface AccesLigne {
  id: string
  formation: string
  status: string
  note: string | null
}

const LIBELLES: Record<string, string> = {
  pending: 'Demande en attente',
  active: 'Accès ouvert',
  completed: 'Formation terminée',
  rejected: 'Demande refusée',
  revoked: 'Accès retiré',
}

/**
 * Accès aux formations en ligne d'un compte : liste, retrait d'un accès
 * ouvert, inscription manuelle à une autre formation.
 *
 * @example
 * <AccesUtilisateur compte={{ id, nom, email }} acces={acces} formations={formations} />
 */
export function AccesUtilisateur({
  compte,
  acces,
  formations,
}: {
  compte: CompteTrouve
  acces: AccesLigne[]
  formations: FormationChoix[]
}) {
  const router = useRouter()
  const [retrait, setRetrait] = useState<string | null>(null)
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const retirer = async (id: string) => {
    setOccupe(true)
    setErreur(null)
    const res = await revokeEnrollment(id, motif)
    setOccupe(false)
    if (!res.success) return setErreur(res.error || 'Retrait impossible. Réessayez.')
    setRetrait(null)
    setMotif('')
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {acces.length === 0 ? (
        <p className="text-sm text-gray-500">Aucune inscription à une formation en ligne.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {acces.map((a) => (
            <li key={a.id} className="space-y-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-900">{a.formation}</span>
                  <span className="block text-xs text-gray-500">
                    {LIBELLES[a.status] ?? a.status}
                    {a.note ? ` — ${a.note}` : ''}
                  </span>
                </span>
                {peutRetirer(a.status) && retrait !== a.id && (
                  <Button size="sm" variant="outline" onClick={() => { setRetrait(a.id); setMotif('') }}>
                    <Ban className="mr-1 h-4 w-4" />
                    Retirer l’accès
                  </Button>
                )}
              </div>
              {retrait === a.id && (
                <div className="space-y-2">
                  <Textarea rows={2} aria-label="Motif du retrait" placeholder="Motif du retrait (visible par l’élève)"
                    value={motif} onChange={(e) => setMotif(e.target.value)} />
                  <div className="flex gap-2">
                    <Button size="sm" variant="destructive" disabled={occupe || !motif.trim()} onClick={() => retirer(a.id)}>
                      {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmer le retrait'}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={occupe} onClick={() => setRetrait(null)}>Annuler</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <InscrireQuelquUn formations={formations} compte={compte} />
    </div>
  )
}
