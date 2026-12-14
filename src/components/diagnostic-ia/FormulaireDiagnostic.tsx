'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { demanderDiagnostic } from '@/lib/diagnostic-ia/demande-actions'
import { creerDiagnosticProspection } from '@/lib/diagnostic-ia/prospection-actions'
import { FAMILLES, LICENCES_IA, SUITES } from '@/lib/diagnostic-ia/referentiels'

interface Props {
  secteurs: { slug: string; label: string }[]
  contact: { nom: string; email: string; telephone: string }
  /** Admin : l'équipe crée le diagnostic d'une entreprise prospectée, puis ouvre sa page de relecture. */
  prospection?: boolean
}

const CHAMP = 'rounded-xl border-[#e2e8f0]'
const SELECT = 'h-10 w-full rounded-xl border border-[#e2e8f0] bg-white px-3 text-sm focus:border-[#e97e42] focus:outline-none'
const MAX_DEPARTEMENTS = 12

/**
 * Formulaire court de demande de diagnostic IA (fiche entreprise).
 *
 * @example
 * <FormulaireDiagnostic secteurs={secteurs} contact={{ nom: 'Awa Ndong', email: 'awa@exemple.ga', telephone: '' }} />
 */
export function FormulaireDiagnostic({ secteurs, contact, prospection = false }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const [f, setF] = useState({
    nom: '', secteur: '', activite: '', ville: '', suite: 'inconnu', licence_ia: 'inconnu', logiciels: '',
    contact,
  })
  const [departements, setDepartements] = useState([{ label: '', famille: 'administration', effectif: '' }])

  const majDepartement = (i: number, champ: 'label' | 'famille' | 'effectif', valeur: string) =>
    setDepartements((liste) => liste.map((d, k) => (k === i ? { ...d, [champ]: valeur } : d)))

  const complet =
    f.nom.trim() && f.secteur && f.activite.trim() && f.contact.nom.trim() && f.contact.email.trim() && f.contact.telephone.trim() &&
    departements.every((d) => d.label.trim() && Number(d.effectif) >= 1)

  const envoyer = (e: React.FormEvent) => {
    e.preventDefault()
    if (pending || !complet) return
    setErreur(null)
    startTransition(async () => {
      try {
        const saisie = {
          ...f,
          departements: departements.map((d) => ({ label: d.label, famille: d.famille, effectif: Number(d.effectif) })),
        }
        if (prospection) {
          const r = await creerDiagnosticProspection(saisie)
          if (r.ok) router.push(`/admin/entreprise/diagnostics/${r.id}`)
          else setErreur(r.error)
          return
        }
        const r = await demanderDiagnostic(saisie)
        if (r.ok) router.refresh()
        else setErreur(r.error)
      } catch {
        setErreur('Envoi impossible pour le moment. Réessayez.')
      }
    })
  }

  return (
    <form onSubmit={envoyer} className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">{prospection ? 'Entreprise prospectée' : 'Votre entreprise'}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="diag-nom">Nom de l&apos;entreprise *</Label>
            <Input id="diag-nom" maxLength={120} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-secteur">Secteur *</Label>
            <select id="diag-secteur" value={f.secteur} onChange={(e) => setF({ ...f, secteur: e.target.value })} className={SELECT}>
              <option value="">Choisir…</option>
              {secteurs.map((s) => <option key={s.slug} value={s.slug}>{s.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-activite">Activité précise *</Label>
            <Input id="diag-activite" maxLength={120} placeholder="Ex. brasserie et embouteillage" value={f.activite} onChange={(e) => setF({ ...f, activite: e.target.value })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-ville">Ville</Label>
            <Input id="diag-ville" maxLength={80} value={f.ville} onChange={(e) => setF({ ...f, ville: e.target.value })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-heading text-lg font-bold text-gray-900">Vos départements</legend>
        <p className="text-sm text-gray-600">Ceux qui répondront au questionnaire, tels qu&apos;on les appelle chez vous.</p>
        {departements.map((d, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-[#f0ebe3] bg-white p-3 sm:grid-cols-[1.4fr_1.2fr_0.6fr_auto]">
            <Input aria-label={`Nom du département ${i + 1}`} placeholder="Ex. Maintenance" maxLength={60} value={d.label} onChange={(e) => majDepartement(i, 'label', e.target.value)} className={CHAMP} />
            <select aria-label={`Famille de métier du département ${i + 1}`} value={d.famille} onChange={(e) => majDepartement(i, 'famille', e.target.value)} className={SELECT}>
              {FAMILLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            <Input aria-label={`Effectif du département ${i + 1}`} type="number" min={1} max={5000} placeholder="Effectif" value={d.effectif} onChange={(e) => majDepartement(i, 'effectif', e.target.value)} className={CHAMP} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Retirer le département ${i + 1}`} disabled={departements.length === 1} onClick={() => setDepartements((l) => l.filter((_, k) => k !== i))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {departements.length < MAX_DEPARTEMENTS && (
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => setDepartements((l) => [...l, { label: '', famille: 'administration', effectif: '' }])}>
            <Plus className="mr-1 h-4 w-4" />Ajouter un département
          </Button>
        )}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">Vos outils</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="diag-suite">Suite bureautique *</Label>
            <select id="diag-suite" value={f.suite} onChange={(e) => setF({ ...f, suite: e.target.value })} className={SELECT}>
              {SUITES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-licence">Licence IA disponible *</Label>
            <select id="diag-licence" value={f.licence_ia} onChange={(e) => setF({ ...f, licence_ia: e.target.value })} className={SELECT}>
              {LICENCES_IA.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="diag-logiciels">Logiciels métier</Label>
            <Input id="diag-logiciels" maxLength={200} placeholder="Ex. logiciel de paie, de stock…" value={f.logiciels} onChange={(e) => setF({ ...f, logiciels: e.target.value })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg font-bold text-gray-900">{prospection ? 'Décideur à inviter (coordonnées professionnelles)' : 'Votre contact'}</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-nom">Nom *</Label>
            <Input id="diag-contact-nom" autoComplete="name" value={f.contact.nom} onChange={(e) => setF({ ...f, contact: { ...f.contact, nom: e.target.value } })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-email">E-mail *</Label>
            <Input id="diag-contact-email" type="email" autoComplete="email" value={f.contact.email} onChange={(e) => setF({ ...f, contact: { ...f.contact, email: e.target.value } })} className={CHAMP} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="diag-contact-tel">WhatsApp *</Label>
            <Input id="diag-contact-tel" type="tel" autoComplete="tel" placeholder="+241 07 XX XX XX" value={f.contact.telephone} onChange={(e) => setF({ ...f, contact: { ...f.contact, telephone: e.target.value } })} className={CHAMP} />
          </div>
        </div>
      </fieldset>

      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <Button type="submit" disabled={pending || !complet} className="w-full rounded-xl bg-gradient-to-r from-[#e97e42] to-[#d56a2e] text-white sm:w-auto">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Envoi en cours" /> : prospection ? 'Créer l’entreprise et le diagnostic' : 'Demander mon diagnostic'}
      </Button>
    </form>
  )
}
