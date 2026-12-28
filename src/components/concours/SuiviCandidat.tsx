'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { choisirSeul, confirmerConditions, confirmerPiece, declarerInscription, demanderRdv, preparerPiece, reglerMessages } from '@/lib/concours/suivi-actions'
import { ACCEPT_PIECES, BUCKET_DOSSIERS, extensionPiece, LIBELLES_PIECE, refusPiece, TYPES_PIECES, type StatutPiece } from '@/lib/concours/suivi-regles'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

type Resultat = { ok: true } | { ok: false; error: string }
const PRINCIPAL = 'rounded-xl bg-[#a84d16] text-white hover:bg-[#8a3d12]'

/** Lance un geste, affiche son erreur et recharge les données de la page. */
function useGeste() {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const lancer = (action: () => Promise<Resultat>) =>
    demarrer(async () => {
      setErreur(null)
      const r = await action().catch(() => ({ ok: false as const, error: 'Connexion interrompue. Réessayez.' }))
      if (r.ok) router.refresh()
      else setErreur(r.error)
    })
  return { enCours, erreur, setErreur, lancer }
}

const Erreur = ({ texte }: { texte: string | null }) => (texte ? <p role="alert" className="mt-2 text-sm text-red-700">{texte}</p> : null)

/** Profil déclaré par le candidat, que l'équipe compare aux conditions. */
export function ConditionsForm({ jeton, valeurs, envoye }: { jeton: string; valeurs: { date_naissance: string; nationalite: string; diplome: string }; envoye: boolean }) {
  const { enCours, erreur, lancer } = useGeste()
  const [v, setV] = useState(valeurs)
  const [lu, setLu] = useState(envoye)
  const [ouvert, setOuvert] = useState(!envoye)
  if (!ouvert) {
    return (
      <p className="mt-4 text-sm text-gray-600">
        Vos informations sont envoyées, l’équipe les vérifie.{' '}
        <button type="button" onClick={() => setOuvert(true)} className="font-semibold text-[#a84d16] hover:underline">Les modifier</button>
      </p>
    )
  }
  return (
    <form
      className="mt-5 grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        lancer(async () => {
          const r = await confirmerConditions(jeton, v)
          if (r.ok) setOuvert(false)
          return r
        })
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="naissance">Date de naissance</Label>
        <Input id="naissance" type="date" required value={v.date_naissance} onChange={(e) => setV({ ...v, date_naissance: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nationalite">Nationalité</Label>
        <Input id="nationalite" required maxLength={80} value={v.nationalite} onChange={(e) => setV({ ...v, nationalite: e.target.value })} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="diplome">Diplôme le plus élevé, et sa filière</Label>
        <Input id="diplome" required maxLength={200} placeholder="Licence en gestion, 2024" value={v.diplome} onChange={(e) => setV({ ...v, diplome: e.target.value })} />
      </div>
      <label className="flex items-start gap-3 text-sm text-gray-700 sm:col-span-2">
        <input type="checkbox" required checked={lu} onChange={(e) => setLu(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#a84d16]" />
        J’ai lu les conditions et je pense les remplir.
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Envoi…' : 'Envoyer mes informations'}</Button>
        <Erreur texte={erreur} />
      </div>
    </form>
  )
}

interface Piece {
  id: string
  intitule: string
  statut: StatutPiece
  nom_fichier: string | null
  commentaire: string | null
}

const COULEURS: Record<StatutPiece, string> = {
  a_fournir: 'text-gray-600',
  recue: 'text-sky-800',
  validee: 'text-emerald-700',
  a_refaire: 'text-amber-800',
  sans_objet: 'text-gray-500',
}

/** Une pièce : son état et l'envoi du fichier, directement vers le stockage. */
export function PieceCandidat({ jeton, piece, accordDonne }: { jeton: string; piece: Piece; accordDonne: boolean }) {
  const { enCours, erreur, setErreur, lancer } = useGeste()
  const [fichier, setFichier] = useState<File | null>(null)
  const modifiable = piece.statut === 'a_fournir' || piece.statut === 'a_refaire' || piece.statut === 'recue'

  const envoyer = (f: File, accord: boolean) =>
    lancer(async () => {
      const prep = await preparerPiece(jeton, piece.id, { nom: f.name, taille: f.size }, accord)
      if (!prep.ok) return prep
      const { error } = await createClient()
        .storage.from(BUCKET_DOSSIERS)
        .uploadToSignedUrl(prep.chemin, prep.token, f, { contentType: TYPES_PIECES[extensionPiece(f.name)] })
      if (error) return { ok: false, error: 'L’envoi a été interrompu. Réessayez.' }
      const r = await confirmerPiece(jeton, piece.id)
      if (r.ok) setFichier(null)
      return r
    })

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium text-gray-900">{piece.intitule}</p>
          <p className={cn('mt-0.5 flex items-center gap-1 text-sm', COULEURS[piece.statut])}>
            {piece.statut === 'validee' && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            {LIBELLES_PIECE[piece.statut]}
            {piece.commentaire && piece.statut === 'a_refaire' ? ` : ${piece.commentaire}` : ''}
          </p>
          {piece.nom_fichier && piece.statut === 'recue' && <p className="truncate text-xs text-gray-500">{piece.nom_fichier}</p>}
        </div>
        {modifiable && (
          <label className={cn('inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 focus-within:ring-2 focus-within:ring-[#e97e42] hover:border-gray-900', enCours && 'pointer-events-none opacity-60')}>
            <Upload className="h-4 w-4" aria-hidden />
            {enCours ? 'Envoi…' : piece.statut === 'recue' ? 'Remplacer' : 'Envoyer'}
            <input
              type="file"
              accept={ACCEPT_PIECES}
              disabled={enCours}
              aria-label={`Envoyer : ${piece.intitule}`}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                const refus = refusPiece(f.name, f.size)
                if (refus) return setErreur(refus)
                setErreur(null)
                if (accordDonne) envoyer(f, false)
                else setFichier(f)
              }}
            />
          </label>
        )}
      </div>
      {fichier && !accordDonne && (
        <div className="mt-3 rounded-xl bg-[#fbf8f3] p-4 text-sm text-gray-800">
          <p>J’accepte que Studia Academy conserve mes pièces pour constituer mon dossier, puis les supprime.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" disabled={enCours} onClick={() => envoyer(fichier, true)} className={PRINCIPAL}>{enCours ? 'Envoi…' : 'J’accepte et j’envoie'}</Button>
            <Button type="button" variant="outline" disabled={enCours} onClick={() => setFichier(null)} className="rounded-xl">Annuler</Button>
          </div>
        </div>
      )}
      <Erreur texte={erreur} />
    </li>
  )
}

const demain = () => new Date(Date.now() + 25 * 3_600_000).toISOString().slice(0, 10)

/** Demande de rendez-vous sur place, ou retour à l'inscription seul. */
export function ChoixInscription({ jeton, aRdv }: { jeton: string; aRdv: boolean }) {
  const { enCours, erreur, lancer } = useGeste()
  const [ouvert, setOuvert] = useState(false)
  const [jour, setJour] = useState('')
  const [moment, setMoment] = useState('matin')
  if (!ouvert) {
    return (
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <button type="button" onClick={() => setOuvert(true)} className="font-semibold text-[#a84d16] hover:underline">
          {aRdv ? 'Changer de rendez-vous' : 'Prendre rendez-vous pour le faire avec vous'}
        </button>
        {aRdv && (
          <button type="button" disabled={enCours} onClick={() => lancer(() => choisirSeul(jeton))} className="text-gray-600 hover:underline">
            Annuler, je m’inscris seul(e)
          </button>
        )}
        <Erreur texte={erreur} />
      </div>
    )
  }
  return (
    <form
      className="mt-5 rounded-xl bg-[#fbf8f3] p-4"
      onSubmit={(e) => {
        e.preventDefault()
        lancer(async () => {
          const r = await demanderRdv(jeton, jour, moment)
          if (r.ok) setOuvert(false)
          return r
        })
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rdv-jour">Jour souhaité</Label>
          <Input id="rdv-jour" type="date" required min={demain()} value={jour} onChange={(e) => setJour(e.target.value)} className="bg-white" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rdv-moment">Moment</Label>
          <select id="rdv-moment" value={moment} onChange={(e) => setMoment(e.target.value)} className="h-9 w-full rounded-md border bg-white px-3 text-sm">
            <option value="matin">Matin</option>
            <option value="après-midi">Après-midi</option>
          </select>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Envoi…' : 'Demander ce rendez-vous'}</Button>
        <Button type="button" variant="outline" disabled={enCours} onClick={() => setOuvert(false)} className="rounded-xl">Annuler</Button>
      </div>
      <Erreur texte={erreur} />
    </form>
  )
}

/** Le candidat indique que son inscription est faite. */
export function DeclarationInscription({ jeton, dateConnue }: { jeton: string; dateConnue: boolean }) {
  const { enCours, erreur, lancer } = useGeste()
  const [ouvert, setOuvert] = useState(false)
  const [numero, setNumero] = useState('')
  const [date, setDate] = useState('')
  if (!ouvert) {
    return <Button type="button" variant="outline" onClick={() => setOuvert(true)} className="mt-6 rounded-xl">J’ai terminé mon inscription</Button>
  }
  return (
    <form
      className="mt-6 rounded-xl bg-[#fbf8f3] p-4"
      onSubmit={(e) => {
        e.preventDefault()
        lancer(() => declarerInscription(jeton, numero, date))
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="numero">Numéro de dossier (si vous en avez un)</Label>
          <Input id="numero" maxLength={80} value={numero} onChange={(e) => setNumero(e.target.value)} className="bg-white" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="epreuve">Date de votre épreuve{dateConnue ? ' (si différente)' : ' (si vous la connaissez)'}</Label>
          <Input id="epreuve" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-white" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={enCours} className={PRINCIPAL}>{enCours ? 'Enregistrement…' : 'Confirmer mon inscription'}</Button>
        <Button type="button" variant="outline" disabled={enCours} onClick={() => setOuvert(false)} className="rounded-xl">Annuler</Button>
      </div>
      <Erreur texte={erreur} />
    </form>
  )
}

/** Arrête ou reprend les rappels WhatsApp. */
export function ArretMessages({ jeton, arretes }: { jeton: string; arretes: boolean }) {
  const { enCours, erreur, lancer } = useGeste()
  return (
    <>
      <button type="button" disabled={enCours} onClick={() => lancer(() => reglerMessages(jeton, !arretes))} className="mt-3 block text-left text-gray-500 hover:underline">
        {arretes ? 'Reprendre les rappels WhatsApp' : 'Ne plus recevoir de rappels WhatsApp'}
      </button>
      <Erreur texte={erreur} />
    </>
  )
}
