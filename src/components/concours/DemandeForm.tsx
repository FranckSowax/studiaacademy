'use client'

import { useState } from 'react'
import { CheckCircle, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { demanderPreparation } from '@/lib/concours/actions'
import { type Besoin, type Categorie, libelleBesoin, type Parcours, prixDemande } from '@/lib/concours/regles'
import { formatNumber } from '@/lib/utils'

const BESOINS_FORM: Besoin[] = ['les_deux', 'preparation', 'inscription']

/** Formulaire de la fiche concours : préparation en ligne et/ou aide à l'inscription. */
export function DemandeForm({
  concoursId,
  intitule,
  sansDate,
  prixStandard,
  parcours,
  categorie,
}: {
  concoursId: string
  intitule: string
  sansDate: boolean
  prixStandard: number | null
  parcours: Parcours
  categorie: Categorie
}) {
  const [form, setForm] = useState({ nom: '', telephone: '', email: '', pays: 'Gabon', niveau: '', message: '' })
  const [besoin, setBesoin] = useState<Besoin>('les_deux')
  const [etat, setEtat] = useState<'saisie' | 'envoi' | 'ok'>('saisie')
  const [erreur, setErreur] = useState<string | null>(null)

  const maj = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  async function envoyer(e: React.FormEvent) {
    e.preventDefault()
    setErreur(null)
    setEtat('envoi')
    const r = await demanderPreparation({ concours_id: concoursId, besoin, ...form }).catch(() => ({
      success: false,
      error: undefined as string | undefined,
    }))
    if (r.success) setEtat('ok')
    else {
      setEtat('saisie')
      setErreur(r.error ?? 'Envoi impossible. Réessayez ou écrivez-nous sur WhatsApp.')
    }
  }

  if (etat === 'ok') {
    return (
      <div className="rounded-2xl bg-emerald-50 p-6 text-emerald-900">
        <CheckCircle className="h-8 w-8 text-emerald-600" aria-hidden />
        <p className="mt-3 font-heading text-lg font-extrabold">Demande reçue</p>
        <p className="mt-1 text-sm">
          Nous vous écrivons sur WhatsApp pour{' '}
          {categorie === 'recrutement'
            ? 'programmer vos entretiens simulés'
            : sansDate
              ? 'caler votre préparation'
              : 'démarrer votre préparation'}{' '}
          « {intitule} » et vous envoyer la liste des pièces à réunir.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={envoyer} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-gray-900">Je souhaite</legend>
        <div className="grid gap-2">
          {BESOINS_FORM.map((b) => (
            <label
              key={b}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors ${
                besoin === b ? 'border-[#e97e42] bg-orange-50/60' : 'border-[#e5dccf] hover:border-[#e97e42]/60'
              }`}
            >
              <input
                type="radio"
                name="besoin"
                value={b}
                checked={besoin === b}
                onChange={() => setBesoin(b)}
                className="accent-[#e97e42]"
              />
              <span className="flex-1">{libelleBesoin(b, categorie)}</span>
              {prixDemande(prixStandard, parcours, b, categorie) !== null && (
                <span className="text-xs font-semibold text-gray-700">
                  {formatNumber(prixDemande(prixStandard, parcours, b, categorie)!)} FCFA
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="c-nom">Nom et prénom</Label>
          <Input id="c-nom" required value={form.nom} onChange={maj('nom')} autoComplete="name" />
        </div>
        <div>
          <Label htmlFor="c-tel">WhatsApp</Label>
          <Input
            id="c-tel"
            required
            value={form.telephone}
            onChange={maj('telephone')}
            inputMode="tel"
            placeholder="+241 …"
            autoComplete="tel"
          />
        </div>
        <div>
          <Label htmlFor="c-email">Email (facultatif)</Label>
          <Input id="c-email" type="email" value={form.email} onChange={maj('email')} autoComplete="email" />
        </div>
        <div>
          <Label htmlFor="c-pays">Pays de nationalité</Label>
          <Input id="c-pays" value={form.pays} onChange={maj('pays')} />
        </div>
      </div>
      <div>
        <Label htmlFor="c-niveau">Diplôme le plus élevé et expérience</Label>
        <Input id="c-niveau" value={form.niveau} onChange={maj('niveau')} placeholder="Ex. Master finance, 3 ans en banque" />
      </div>
      <div>
        <Label htmlFor="c-msg">Une question ? (facultatif)</Label>
        <Textarea id="c-msg" rows={3} value={form.message} onChange={maj('message')} />
      </div>
      {erreur && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {erreur}
        </p>
      )}
      <Button type="submit" disabled={etat === 'envoi'} className="w-full bg-[#e97e42] text-white hover:bg-[#d56a2e]">
        <Send className="mr-2 h-4 w-4" aria-hidden />
        {etat === 'envoi' ? 'Envoi…' : 'Envoyer ma demande'}
      </Button>
      <p className="text-xs text-gray-500">
        Vous gardez votre propre compte et soumettez vous-même votre candidature : nous vous guidons étape par étape.
      </p>
    </form>
  )
}
