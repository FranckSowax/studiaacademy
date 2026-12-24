'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChoixFichiers } from '@/components/formateur/ChoixFichiers'
import { envoyerDocuments } from '@/components/formateur/envoi-documents'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { demanderChangement, demanderCorrections, validerVersion } from '@/lib/formateur/depots-actions'

const COUPURE = { ok: false as const, error: 'Connexion interrompue. Réessayez.' }
const PRINCIPAL = 'rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]'

const MESSAGES = {
  changement: { action: demanderChangement, ouvrir: 'Demander un changement', label: 'Que souhaitez-vous changer ?' },
  corrections: { action: demanderCorrections, ouvrir: 'Demander des corrections', label: 'Que faut-il corriger ?' },
} as const

/**
 * Réponse du formateur : un message à l'équipe et, en relecture, la validation
 * de la mise en ligne, confirmée dans la page.
 *
 * @example
 * <ReponseFormateur jeton={jeton} type="corrections" />
 */
export function ReponseFormateur({ jeton, type }: { jeton: string; type: keyof typeof MESSAGES }) {
  const router = useRouter()
  const [enCours, lancer] = useTransition()
  const [mode, setMode] = useState<'choix' | 'message' | 'validation'>('choix')
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const m = MESSAGES[type]

  const envoyer = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    lancer(async () => {
      setErreur(null)
      const r = await action().catch(() => COUPURE)
      if (r.ok) router.refresh()
      else setErreur(r.error)
    })
  const annuler = <Button type="button" variant="outline" disabled={enCours} onClick={() => setMode('choix')} className="rounded-xl">Annuler</Button>

  return (
    <div className="mt-5 space-y-4">
      {mode === 'message' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            envoyer(() => m.action(jeton, message))
          }}
          className="space-y-3"
        >
          <Label htmlFor="message-studia">{m.label}</Label>
          <Textarea id="message-studia" required rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Envoi…' : 'Envoyer'}</Button>
            {annuler}
          </div>
        </form>
      )}
      {mode === 'validation' && (
        <div className="space-y-3 rounded-xl bg-[#fbf8f3] p-4">
          <p className="text-sm text-gray-800">Vous autorisez Studia Academy à mettre cette version en vente.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={enCours} onClick={() => envoyer(() => validerVersion(jeton))} className={PRINCIPAL}>{enCours ? 'Enregistrement…' : 'Oui, je valide'}</Button>
            {annuler}
          </div>
        </div>
      )}
      {mode === 'choix' && (
        <div className="flex flex-wrap gap-2">
          {type === 'corrections' && <Button onClick={() => setMode('validation')} className={PRINCIPAL}>Valider la mise en ligne</Button>}
          <Button variant="outline" onClick={() => setMode('message')} className="rounded-xl">{m.ouvrir}</Button>
        </div>
      )}
      {erreur && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
    </div>
  )
}

/** Envoi des supports, ouvert après la signature du protocole. */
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
