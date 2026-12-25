'use client'

import { useState } from 'react'
import { Loader2, Mail, MailCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { annulerMessage, envoyerTestEmailRh, modifierEmailRh, validerEtEnvoyer } from '@/lib/prospection/admin-actions'
import { apercuEmailRh, LIEN_A_VENIR, lireVariablesRh } from '@/lib/prospection/email-rh'
import { Retour, useGeste } from './prospection-commun'

interface Props {
  actionId: string
  objetInitial: string
  variables: unknown
  /** Vrai si l'e-mail a déjà été validé et attend seulement son tour (plafond du jour). */
  valide: boolean
}

/**
 * E-mail RH en attente : objet et accroche modifiables, aperçu en direct, test vers soi-même, puis
 * validation et envoi. L'aperçu s'affiche dans un cadre isolé, sans script ni lien actif.
 */
export function EmailRhEditeur({ actionId, objetInitial, variables, valide }: Props) {
  const lues = lireVariablesRh(variables)
  const [objet, setObjet] = useState(objetInitial)
  const [accroche, setAccroche] = useState(lues?.accroche ?? '')
  const { enCours, info, lancer } = useGeste()
  const annuler = (
    <Button size="sm" variant="ghost" disabled={enCours} onClick={() => lancer(() => annulerMessage(actionId), 'Annulé.')}>
      <X className="mr-1 h-4 w-4" />Annuler
    </Button>
  )
  if (!lues) {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm text-red-700">Les données de cet e-mail sont incomplètes. Annulez-le : Jade pourra le préparer à nouveau.</p>
        {annuler}
        <Retour info={info} />
      </div>
    )
  }
  const modifie = objet !== objetInitial || accroche !== lues.accroche
  const complet = Boolean(objet.trim() && accroche.trim())
  let apercu: string | null = null
  try {
    apercu = complet ? apercuEmailRh({ ...lues, accroche }, objet).html : null
  } catch {
    // Repère « {{ » saisi à la main : l'aperçu l'indique et l'envoi est refusé.
  }
  const envoyer = async () => {
    if (modifie) {
      const r = await modifierEmailRh(actionId, objet, accroche)
      if (!r.ok) return r
    }
    return validerEtEnvoyer(actionId)
  }
  const bloque = enCours || !apercu
  return (
    <div className="space-y-2">
      <Input value={objet} onChange={(e) => setObjet(e.target.value)} aria-label="Objet" placeholder="Objet" maxLength={160} />
      <Textarea value={accroche} onChange={(e) => setAccroche(e.target.value)} aria-label="Accroche" placeholder="Accroche" rows={3} maxLength={600} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-[#a84d16]">Voir l’e-mail</summary>
        {apercu ? (
          <>
            <iframe title="Aperçu de l’e-mail" sandbox="" srcDoc={apercu} className="mt-2 h-[640px] w-full rounded-xl border bg-[#fbf8f3]" />
            <p className="mt-1 text-xs text-gray-500">Diagnostic, essai et désinscription : {LIEN_A_VENIR}.</p>
          </>
        ) : (
          <p role="alert" className="mt-2 text-sm text-red-700">L’aperçu ne peut pas s’afficher : vérifiez l’objet et l’accroche.</p>
        )}
      </details>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={bloque} onClick={() => lancer(envoyer, 'Validé et envoyé.')}>
          {enCours ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Mail className="mr-1 h-4 w-4" />}{valide && !modifie ? 'Envoyer maintenant' : 'Valider et envoyer'}
        </Button>
        <Button size="sm" variant="outline" disabled={bloque} onClick={() => lancer(() => envoyerTestEmailRh(actionId, objet, accroche), 'Test envoyé à votre adresse.')}>
          <MailCheck className="mr-1 h-4 w-4" />M’envoyer un test
        </Button>
        {modifie && (
          <Button size="sm" variant="outline" disabled={bloque} onClick={() => lancer(() => modifierEmailRh(actionId, objet, accroche), 'Enregistré.')}>Enregistrer</Button>
        )}
        {annuler}
      </div>
      <Retour info={info} />
    </div>
  )
}
