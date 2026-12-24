'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { demanderEssai } from '@/lib/formateur/essais-actions'

/** Demande d'essai de 24 h, sans compte : nom et numéro WhatsApp. */
export function EssaiForm({ src }: { src: string | null }) {
  const router = useRouter()
  const [enCours, lancer] = useTransition()
  const [nom, setNom] = useState('')
  const [telephone, setTelephone] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [renvoye, setRenvoye] = useState(false)

  const envoyer = (e: React.FormEvent) => {
    e.preventDefault()
    lancer(async () => {
      setErreur(null)
      const r = await demanderEssai({ nom, telephone, src }).catch(() => ({ ok: false as const, error: 'Connexion interrompue. Réessayez.' }))
      if (!r.ok) setErreur(r.error)
      else if (r.jeton) router.push(`/formateurs/essai/${r.jeton}`)
      else setRenvoye(true)
    })
  }

  if (renvoye) {
    return <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">Ce numéro a déjà un essai. Nous venons de renvoyer son lien sur WhatsApp.</p>
  }
  return (
    <form onSubmit={envoyer} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="essai-nom">Nom et prénom</Label>
        <Input id="essai-nom" required maxLength={120} autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} className="h-11 bg-white" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="essai-telephone">WhatsApp</Label>
        <Input id="essai-telephone" required inputMode="tel" autoComplete="tel" placeholder="077 00 00 00" value={telephone} onChange={(e) => setTelephone(e.target.value)} className="h-11 bg-white" />
      </div>
      {erreur && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
      <Button type="submit" disabled={enCours} className="h-12 w-full rounded-xl bg-[#a84d16] text-base text-white hover:bg-[#8a3d12]">
        {enCours ? 'Ouverture…' : 'Ouvrir mon essai'}
      </Button>
      <p className="text-xs text-gray-600">Un essai par numéro. Nous vous envoyons le lien sur WhatsApp et pouvons vous y recontacter.</p>
    </form>
  )
}
