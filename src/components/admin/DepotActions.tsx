'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  ajouterNote,
  creerFicheFormation,
  enregistrerConditions,
  enregistrerPartDue,
  enregistrerSignature,
  envoyerEnRelecture,
  mettreEnEtude,
  mettreEnVente,
  ouvrirEspaceFormateur,
  planifierEntretien,
  proposerAccord,
  refuserDepot,
  reprendrePreparation,
  retirerDeLaVente,
  transformerEnInteractive,
} from '@/lib/formateur/depots-admin-actions'
import type { ConditionsFormateur, ModaliteDepot, SaisieAccord } from '@/lib/formateur/depots-regles'

const SELECT = 'h-9 w-full rounded-md border border-input bg-white px-3 text-sm'
const PRINCIPAL = 'rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]'

type Retour = { ok: boolean; texte: string } | null
type Reponse = { ok: true; message?: string } | { ok: false; error: string }

/** Lance une action serveur et garde son message à l'écran, coupure réseau comprise. */
function useGeste() {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [retour, setRetour] = useState<Retour>(null)
  const lancer = (action: () => Promise<Reponse>, apres?: () => void) =>
    demarrer(async () => {
      setRetour(null)
      const r = await action().catch(() => ({ ok: false as const, error: 'Connexion interrompue. Rechargez la page pour voir où en est le dossier.' }))
      setRetour(r.ok ? { ok: true, texte: r.message ?? 'Enregistré.' } : { ok: false, texte: r.error })
      if (r.ok) apres?.()
      router.refresh()
    })
  return { enCours, retour, lancer }
}

function MessageRetour({ retour }: { retour: Retour }) {
  if (!retour) return null
  return (
    <p role={retour.ok ? 'status' : 'alert'} className={retour.ok ? 'text-sm text-emerald-800' : 'text-sm text-red-700'}>
      {retour.texte}
    </p>
  )
}

const GESTES = {
  etude: { action: mettreEnEtude, label: 'Mettre en étude', attente: 'Enregistrement…', confirmation: null },
  rouvrir: { action: mettreEnEtude, label: 'Rouvrir le dossier', attente: 'Enregistrement…', confirmation: null },
  espace: { action: ouvrirEspaceFormateur, label: 'Ouvrir son espace formateur', attente: 'Création…', confirmation: null },
  vente: { action: mettreEnVente, label: 'Mettre en vente', attente: 'Mise en vente…', confirmation: 'Mettre cette formation en vente et prévenir le formateur sur WhatsApp ?' },
  retirer: { action: retirerDeLaVente, label: 'Retirer de la vente', attente: 'Retrait…', confirmation: 'Retirer cette formation ? Les inscrits gardent leur accès.' },
  reprendre: { action: reprendrePreparation, label: 'Reprendre la préparation', attente: 'Enregistrement…', confirmation: null },
  part: { action: enregistrerPartDue, label: 'Enregistrer la part due', attente: 'Enregistrement…', confirmation: null },
} as const

/**
 * Bouton d'un geste simple sur un dossier. Un geste qui publie ou retire
 * demande une confirmation dans la page.
 *
 * @example
 * <BoutonDepot id={depot.id} geste="vente" principal />
 */
export function BoutonDepot({ id, geste, principal, disabled }: { id: string; geste: keyof typeof GESTES; principal?: boolean; disabled?: boolean }) {
  const g = GESTES[geste]
  const { enCours, retour, lancer } = useGeste()
  const [confirmer, setConfirmer] = useState(false)
  const executer = () => {
    setConfirmer(false)
    lancer(() => g.action(id))
  }
  return (
    <div className="space-y-2">
      {confirmer ? (
        <div className="space-y-2 rounded-xl border bg-gray-50 p-3">
          <p className="text-sm text-gray-800">{g.confirmation}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={executer} className={PRINCIPAL}>{g.label}</Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmer(false)} className="rounded-xl">Annuler</Button>
          </div>
        </div>
      ) : (
        <Button
          disabled={enCours || disabled}
          variant={principal ? 'default' : 'outline'}
          onClick={() => (g.confirmation ? setConfirmer(true) : executer())}
          className={principal ? PRINCIPAL : 'rounded-xl'}
        >
          {enCours ? g.attente : g.label}
        </Button>
      )}
      <MessageRetour retour={retour} />
    </div>
  )
}

