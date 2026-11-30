'use client'

import { useState } from 'react'
import { Gift, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { BENEFICIAIRES_MAX, MESSAGE_MAX, totalCadeau } from '@/lib/cadeaux/regles'
import { cn, formatNumber } from '@/lib/utils'

interface Props {
  cible: { type: 'formation' | 'evenement'; id: string }
  titre: string
  prixFcfa: number
  className?: string
}

interface LigneBeneficiaire {
  /** Clé React stable : l'index change quand on retire une ligne. */
  cle: number
  prenom: string
  nom: string
  email: string
  phone: string
}

const CHAMP = 'rounded-xl border-[#e2e8f0]'
const BOUTON = 'bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white rounded-xl'

const ligneVide = (cle: number): LigneBeneficiaire => ({ cle, prenom: '', nom: '', email: '', phone: '' })

/**
 * Bouton « Offrir cette formation » et son formulaire (panneau sous le bouton,
 * sans fenêtre modale : la fiche d'événement en a déjà une). Le total affiché
 * sert à l'affichage seulement : le serveur relit le prix en base.
 *
 * @example
 * <OffrirFormation cible={{ type: 'formation', id: f.id }} titre={f.titre} prixFcfa={f.prix_fcfa} className="mt-3" />
 */
export function OffrirFormation({ cible, titre, prixFcfa, className }: Props) {
  const [ouvert, setOuvert] = useState(false)
  const [acheteur, setAcheteur] = useState({ nom: '', phone: '', email: '' })
  const [lignes, setLignes] = useState<LigneBeneficiaire[]>([ligneVide(0)])
  const [prochaineCle, setProchaineCle] = useState(1)
  const [message, setMessage] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const base = `cadeau-${cible.id}`
  const nb = lignes.length
  const total = totalCadeau(prixFcfa, nb)
  const suivant = totalCadeau(prixFcfa, nb + 1)
  const maxAtteint = nb >= BENEFICIAIRES_MAX
  const ajoutPossible = !maxAtteint && suivant.ok
  const raisonAjout = maxAtteint
    ? `${BENEFICIAIRES_MAX} bénéficiaires au plus par cadeau.`
    : !suivant.ok
      ? suivant.error
      : null

  const complet =
    acheteur.nom.trim() !== '' &&
    acheteur.phone.trim() !== '' &&
    lignes.every((l) => l.prenom.trim() !== '' && l.nom.trim() !== '' && (l.email.trim() !== '' || l.phone.trim() !== ''))

  const modifierLigne = (cle: number, champ: keyof Omit<LigneBeneficiaire, 'cle'>, valeur: string) =>
    setLignes((courantes) => courantes.map((l) => (l.cle === cle ? { ...l, [champ]: valeur } : l)))

  const ajouter = () => {
    if (!ajoutPossible) return
    setLignes((courantes) => [...courantes, ligneVide(prochaineCle)])
    setProchaineCle((n) => n + 1)
  }

  const retirer = (cle: number) => setLignes((courantes) => courantes.filter((l) => l.cle !== cle))

  const envoyer = async () => {
    setErreur(null)
    if (!total.ok) {
      setErreur(total.error)
      return
    }
    // WHY: le schéma du serveur est strict : une chaîne vide pour un champ
    // facultatif serait refusée, on n'envoie que ce qui est renseigné.
    const corps = {
      cible,
      acheteur: {
        nom: acheteur.nom.trim(),
        phone: acheteur.phone.trim(),
        ...(acheteur.email.trim() ? { email: acheteur.email.trim() } : {}),
      },
      beneficiaires: lignes.map((l) => ({
        prenom: l.prenom.trim(),
        nom: l.nom.trim(),
        ...(l.email.trim() ? { email: l.email.trim() } : {}),
        ...(l.phone.trim() ? { phone: l.phone.trim() } : {}),
      })),
      ...(message.trim() ? { message: message.trim() } : {}),
    }

    setEnvoi(true)
    try {
      const reponse = await fetch('/api/cadeaux', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps),
      })
      const data = (await reponse.json().catch(() => null)) as { redirection?: string; error?: string } | null
      if (reponse.ok && typeof data?.redirection === 'string') {
        // Le bouton reste bloqué : la page va changer.
        window.location.assign(data.redirection)
        return
      }
      setErreur(data?.error || 'Commande impossible pour le moment. Réessayez.')
    } catch {
      setErreur('Connexion interrompue. Vérifiez votre réseau puis réessayez.')
    }
    setEnvoi(false)
  }

  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        aria-expanded={ouvert}
        aria-controls={`${base}-panneau`}
        onClick={() => setOuvert((v) => !v)}
        className="w-full rounded-xl border-[#e97e42] text-[#a84d16] hover:bg-[#fff7ed]"
      >
        <Gift className="mr-1.5 h-4 w-4" aria-hidden="true" />
        Offrir cette formation
      </Button>

      {ouvert && (
        <div id={`${base}-panneau`} className="mt-3 w-full space-y-4 rounded-2xl border border-[#f0ebe3] bg-[#fbf8f3] p-4 text-left">
          <p className="text-sm text-gray-700">
            Offrez <strong>{titre}</strong> à une ou plusieurs personnes. Vous payez en une fois par Mobile Money.
          </p>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold text-gray-900">Vos coordonnées</legend>
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-acheteur-nom`} className="text-sm text-gray-700">Votre nom *</Label>
              <Input
                id={`${base}-acheteur-nom`}
                autoComplete="name"
                value={acheteur.nom}
                onChange={(e) => setAcheteur({ ...acheteur, nom: e.target.value })}
                className={CHAMP}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-acheteur-phone`} className="text-sm text-gray-700">Votre WhatsApp *</Label>
              <Input
                id={`${base}-acheteur-phone`}
                type="tel"
                autoComplete="tel"
                placeholder="+241 07 XX XX XX"
                value={acheteur.phone}
                onChange={(e) => setAcheteur({ ...acheteur, phone: e.target.value })}
                className={CHAMP}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-acheteur-email`} className="text-sm text-gray-700">Votre e-mail</Label>
              <Input
                id={`${base}-acheteur-email`}
                type="email"
                autoComplete="email"
                aria-describedby={`${base}-acheteur-email-aide`}
                value={acheteur.email}
                onChange={(e) => setAcheteur({ ...acheteur, email: e.target.value })}
                className={CHAMP}
              />
              <p id={`${base}-acheteur-email-aide`} className="text-xs text-gray-500">
                Facultatif. Avec votre e-mail, vous recevez chaque semaine un bilan de la progression de vos bénéficiaires.
              </p>
            </div>
          </fieldset>

          <div className="space-y-3">
            {lignes.map((l, index) => (
              <fieldset key={l.cle} className="space-y-3 rounded-xl border border-[#f0ebe3] bg-white p-3">
                <legend className="px-1 text-sm font-semibold text-gray-900">Bénéficiaire {index + 1}</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${base}-b${index}-prenom`} className="text-sm text-gray-700">Prénom *</Label>
                    <Input
                      id={`${base}-b${index}-prenom`}
                      autoComplete="off"
                      value={l.prenom}
                      onChange={(e) => modifierLigne(l.cle, 'prenom', e.target.value)}
                      className={CHAMP}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${base}-b${index}-nom`} className="text-sm text-gray-700">Nom *</Label>
                    <Input
                      id={`${base}-b${index}-nom`}
                      autoComplete="off"
                      value={l.nom}
                      onChange={(e) => modifierLigne(l.cle, 'nom', e.target.value)}
                      className={CHAMP}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${base}-b${index}-email`} className="text-sm text-gray-700">E-mail</Label>
                  <Input
                    id={`${base}-b${index}-email`}
                    type="email"
                    autoComplete="off"
                    value={l.email}
                    onChange={(e) => modifierLigne(l.cle, 'email', e.target.value)}
                    className={CHAMP}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${base}-b${index}-phone`} className="text-sm text-gray-700">WhatsApp</Label>
                  <Input
                    id={`${base}-b${index}-phone`}
                    type="tel"
                    autoComplete="off"
                    aria-describedby={`${base}-b${index}-aide`}
                    placeholder="+241 07 XX XX XX"
                    value={l.phone}
                    onChange={(e) => modifierLigne(l.cle, 'phone', e.target.value)}
                    className={CHAMP}
                  />
                  <p id={`${base}-b${index}-aide`} className="text-xs text-gray-500">
                    Au moins un des deux : e-mail ou WhatsApp (les deux de préférence).
                  </p>
                </div>
                {nb >= 2 && (
                  <button
                    type="button"
                    onClick={() => retirer(l.cle)}
                    disabled={envoi}
                    className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-red-600 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Retirer ce bénéficiaire
                  </button>
                )}
              </fieldset>
            ))}

            <div>
              <Button
                type="button"
                variant="outline"
                onClick={ajouter}
                disabled={!ajoutPossible || envoi}
                aria-describedby={raisonAjout ? `${base}-ajout-aide` : undefined}
                className="rounded-xl"
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Ajouter un bénéficiaire
              </Button>
              {raisonAjout && (
                <p id={`${base}-ajout-aide`} className="mt-1.5 text-xs text-gray-600">
                  {raisonAjout}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${base}-message`} className="text-sm text-gray-700">Un mot personnel (facultatif)</Label>
            <Textarea
              id={`${base}-message`}
              maxLength={MESSAGE_MAX}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="rounded-xl border-[#e2e8f0] bg-white"
            />
            <p className="text-right text-xs text-gray-500">{message.length} / {MESSAGE_MAX}</p>
          </div>

          <p className="text-sm font-semibold text-gray-900">
            {total.ok
              ? `Total : ${nb} × ${formatNumber(prixFcfa)} = ${formatNumber(total.montant)} FCFA`
              : 'Total indisponible'}
          </p>
          <p className="text-xs text-gray-600">
            Chaque bénéficiaire reçoit son lien par e-mail et WhatsApp dès que votre paiement est confirmé.
          </p>

          {erreur && (
            <p role="alert" className="text-sm text-red-600">
              {erreur}
            </p>
          )}
          {!total.ok && !erreur && (
            <p role="alert" className="text-sm text-red-600">
              {total.error}
            </p>
          )}

          <Button
            type="button"
            onClick={envoyer}
            disabled={envoi || !complet || !total.ok}
            className={cn(BOUTON, 'w-full disabled:opacity-50')}
          >
            {envoi ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-label="Envoi en cours" />
            ) : total.ok ? (
              `Payer ${formatNumber(total.montant)} FCFA et offrir`
            ) : (
              'Payer et offrir'
            )}
          </Button>
        </div>
      )}
    </div>
  )
}
