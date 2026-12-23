'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { deposerFormation } from '@/lib/formateur/depots-actions'
import {
  FORMULES_DEPOT,
  GARANTIE_DROITS,
  LIBELLES_FORMULE,
  LIBELLES_MODALITE,
  MODALITES_DEPOT,
  type FormuleDepot,
  type ModaliteDepot,
} from '@/lib/formateur/depots-regles'

const VIDE = {
  nom: '',
  telephone: '',
  email: '',
  ville: '',
  disponibilites: '',
  presentation: '',
  titre: '',
  domaine: '',
  description: '',
  public_vise: '',
  duree: '',
}
type Champs = typeof VIDE

const CARTE = 'flex cursor-pointer gap-3 rounded-xl border border-[#e5dccd] bg-white p-4 has-[:checked]:border-[#e97e42] has-[:checked]:bg-[#fff7ed] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#e97e42]'

function Champ({ id, label, aide, children }: { id: string; label: string; aide?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {aide && <p id={`${id}-aide`} className="text-xs text-gray-500">{aide}</p>}
    </div>
  )
}

/**
 * Description d'une formation par un formateur, sans compte ni fichier : les
 * supports ne se transmettent qu'après la signature du protocole d'accord.
 */
export function DepotForm({ src }: { src: string | null }) {
  const [form, setForm] = useState<Champs>(VIDE)
  const [formule, setFormule] = useState<FormuleDepot>('interactive')
  const [modalites, setModalites] = useState<ModaliteDepot[]>([])
  const [droits, setDroits] = useState(false)
  const [etat, setEtat] = useState<'saisie' | 'envoi'>('saisie')
  const [erreur, setErreur] = useState<string | null>(null)
  const [fini, setFini] = useState<{ jeton: string; whatsapp: boolean } | null>(null)

  const champ = (cle: keyof Champs) => ({
    id: `depot-${cle}`,
    value: form[cle],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [cle]: e.target.value })),
    className: 'bg-white',
  })

  async function envoyer(e: React.FormEvent) {
    e.preventDefault()
    setErreur(null)
    if (!droits) return setErreur('Confirmez que vous avez les droits sur cette formation.')
    setEtat('envoi')
    const r = await deposerFormation({ ...form, formule, modalites, droits: true, src }).catch(() => ({
      ok: false as const,
      error: 'Envoi impossible. Vérifiez votre connexion et réessayez.',
    }))
    if (!r.ok) {
      setErreur(r.error)
      setEtat('saisie')
      return
    }
    setFini({ jeton: r.jeton, whatsapp: r.whatsapp })
  }

  if (fini) {
    return (
      <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900">
        <CheckCircle className="h-8 w-8 text-emerald-700" aria-hidden />
        <p className="mt-3 font-heading text-lg font-extrabold">Nous avons bien reçu votre description</p>
        <p className="mt-1 text-sm">
          {fini.whatsapp
            ? 'Vous venez de recevoir votre lien de suivi sur WhatsApp. Nous vous y proposerons une date d’entretien.'
            : 'Nous vous écrirons sur WhatsApp pour fixer un entretien. Gardez aussi le lien de suivi ci-dessous.'}
        </p>
        <Link href={`/formateurs/suivi/${fini.jeton}`} className="mt-4 inline-flex rounded-xl bg-[#a84d16] px-5 py-3 font-semibold text-white hover:bg-[#8a3d12]">
          Ouvrir mon dossier
        </Link>
      </div>
    )
  }

  const occupe = etat !== 'saisie'
  return (
    <form onSubmit={envoyer} className="space-y-10">
      <fieldset disabled={occupe} className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Vous</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ id="depot-nom" label="Nom et prénom"><Input {...champ('nom')} required maxLength={120} autoComplete="name" /></Champ>
          <Champ id="depot-telephone" label="WhatsApp"><Input {...champ('telephone')} required inputMode="tel" autoComplete="tel" placeholder="077 00 00 00" /></Champ>
          <Champ id="depot-email" label="E-mail (facultatif)"><Input {...champ('email')} type="email" maxLength={254} autoComplete="email" /></Champ>
          <Champ id="depot-ville" label="Ville (facultatif)"><Input {...champ('ville')} maxLength={120} autoComplete="address-level2" /></Champ>
        </div>
        <Champ id="depot-presentation" label="Votre parcours (facultatif)" aide="Il sera affiché sur la fiche de votre formation.">
          <Textarea {...champ('presentation')} rows={3} maxLength={1500} aria-describedby="depot-presentation-aide" placeholder="Métier, expérience, formations déjà données…" />
        </Champ>
      </fieldset>

      <fieldset disabled={occupe} className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Votre formation</legend>
        <Champ id="depot-titre" label="Titre"><Input {...champ('titre')} required maxLength={160} placeholder="Ex. Excel pour les assistantes de direction" /></Champ>
        <Champ id="depot-description" label="Ce que les participants apprennent" aide="Quelques phrases suffisent. Gardez vos contenus et vos supports pour vous.">
          <Textarea {...champ('description')} required rows={4} minLength={30} maxLength={4000} aria-describedby="depot-description-aide" placeholder="Le sujet, les grandes parties, ce qu’ils sauront faire à la fin." />
        </Champ>
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ id="depot-domaine" label="Domaine (facultatif)"><Input {...champ('domaine')} maxLength={80} placeholder="Ex. Bureautique" /></Champ>
          <Champ id="depot-public_vise" label="Public visé (facultatif)"><Input {...champ('public_vise')} maxLength={300} placeholder="Ex. Débutants" /></Champ>
          <Champ id="depot-duree" label="Durée (facultatif)"><Input {...champ('duree')} maxLength={80} placeholder="Ex. 2 jours, ou 12 heures" /></Champ>
        </div>
      </fieldset>

      <fieldset disabled={occupe}>
        <legend className="font-heading text-lg font-bold text-gray-900">Comment la proposer</legend>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {FORMULES_DEPOT.map((f) => (
            <label key={f} className={CARTE}>
              <input type="radio" name="formule" required checked={formule === f} onChange={() => setFormule(f)} className="mt-1 accent-[#a84d16]" />
              <span>
                <span className="block font-semibold text-gray-900">{LIBELLES_FORMULE[f].titre}</span>
                <span className="mt-1 block text-sm text-gray-600">{LIBELLES_FORMULE[f].texte}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={occupe}>
        <legend className="font-heading text-lg font-bold text-gray-900">Où donner vos cours</legend>
        <p className="mt-1 text-sm text-gray-600">Vous pouvez choisir les deux.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {MODALITES_DEPOT.map((m) => (
            <label key={m} className={CARTE}>
              <input
                type="checkbox"
                checked={modalites.includes(m)}
                onChange={(e) => setModalites((l) => (e.target.checked ? [...l, m] : l.filter((x) => x !== m)))}
                className="mt-1 accent-[#a84d16]"
              />
              <span className="font-semibold text-gray-900">{LIBELLES_MODALITE[m]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={occupe}>
        <legend className="font-heading text-lg font-bold text-gray-900">Notre rencontre</legend>
        <div className="mt-4">
          <Champ id="depot-disponibilites" label="Vos disponibilités (facultatif)" aide="L’entretien a lieu dans nos locaux, au Haut de Gué-Gué, à Libreville.">
            <Input {...champ('disponibilites')} maxLength={300} aria-describedby="depot-disponibilites-aide" placeholder="Ex. en semaine après 16 h" />
          </Champ>
        </div>
      </fieldset>

      <div className="space-y-4">
        <label className="flex gap-3 text-sm text-gray-700">
          <input type="checkbox" required disabled={occupe} checked={droits} onChange={(e) => setDroits(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#a84d16]" />
          Je suis l’auteur de cette formation, ou j’ai le droit de la vendre. J’accepte que Studia Academy me contacte sur WhatsApp.
        </label>
        <p className="text-sm text-gray-700"><strong>{GARANTIE_DROITS}</strong> Envoyer cette description ne vous engage à rien.</p>
        {erreur && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
        <Button type="submit" disabled={occupe} className="h-12 w-full rounded-xl bg-[#a84d16] text-base text-white hover:bg-[#8a3d12]">
          {occupe ? 'Envoi…' : 'Demander un entretien'}
        </Button>
      </div>
    </form>
  )
}