/** Prépare la formation : fiche de vente à compléter, ou transformation à partir des supports. */
export function PreparerFormation({ id, formule }: { id: string; formule: 'telle_quelle' | 'interactive' }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const transformer = () =>
    demarrer(async () => {
      setErreur(null)
      const r = await transformerEnInteractive(id).catch(() => null)
      if (r?.ok) router.push(`/admin/formations/generer/${r.generationId}`)
      else {
        // La lecture des supports continue côté serveur même si la connexion coupe.
        setErreur(r?.error ?? 'Connexion interrompue. Rechargez la page : la lecture des supports continue peut-être.')
        router.refresh()
      }
    })
  const creer = () =>
    demarrer(async () => {
      setErreur(null)
      const r = await creerFicheFormation(id).catch(() => null)
      if (r?.ok) router.push(`/admin/formations/${r.formationId}`)
      else setErreur(r?.error ?? 'Connexion interrompue. Réessayez.')
    })
  const boutons = [
    { cle: 'interactive', label: 'Transformer en formation interactive', action: transformer },
    { cle: 'telle_quelle', label: 'Créer la fiche telle quelle', action: creer },
  ]
  // La formule choisie par le formateur d'abord.
  boutons.sort((a, b) => Number(b.cle === formule) - Number(a.cle === formule))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {boutons.map((b, i) => (
          <Button key={b.cle} disabled={enCours} onClick={b.action} variant={i === 0 ? 'default' : 'outline'} className={i === 0 ? PRINCIPAL : 'rounded-xl'}>
            {b.label}
          </Button>
        ))}
      </div>
      {enCours && <p role="status" className="text-sm text-gray-600">Préparation en cours. La lecture des supports peut prendre une à deux minutes.</p>}
      {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
    </div>
  )
}

function ChampsLocaux({ mode, tarif, onMode, onTarif, vide, children }: {
  mode: string
  tarif: string
  onMode: (v: string) => void
  onTarif: (v: string) => void
  vide: string
  children?: React.ReactNode
}) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="locaux">Locaux de Studia</Label>
        <select id="locaux" value={mode} onChange={(e) => onMode(e.target.value)} className={SELECT}>
          <option value="">{vide}</option>
          <option value="inclus">Compris dans le partage</option>
          <option value="payant">Payants, en plus du partage</option>
          {children}
        </select>
      </div>
      {mode === 'payant' && (
        <div className="space-y-1.5">
          <Label htmlFor="tarif">Tarif des locaux (FCFA)</Label>
          <Input id="tarif" inputMode="numeric" value={tarif} onChange={(e) => onTarif(e.target.value)} className="bg-white" />
        </div>
      )}
    </>
  )
}

const texte = (n: number | null) => (n === null ? '' : String(n))

/** Entretien dans les locaux de Studia : le fixer, ou le déplacer. */
export function EntretienForm({ id, initial }: { id: string; initial: string }) {
  const [quand, setQuand] = useState(initial)
  const { enCours, retour, lancer } = useGeste()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => planifierEntretien(id, quand))
      }}
      className="space-y-2"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="entretien">Date et heure (Libreville)</Label>
          <Input id="entretien" type="datetime-local" required value={quand} onChange={(e) => setQuand(e.target.value)} className="bg-white" />
        </div>
        <Button type="submit" disabled={enCours} variant={initial ? 'outline' : 'default'} className={initial ? 'rounded-xl' : PRINCIPAL}>
          {enCours ? 'Envoi…' : initial ? 'Déplacer l’entretien' : 'Fixer l’entretien'}
        </Button>
      </div>
      <p className="text-xs text-gray-500">Le formateur reçoit la date et l’adresse sur WhatsApp.</p>
      <MessageRetour retour={retour} />
    </form>
  )
}

