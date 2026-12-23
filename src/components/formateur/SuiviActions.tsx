'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChoixFichiers } from '@/components/formateur/ChoixFichiers'
import { envoyerDocuments } from '@/components/formateur/envoi-documents'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { accepterAccord, demanderChangement } from '@/lib/formateur/depots-actions'

const COUPURE = { ok: false as const, error: 'Connexion interrompue. Réessayez.' }

/** Réponse du formateur à l'accord affiché : l'accepter, ou demander un changement. */
export function ReponseAccord({ jeton, proposeLe }: { jeton: string; proposeLe: string }) {
  const router = useRouter()
  const [enCours, lancer] = useTransition()
  const [changer, setChanger] = useState(false)
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  const envoyer = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    lancer(async () => {
      setErreur(null)
      const r = await action().catch(() => COUPURE)
      if (r.ok) router.refresh()
      else setErreur(r.error)
    })

  return (
    <div className="mt-5 space-y-4">
      {changer ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            envoyer(() => demanderChangement(jeton, message))
          }}
          className="space-y-3"
        >
          <Label htmlFor="changement">Que souhaitez-vous changer ?</Label>
          <Textarea id="changement" required rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={enCours} className="rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]">{enCours ? 'Envoi…' : 'Envoyer ma demande'}</Button>
            <Button type="button" variant="outline" disabled={enCours} onClick={() => setChanger(false)} className="rounded-xl">Revenir à l’accord</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={enCours} onClick={() => envoyer(() => accepterAccord(jeton, proposeLe))} className="rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]">
            {enCours ? 'Enregistrement…' : 'J’accepte cet accord'}
          </Button>
          <Button variant="outline" disabled={enCours} onClick={() => setChanger(true)} className="rounded-xl">Demander un changement</Button>
        </div>
      )}
      {erreur && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
    </div>
  )
}

/** Ajout de supports à un dossier déjà déposé. */
export function AjoutDocuments({ jeton }: { jeton: string }) {
  const router = useRouter()
  const [fichiers, setFichiers] = useState<File[]>([])
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function envoyer() {
    setEnvoi(true)
    setErreur(null)
    const e = await envoyerDocuments(jeton, fichiers)
    setEnvoi(false)
    setErreur(e)
    // WHY: même après un échec partiel, les fichiers arrivés sont dans le dossier.
    setFichiers([])
    router.refresh()
  }

  return (
    <div className="mt-4 space-y-3">
      <ChoixFichiers id="ajout-fichiers" fichiers={fichiers} onChange={setFichiers} disabled={envoi} />
      <p className="text-xs text-gray-500">PDF, Word, PowerPoint ou images. 5 fichiers au plus par dossier, 50 Mo chacun.</p>
      {fichiers.length > 0 && (
        <Button onClick={envoyer} disabled={envoi} className="rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]">
          {envoi ? 'Envoi…' : `Ajouter ${fichiers.length > 1 ? `ces ${fichiers.length} fichiers` : 'ce fichier'}`}
        </Button>
      )}
      {erreur && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
    </div>
  )
}
