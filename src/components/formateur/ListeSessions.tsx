import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { entier, jourLong, pct } from '@/lib/studia-live/suivi-regles'
import type { SessionAVenir } from '@/lib/formateur/sessions'
import type { SessionAnimee } from '@/lib/formateur/sessions-regles'

const VIDE = 'rounded-2xl border border-dashed border-[#f0ebe3] p-6 text-center text-sm text-gray-500'

/** Sessions à venir : date, titre, formation, code à donner aux participants. */
export function SessionsAVenir({ sessions, vide }: { sessions: SessionAVenir[]; vide: string }) {
  if (sessions.length === 0) return <p className={VIDE}>{vide}</p>
  return (
    <ul className="divide-y divide-[#f0ebe3] rounded-2xl border border-[#f0ebe3] bg-white">
      {sessions.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-gray-900">{s.titre}</span>
            <span className="block text-xs text-gray-500">
              {s.date ? jourLong(s.date) : 'Date à préciser'}
              {s.formation ? ` · ${s.formation}` : ''}
            </span>
          </span>
          <span className="rounded-full bg-[#fff7ed] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#a84d16]">
            {s.enCours ? 'En cours · ' : ''}
            {s.code}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Sessions clôturées : chacune mène à sa page de résultats. */
export function SessionsAnimees({ sessions, vide }: { sessions: SessionAnimee[]; vide: string }) {
  if (sessions.length === 0) return <p className={VIDE}>{vide}</p>
  return (
    <ul className="divide-y divide-[#f0ebe3] rounded-2xl border border-[#f0ebe3] bg-white">
      {sessions.map((s) => (
        <li key={s.id}>
          <Link href={`/professeur/sessions/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#fbf8f3]">
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-gray-900">{s.titre}</span>
              <span className="block text-xs text-gray-500">
                {s.date ? jourLong(s.date) : 'Date inconnue'} · {entier(s.participants)} participants · réussite {pct(s.reussite)}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
