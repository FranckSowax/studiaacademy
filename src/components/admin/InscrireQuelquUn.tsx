'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { chercherComptes, grantEnrollment, type CompteTrouve } from '@/lib/formations/admin-actions'
import type { ModeHorsLigne, MotifInscription } from '@/lib/formations/acces-regles'

export interface FormationChoix {
  id: string
  titre: string
  prix: number
}

/**
 * Formulaire d'inscription manuelle : un admin ouvre l'accès d'un compte
 * existant à une formation (offert ou payé hors ligne).
 *
 * @example
 * <InscrireQuelquUn formations={formations} compte={{ id, nom, email }} />
 */
export function InscrireQuelquUn({
  formations,
  compte: compteImpose,
}: {
  formations: FormationChoix[]
  /** Compte déjà choisi (fiche utilisateur) : la recherche est masquée. */
  compte?: CompteTrouve
}) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [resultats, setResultats] = useState<CompteTrouve[]>([])
  const [compte, setCompte] = useState<CompteTrouve | null>(compteImpose ?? null)
  const [formationId, setFormationId] = useState('')
  const [motif, setMotif] = useState<MotifInscription>('offert')
  const [montant, setMontant] = useState('')
  const [mode, setMode] = useState<ModeHorsLigne>('cash')
  const [note, setNote] = useState('')
  const [notifier, setNotifier] = useState(true)
  const [occupe, setOccupe] = useState(false)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  // Recherche de compte, déclenchée 300 ms après la dernière frappe.
  useEffect(() => {
    if (compteImpose || compte || recherche.trim().length < 2) return
    let annule = false
    const timer = setTimeout(async () => {
      const trouves = await chercherComptes(recherche)
      if (!annule) setResultats(trouves)
    }, 300)
    return () => {
      annule = true
      clearTimeout(timer)
    }
  }, [recherche, compte, compteImpose])

  const choisirFormation = (id: string) => {
    setFormationId(id)
    const formation = formations.find((f) => f.id === id)
    // Le montant suit la formation choisie ; l'admin peut ensuite le corriger.
    setMontant(formation?.prix ? String(formation.prix) : '')
  }

  const fermer = () => {
    setOuvert(false)
    setRecherche('')
    setResultats([])
    setCompte(compteImpose ?? null)
    setFormationId('')
    setMotif('offert')
    setMontant('')
    setNote('')
  }

  const envoyer = async () => {
    if (!compte || !formationId) return
    setOccupe(true)
    setRetour(null)
    const res = await grantEnrollment({
      userId: compte.id,
      formationId,
      motif,
      montant: motif === 'hors_ligne' ? Number(montant) : undefined,
      mode: motif === 'hors_ligne' ? mode : undefined,
      note,
      notifier,
    })
    setOccupe(false)
    if (!res.success) {
      setRetour({ ok: false, texte: res.error || 'Inscription impossible. Réessayez.' })
      return
    }
    const nom = compte.nom
    fermer()
    setRetour({
      ok: true,
      texte: !notifier
        ? `Accès ouvert pour ${nom}.`
        : res.notified
          ? `Accès ouvert pour ${nom}. Un message WhatsApp est parti.`
          : `Accès ouvert pour ${nom}. Aucun message WhatsApp n’est parti : prévenez la personne vous-même.`,
    })
    router.refresh()
  }

  const champ = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm'

  return (
    <div className="space-y-3">
      {!ouvert && (
        <Button size="sm" onClick={() => setOuvert(true)}>
          <UserPlus className="mr-1 h-4 w-4" />
          Inscrire quelqu’un
        </Button>
      )}

      {retour && (
        <p
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {retour.texte}
        </p>
      )}

      {ouvert && (
        <div className="space-y-3 rounded-2xl border bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900">Inscrire quelqu’un à une formation</h2>
            <button type="button" aria-label="Fermer" onClick={fermer} className="text-gray-400 hover:text-gray-600">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inscrire-compte" className="text-sm text-gray-700">Personne *</label>
            {compte ? (
              <p className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm">
                <span>
                  <strong>{compte.nom}</strong> <span className="text-gray-500">{compte.email}</span>
                </span>
                {!compteImpose && (
                  <button type="button" onClick={() => setCompte(null)} className="text-xs font-medium text-[#e97e42] underline">
                    Changer
                  </button>
                )}
              </p>
            ) : (
              <>
                <Input
                  id="inscrire-compte"
                  placeholder="Nom, e-mail ou téléphone d’un compte existant"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                />
                {recherche.trim().length >= 2 && (
                  <ul className="divide-y rounded-lg border">
                    {resultats.length === 0 ? (
                      <li className="px-3 py-2 text-sm text-gray-500">Aucun compte trouvé.</li>
                    ) : (
                      resultats.map((r) => (
                        <li key={r.id}>
                          <button
                            type="button"
                            onClick={() => setCompte(r)}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
                          >
                            <strong>{r.nom}</strong> <span className="text-gray-500">{r.email}</span>
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="inscrire-formation" className="text-sm text-gray-700">Formation *</label>
            <select id="inscrire-formation" value={formationId} onChange={(e) => choisirFormation(e.target.value)} className={champ}>
              <option value="">Choisir une formation</option>
              {formations.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.titre}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm text-gray-700">Motif *</legend>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" name="inscrire-motif" checked={motif === 'offert'} onChange={() => setMotif('offert')} />
                Offert
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name="inscrire-motif" checked={motif === 'hors_ligne'} onChange={() => setMotif('hors_ligne')} />
                Payé hors ligne
              </label>
            </div>
          </fieldset>

          {motif === 'hors_ligne' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="inscrire-montant" className="text-sm text-gray-700">Montant encaissé (FCFA) *</label>
                <Input id="inscrire-montant" type="number" inputMode="numeric" min={1} step={1} value={montant} onChange={(e) => setMontant(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="inscrire-mode" className="text-sm text-gray-700">Reçu par *</label>
                <select id="inscrire-mode" value={mode} onChange={(e) => setMode(e.target.value as ModeHorsLigne)} className={champ}>
                  <option value="cash">Espèces</option>
                  <option value="airtel_money">Transfert Airtel Money</option>
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="inscrire-note" className="text-sm text-gray-700">Note (facultative)</label>
            <Textarea id="inscrire-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={notifier} onChange={(e) => setNotifier(e.target.checked)} />
            Prévenir la personne sur WhatsApp
          </label>

          <Button onClick={envoyer} disabled={occupe || !compte || !formationId || (motif === 'hors_ligne' && !montant)}>
            {occupe ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Ouvrir l’accès'}
          </Button>
        </div>
      )}
    </div>
  )
}