/** Enregistre la signature sur place : le formateur peut ensuite transmettre ses supports. */
export function SignatureForm({ id, aujourdhui }: { id: string; aujourdhui: string }) {
  const [jour, setJour] = useState(aujourdhui)
  const { enCours, retour, lancer } = useGeste()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => enregistrerSignature(id, jour))
      }}
      className="space-y-2"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="signature">Signé le</Label>
          <Input id="signature" type="date" required max={aujourdhui} value={jour} onChange={(e) => setJour(e.target.value)} className="bg-white" />
        </div>
        <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Enregistrement…' : 'Le protocole est signé'}</Button>
      </div>
      <p className="text-xs text-gray-500">Le formateur est prévenu sur WhatsApp et peut transmettre ses supports.</p>
      <MessageRetour retour={retour} />
    </form>
  )
}

/** Envoie la version préparée au formateur, pour corrections ou validation. */
export function RelectureForm({ id, lienInitial, lienRequis }: { id: string; lienInitial: string; lienRequis: boolean }) {
  const [lien, setLien] = useState(lienInitial)
  const { enCours, retour, lancer } = useGeste()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => envoyerEnRelecture(id, lien))
      }}
      className="space-y-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="relecture-lien">Lien de la version à relire{lienRequis ? '' : ' (facultatif)'}</Label>
        <Input id="relecture-lien" type="url" required={lienRequis} maxLength={500} value={lien} onChange={(e) => setLien(e.target.value)} className="bg-white" placeholder="https://…" aria-describedby="relecture-aide" />
        <p id="relecture-aide" className="text-xs text-gray-500">Sans lien, il relit les leçons de la fiche depuis son dossier.</p>
      </div>
      <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Envoi…' : 'Envoyer au formateur pour relecture'}</Button>
      <MessageRetour retour={retour} />
    </form>
  )
}

/** Conditions du protocole, pré-remplies avec les conditions par défaut ou l'accord précédent. */
export function AccordForm({ id, initial, modalites, renvoi }: { id: string; initial: SaisieAccord; modalites: ModaliteDepot[]; renvoi: boolean }) {
  const [s, setS] = useState(initial)
  const { enCours, retour, lancer } = useGeste()
  const maj = (cle: keyof SaisieAccord) => (v: string) => setS((x) => ({ ...x, [cle]: v }))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => proposerAccord(id, s))
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="prix">Prix de vente (FCFA)</Label>
          <Input id="prix" required inputMode="numeric" value={s.prix} onChange={(e) => maj('prix')(e.target.value)} className="bg-white" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="part-ligne">Part du formateur, vente en ligne (%)</Label>
          <Input id="part-ligne" required={modalites.includes('en_ligne')} inputMode="numeric" value={s.partEnLigne} onChange={(e) => maj('partEnLigne')(e.target.value)} className="bg-white" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="part-salle">Part du formateur, présentiel (%)</Label>
          <Input id="part-salle" required={modalites.includes('presentiel')} inputMode="numeric" value={s.partPresentiel} onChange={(e) => maj('partPresentiel')(e.target.value)} className="bg-white" />
        </div>
        <ChampsLocaux mode={s.locauxMode} tarif={s.locauxTarif} onMode={maj('locauxMode')} onTarif={maj('locauxTarif')} vide="À préciser">
          <option value="sans_objet">Pas de cours en présentiel</option>
        </ChampsLocaux>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="precisions">Précisions (facultatif)</Label>
        <Textarea id="precisions" rows={3} maxLength={1500} value={s.precisions} onChange={(e) => maj('precisions')(e.target.value)} className="bg-white" placeholder="Versement, durée du protocole…" />
      </div>
      <div className="space-y-2">
        <Button type="submit" disabled={enCours} className={PRINCIPAL}>
          {enCours ? 'Envoi…' : renvoi ? 'Mettre à jour le protocole' : 'Préparer le protocole'}
        </Button>
        <p className="text-xs text-gray-500">Il lit ces conditions depuis son lien de suivi, avant la signature sur place.</p>
        <MessageRetour retour={retour} />
      </div>
    </form>
  )
}

/** Refus motivé : le formateur lit le motif sur sa page de suivi. */
export function RefusForm({ id }: { id: string }) {
  const [motif, setMotif] = useState('')
  const { enCours, retour, lancer } = useGeste()
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium text-gray-700">Refuser cette formation</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          lancer(() => refuserDepot(id, motif))
        }}
        className="mt-3 space-y-2"
      >
        <Label htmlFor="motif">Motif, lu par le formateur</Label>
        <Textarea id="motif" required rows={3} maxLength={1000} value={motif} onChange={(e) => setMotif(e.target.value)} className="bg-white" />
        <Button type="submit" variant="outline" disabled={enCours} className="rounded-xl text-red-700">{enCours ? 'Envoi…' : 'Refuser et prévenir le formateur'}</Button>
        <MessageRetour retour={retour} />
      </form>
    </details>
  )
}

