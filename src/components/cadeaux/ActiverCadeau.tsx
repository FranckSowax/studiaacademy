'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { avecRetour } from '@/lib/auth/retour'
import { activerMaPlace, activerMonCadeau } from '@/lib/cadeaux/activation-actions'

interface Props {
  jeton: string
  type: 'formation' | 'evenement'
  connecte: boolean
  prenom: string
  nom: string
  phone: string | null
  /** Où aller une fois le cadeau activé. */
  suite: string
  /** Événement : « date, lieu », rappelé après la confirmation. */
  rappel?: string | null
}

const BOUTON = 'w-full bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white rounded-xl'
const LIEN =
  'inline-flex w-full items-center justify-center rounded-xl bg-[#e97e42] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d56f37]'
const CHAMP = 'rounded-xl border-[#e2e8f0]'

/**
 * Activation du cadeau par son bénéficiaire. Formation en ligne : il faut un
 * compte connecté. Événement : aucun compte, il confirme prénom, nom et
 * numéro WhatsApp.
 *
 * WHY: les liens de connexion et d'inscription portent « ?redirect=/cadeau/<jeton> » :
 * la personne revient sur cette page dès qu'elle est connectée.
 *
 * @example
 * <ActiverCadeau jeton={jeton} type="formation" connecte prenom="Awa" nom="Ndong" phone={null} suite="/formations/excel/suivre" />
 */
export function ActiverCadeau({ jeton, type, connecte, prenom, nom, phone, suite, rappel = null }: Props) {
  const [saisie, setSaisie] = useState({ prenom, nom, phone: phone ?? '' })
  const [pending, startTransition] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)

  if (active !== null) {
    return (
      <div role="status" className="space-y-3 text-center">
        <CheckCircle className="mx-auto h-8 w-8 text-green-600" aria-hidden="true" />
        <p className="text-base font-semibold text-green-800">
          {type === 'formation' ? 'Cadeau activé !' : 'Votre place est confirmée.'}
        </p>
        {type === 'evenement' && rappel && <p className="text-sm text-gray-600">{rappel}</p>}
        <Link href={active} className={LIEN}>
          {type === 'formation' ? 'Commencer la formation' : 'Voir les événements'}
        </Link>
      </div>
    )
  }

  const lancer = (action: () => ReturnType<typeof activerMonCadeau>) => {
    setErreur(null)
    startTransition(async () => {
      try {
        const resultat = await action()
        if (resultat.ok) setActive(resultat.suite || suite)
        else setErreur(resultat.error)
      } catch {
        setErreur('Activation impossible pour le moment. Réessayez.')
      }
    })
  }

  if (type === 'formation') {
    if (!connecte) {
      return (
        <div className="space-y-3">
          <Link href={avecRetour('/login', `/cadeau/${jeton}`)} className={LIEN}>
            Me connecter
          </Link>
          <Link
            href={avecRetour('/signup', `/cadeau/${jeton}`)}
            className="block text-center text-sm font-medium text-[#a84d16] underline hover:text-[#e97e42]"
          >
            Créer mon compte
          </Link>
          <p className="text-center text-sm text-gray-600">
            Vous reviendrez ici dès que vous serez connecté, pour activer votre cadeau.
          </p>
        </div>
      )
    }
    return (
      <div className="space-y-3">
        <Button type="button" disabled={pending} onClick={() => lancer(() => activerMonCadeau(jeton))} className={BOUTON}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Activation en cours" /> : 'Activer mon cadeau'}
        </Button>
        {erreur && (
          <p role="alert" className="text-sm text-red-600">
            {erreur}
          </p>
        )}
      </div>
    )
  }

  return (
    <form
      className="space-y-3 text-left"
      onSubmit={(e) => {
        e.preventDefault()
        if (pending) return
        lancer(() => activerMaPlace(jeton, saisie))
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="cadeau-prenom" className="text-sm text-gray-700">Prénom *</Label>
          <Input
            id="cadeau-prenom"
            autoComplete="given-name"
            value={saisie.prenom}
            onChange={(e) => setSaisie({ ...saisie, prenom: e.target.value })}
            className={CHAMP}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cadeau-nom" className="text-sm text-gray-700">Nom *</Label>
          <Input
            id="cadeau-nom"
            autoComplete="family-name"
            value={saisie.nom}
            onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })}
            className={CHAMP}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cadeau-phone" className="text-sm text-gray-700">WhatsApp *</Label>
        <Input
          id="cadeau-phone"
          type="tel"
          autoComplete="tel"
          placeholder="+241 07 XX XX XX"
          value={saisie.phone}
          onChange={(e) => setSaisie({ ...saisie, phone: e.target.value })}
          className={CHAMP}
        />
      </div>
      {erreur && (
        <p role="alert" className="text-sm text-red-600">
          {erreur}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || !saisie.prenom.trim() || !saisie.nom.trim() || !saisie.phone.trim()}
        className={BOUTON}
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Confirmation en cours" /> : 'Confirmer ma place'}
      </Button>
    </form>
  )
}
