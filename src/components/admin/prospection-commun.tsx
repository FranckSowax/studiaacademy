'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

/** Éléments partagés par les écrans de la prospection. */

export const CANAL: Record<string, string> = { email: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', note: 'Note', etape: 'Étape' }

export const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Libreville', dateStyle: 'short', timeStyle: 'short' }) : '—'

export type Info = { ok: boolean; texte: string } | null

/** Lance une action serveur, affiche son résultat et rafraîchit la page si elle a réussi. */
export function useGeste() {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [info, setInfo] = useState<Info>(null)
  const lancer = (geste: () => Promise<{ ok: true } | { ok: false; error: string }>, succes: string) =>
    demarrer(async () => {
      const r = await geste()
      setInfo(r.ok ? { ok: true, texte: succes } : { ok: false, texte: r.error })
      if (r.ok) router.refresh()
    })
  return { enCours, info, lancer }
}

export function Retour({ info }: { info: Info }) {
  if (!info) return null
  return <p className={`text-xs ${info.ok ? 'text-emerald-700' : 'text-red-700'}`} role="status">{info.texte}</p>
}