export function NoteForm({ id }: { id: string }) {
  const [note, setNote] = useState('')
  const { enCours, retour, lancer } = useGeste()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => ajouterNote(id, note), () => setNote(''))
      }}
      className="space-y-2"
    >
      <Label htmlFor="note">Ajouter une note interne</Label>
      <Textarea id="note" required rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="bg-white" />
      <Button type="submit" size="sm" variant="outline" disabled={enCours} className="rounded-xl">{enCours ? 'Ajout…' : 'Ajouter'}</Button>
      <MessageRetour retour={retour} />
    </form>
  )
}

/** Copie un texte (lien de suivi, réponse proposée) dans le presse-papiers. */
export function BoutonCopier({ texte: contenu, label }: { texte: string; label: string }) {
  const [etat, setEtat] = useState<'pret' | 'copie' | 'echec'>('pret')
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="rounded-xl"
      onClick={() => navigator.clipboard.writeText(contenu).then(() => setEtat('copie'), () => setEtat('echec'))}
    >
      <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
      <span aria-live="polite">{etat === 'copie' ? 'Copié' : etat === 'echec' ? 'Copie impossible' : label}</span>
    </Button>
  )
}

/** Conditions par défaut. Un champ vide veut dire « pas encore fixé ». */
export function ConditionsForm({ conditions }: { conditions: ConditionsFormateur }) {
  const [s, setS] = useState({
    partEnLigne: texte(conditions.part_en_ligne_pct),
    partPresentiel: texte(conditions.part_presentiel_pct),
    locauxMode: conditions.locaux_mode ?? '',
    locauxTarif: texte(conditions.locaux_tarif_fcfa),
    locauxPrecision: conditions.locaux_precision ?? '',
    versement: conditions.versement ?? '',
    afficherPublic: conditions.afficher_public,
  })
  const { enCours, retour, lancer } = useGeste()
  const maj = (cle: keyof typeof s) => (v: string) => setS((x) => ({ ...x, [cle]: v }))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => enregistrerConditions(s))
      }}
      className="max-w-2xl space-y-5 rounded-2xl border bg-white p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="part-ligne">Part du formateur, vente en ligne (%)</Label>
          <Input id="part-ligne" inputMode="numeric" value={s.partEnLigne} onChange={(e) => maj('partEnLigne')(e.target.value)} placeholder="Pas encore fixée" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="part-salle">Part du formateur, présentiel (%)</Label>
          <Input id="part-salle" inputMode="numeric" value={s.partPresentiel} onChange={(e) => maj('partPresentiel')(e.target.value)} placeholder="Pas encore fixée" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChampsLocaux mode={s.locauxMode} tarif={s.locauxTarif} onMode={maj('locauxMode')} onTarif={maj('locauxTarif')} vide="Pas encore fixé" />
      </div>
      {s.locauxMode && (
        <div className="space-y-1.5">
          <Label htmlFor="precision">Précision sur les locaux (facultatif)</Label>
          <Input id="precision" maxLength={300} value={s.locauxPrecision} onChange={(e) => maj('locauxPrecision')(e.target.value)} placeholder="Ex. par demi-journée, sur réservation" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="versement">Versement de la part (facultatif)</Label>
        <Input id="versement" maxLength={300} value={s.versement} onChange={(e) => maj('versement')(e.target.value)} placeholder="Ex. le 5 de chaque mois, par Mobile Money" />
      </div>
      <label className="flex gap-3 text-sm text-gray-700">
        <input type="checkbox" checked={s.afficherPublic} onChange={(e) => setS((x) => ({ ...x, afficherPublic: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[#a84d16]" />
        Afficher ces conditions sur la page formateurs. Les champs vides n’y apparaissent pas.
      </label>
      <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Enregistrement…' : 'Enregistrer'}</Button>
      <MessageRetour retour={retour} />
    </form>
  )
}
