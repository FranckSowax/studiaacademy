'use client'

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { jourCourt, pct } from '@/lib/studia-live/suivi-regles'
import type { ParticipantFormateur } from '@/lib/formateur/sessions-regles'

/**
 * Personnes formées par le formateur, avec recherche par prénom.
 * Ne reçoit jamais d'adresse e-mail : le regroupement est fait côté serveur.
 *
 * @example
 * <TableParticipants participants={participants} />
 */
export function TableParticipants({ participants }: { participants: ParticipantFormateur[] }) {
  const [recherche, setRecherche] = useState('')
  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return q ? participants.filter((p) => p.prenom.toLowerCase().includes(q)) : participants
  }, [participants, recherche])

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input aria-label="Rechercher un participant" placeholder="Prénom" value={recherche} onChange={(e) => setRecherche(e.target.value)} className="pl-9" />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[#f0ebe3] bg-white">
        {visibles.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">Aucun participant ne correspond.</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#f0ebe3]">
                {['Prénom', 'Sessions suivies', 'Réussite moyenne', 'Dernière session'].map((t) => (
                  <th key={t} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ebe3]">
              {visibles.map((p) => (
                <tr key={p.cle}>
                  <td className="px-4 py-2.5 text-sm font-medium text-gray-900">{p.prenom}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">{p.sessions}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">{pct(p.reussite)}</td>
                  <td className="px-4 py-2.5 text-sm text-gray-700">
                    {p.derniere.titre}
                    {p.derniere.date ? <span className="text-gray-400"> · {jourCourt(p.derniere.date)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
