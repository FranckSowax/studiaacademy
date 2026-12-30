'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle, CreditCard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ChoixDeroulant, type OptionDeroulante } from '@/components/concours/ChoixDeroulant'
import { demanderPreparation } from '@/lib/concours/actions'
import {
  type Besoin,
  type Categorie,
  type DureesFormules,
  type Formule,
  formuleDeGrille,
  formulesAffichees,
  libelleBesoin,
  PARCOURS,
  type Parcours,
  prixDemande,
  selectionParEntretien,
} from '@/lib/concours/regles'
import { formatNumber } from '@/lib/utils'

const BESOINS_FORM: Besoin[] = ['les_deux', 'preparation', 'inscription']
const ETAPES = ['Votre choix', 'Vos informations', 'Paiement'] as const

const fcfa = (n: number | null) => (n === null ? null : `${formatNumber(n)} FCFA`)

/**
 * Formulaire de la fiche concours, en 3 étapes : formule, informations personnelles, lien de paiement.
 * Le montant affiché est indicatif : le serveur le recalcule à partir de la fiche.
 */
export function DemandeForm({
  concoursId,
  intitule,
  sansDate,
  prixStandard,
  parcours,
  durees = null,
  categorie,
  inscriptionSeule = false,
}: {
  concoursId: string
  intitule: string
  sansDate: boolean
  prixStandard: number | null
  parcours: Parcours
  /** Durées réelles de la préparation, en semaines ; null : délais de la grille. */
  durees?: DureesFormules | null
  categorie: Categorie
  /** La fiche ne propose que l'aide à l'inscription : pas de choix à faire, le formulaire s'ouvre aux informations. */
  inscriptionSeule?: boolean
}) {
  const conseillee = formuleDeGrille(parcours) as Formule
  const [etape, setEtape] = useState<0 | 1 | 2>(inscriptionSeule ? 1 : 0)
  const [besoin, setBesoin] = useState<Besoin>(inscriptionSeule ? 'inscription' : 'les_deux')
  const [formule, setFormule] = useState<Formule>(conseillee)
  const [form, setForm] = useState({ nom: '', telephone: '', email: '', pays: 'Gabon', niveau: '', message: '' })
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [resultat, setResultat] = useState<{ montant: number | null; lien: string | null } | null>(null)

  const avecFormule = !selectionParEntretien(categorie) && besoin !== 'inscription' && prixStandard !== null
  const montant = prixDemande(prixStandard, avecFormule ? formule : parcours, besoin, categorie)

  const maj = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  const optionsBesoin: OptionDeroulante<Besoin>[] = BESOINS_FORM.map((b) => ({
    valeur: b,
    titre: libelleBesoin(b, categorie),
    detail:
      b === 'les_deux'
        ? 'Préparation + aide à l’inscription offerte'
        : b === 'inscription'
          ? 'Liste des pièces et guide du portail, sans préparation'
          : undefined,
    prix: b === 'inscription' || selectionParEntretien(categorie) ? fcfa(prixDemande(prixStandard, parcours, b, categorie)) : null,
  }))

  const optionsFormule: OptionDeroulante<Formule>[] = formulesAffichees(durees).map(({ parcours: p, delai }) => ({
    valeur: p as Formule,
    titre: PARCOURS[p].titre.replace('Parcours ', '').replace(/^./, (x) => x.toUpperCase()),
    detail: `${delai} avant l’épreuve`,
    prix: fcfa(prixDemande(prixStandard, p, 'preparation', categorie)),
    badge: p === conseillee ? 'Conseillé' : null,
  }))

  async function envoyer(e: React.FormEvent) {
    e.preventDefault()
    setErreur(null)
    setEnvoi(true)
    const r = await demanderPreparation({
      concours_id: concoursId,
      besoin,
      formule: avecFormule ? formule : undefined,
      ...form,
    }).catch(() => ({ success: false, error: undefined as string | undefined, montant: null, lienPaiement: null }))
    setEnvoi(false)
    if (r.success) {
      setResultat({ montant: r.montant ?? null, lien: r.lienPaiement ?? null })
      setEtape(2)
    } else setErreur(r.error ?? 'Envoi impossible. Réessayez ou écrivez-nous sur WhatsApp.')
  }

  return (
    <div>
      <ol className="mb-5 flex items-center gap-2 text-xs font-semibold" aria-label="Étapes">
        {ETAPES.map((nom, i) => i === 0 && inscriptionSeule ? null : (
          <li key={nom} className="flex flex-1 items-center gap-2" aria-current={i === etape ? 'step' : undefined}>
            <span
              className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${
                i < etape ? 'bg-emerald-600 text-white' : i === etape ? 'bg-[#e97e42] text-white' : 'bg-gray-100 text-gray-500'
              }`}
            >
              {i < etape ? '✓' : inscriptionSeule ? i : i + 1}
            </span>
            <span className={i === etape ? 'text-gray-900' : 'text-gray-500'}>{nom}</span>
          </li>
        ))}
      </ol>

      {etape === 0 && (
        <div className="space-y-4">
          <ChoixDeroulant label="Je souhaite" options={optionsBesoin} valeur={besoin} onChange={setBesoin} />
          {avecFormule && <ChoixDeroulant label="Ma formule" options={optionsFormule} valeur={formule} onChange={setFormule} />}
          {montant !== null && (
            <p className="flex items-center justify-between rounded-2xl bg-[#faf7f2] px-4 py-3 text-sm">
              <span className="text-gray-600">Total TTC</span>
              <strong className="text-lg text-gray-900">{fcfa(montant)}</strong>
            </p>
          )}
          <Button type="button" onClick={() => setEtape(1)} className="w-full bg-[#e97e42] text-white hover:bg-[#d56a2e]">
            Suivant
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
          </Button>
        </div>
      )}

      {etape === 1 && (
        <form onSubmit={envoyer} className="space-y-4">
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
          <div className="flex gap-2">
            {!inscriptionSeule && (
              <Button type="button" variant="outline" onClick={() => setEtape(0)} className="rounded-xl">
                <ArrowLeft className="mr-1 h-4 w-4" aria-hidden />
                Retour
              </Button>
            )}
            <Button type="submit" disabled={envoi} className="flex-1 bg-[#e97e42] text-white hover:bg-[#d56a2e]">
              {envoi ? 'Envoi…' : 'Suivant : paiement'}
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
            </Button>
          </div>
          <p className="text-xs text-gray-500">
            Vous gardez votre propre compte et soumettez vous-même votre candidature : nous vous guidons étape par étape.
          </p>
        </form>
      )}

      {etape === 2 && resultat && (
        <div className="rounded-2xl bg-emerald-50 p-6 text-emerald-900">
          <CheckCircle className="h-8 w-8 text-emerald-600" aria-hidden />
          <p className="mt-3 font-heading text-lg font-extrabold">Demande enregistrée</p>
          {resultat.lien ? (
            <>
              <p className="mt-1 text-sm">
                Réglez {resultat.montant !== null ? <strong>{fcfa(resultat.montant)}</strong> : besoin === 'inscription' ? 'l’aide à l’inscription' : 'votre préparation'} par Mobile Money pour
                confirmer « {intitule} ».
              </p>
              <a
                href={resultat.lien}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e97e42] px-4 py-3 font-semibold text-white hover:bg-[#d56a2e]"
              >
                <CreditCard className="h-4 w-4" aria-hidden />
                Payer maintenant
              </a>
            </>
          ) : (
            <p className="mt-1 text-sm">
              Nous vous envoyons le lien de paiement sur WhatsApp pour{' '}
              {besoin === 'inscription'
                ? 'commencer votre dossier'
                : selectionParEntretien(categorie)
                  ? 'programmer vos entretiens simulés'
                  : sansDate
                    ? 'caler votre préparation'
                    : 'démarrer votre préparation'}{' '}
              « {intitule} », avec la liste des pièces à réunir.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
