'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Download, ExternalLink, Send } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import {
  ajouterPiece,
  ecarterMessageSuivi,
  envoyerMessageSuivi,
  fixerDateResultats,
  majDossier,
  reglerEnvoiSuivi,
  reglerPiece,
  type GesteDossier,
} from '@/lib/concours/suivi-admin-actions'
import { dateLongue, joursAvant } from '@/lib/concours/regles'
import type { Dossier } from '@/lib/concours/suivi'
import { dateHeure, datesDossier, ETAPES, etapeDossier, LIBELLES_ETAPES, LIBELLES_MODE, LIBELLES_PIECE, type EtapeDossier, type ModeEnvoi, type ModeInscription } from '@/lib/concours/suivi-regles'
import { cn } from '@/lib/utils'

type Resultat = { ok: true } | { ok: false; error: string }
type Lancer = (fn: () => Promise<Resultat>) => void

const BOUTON = 'inline-flex items-center gap-1.5 rounded-md border bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50'
const CHAMP = 'rounded-md border bg-white px-2 py-1.5 text-sm'

/** Gestes attendus de l'équipe sur un dossier. */
function aFaire(d: Dossier): string[] {
  const recues = d.pieces.filter((p) => p.statut === 'recue').length
  return [
    recues ? `${recues} pièce${recues > 1 ? 's' : ''} à vérifier` : '',
    d.conditions_lues_le && d.conditions_avis === 'a_verifier' && !d.inscrit_le ? 'conditions à vérifier' : '',
    d.rdv_souhait && !d.rdv_le ? 'rendez-vous à confirmer' : '',
  ].filter(Boolean)
}

/** Admin — dossiers des candidats inscrits et messages WhatsApp à valider. */
export function ConcoursSuivi({ dossiers, envoi, erreur: erreurLecture, aujourdHui, ouvert }: { dossiers: Dossier[]; envoi: ModeEnvoi; erreur: string | null; aujourdHui: string; ouvert?: string }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const [etape, setEtape] = useState<EtapeDossier | ''>('')
  const [deplie, setDeplie] = useState<string | null>(ouvert ?? null)
  const lancer: Lancer = (fn) =>
    demarrer(async () => {
      setErreur(null)
      const r = await fn().catch(() => ({ ok: false as const, error: 'Connexion interrompue. Réessayez.' }))
      if (!r.ok) setErreur(r.error)
      router.refresh()
    })

  if (erreurLecture) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{erreurLecture}</p>

  const messages = dossiers.flatMap((d) => d.messages.filter((m) => m.statut === 'a_valider' || m.statut === 'echec').map((m) => ({ d, m })))
  const liste = dossiers.filter((d) => !d.arrete && (etape ? etapeDossier(d, aujourdHui) === etape : etapeDossier(d, aujourdHui) !== 'termine'))

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-gray-900">Messages WhatsApp à envoyer ({messages.length})</h2>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <Switch checked={envoi === 'auto'} disabled={enCours} onCheckedChange={(v) => lancer(() => reglerEnvoiSuivi(v))} />
            Envoi automatique, de 8 h à 19 h
          </label>
        </div>
        <p className="text-sm text-gray-500">
          {envoi === 'auto' ? 'Les messages partent seuls, au plus un par candidat et par heure.' : 'Rien ne part sans votre clic. Les messages se préparent toutes les heures.'}
        </p>
        {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
        <ul className="space-y-2">
          {messages.map(({ d, m }) => (
            <li key={m.id} className="rounded-xl border bg-white p-4">
              <p className="text-sm font-semibold text-gray-900">
                {d.nom} <span className="font-normal text-gray-500">{d.telephone}</span>
                {m.statut === 'echec' && <span className="ml-2 font-normal text-red-700">Échec. Vérifiez dans la messagerie qu’il n’est pas déjà parti.</span>}
              </p>
              <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-700">{m.texte}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={enCours} onClick={() => lancer(() => envoyerMessageSuivi(d.id, m.id))} className="inline-flex items-center gap-1.5 rounded-md bg-[#a84d16] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#8a3d12] disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" aria-hidden /> {m.statut === 'echec' ? 'Renvoyer' : 'Envoyer'}
                </button>
                <button type="button" disabled={enCours} onClick={() => lancer(() => ecarterMessageSuivi(d.id, m.id))} className={BOUTON}>Ne pas envoyer</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-gray-900">Dossiers ({liste.length})</h2>
          <select aria-label="Étape" value={etape} onChange={(e) => setEtape(e.target.value as EtapeDossier | '')} className={CHAMP}>
            <option value="">Dossiers en cours</option>
            {ETAPES.map((x) => <option key={x} value={x}>{LIBELLES_ETAPES[x]}</option>)}
          </select>
        </div>
        {liste.length === 0 && <p className="rounded-xl border bg-white p-6 text-center text-sm text-gray-500">Aucun dossier. Un dossier s’ouvre dès qu’une demande est payée, ou depuis l’onglet Demandes.</p>}
        {liste.map((d) => {
          const dates = datesDossier(d, aujourdHui)
          const prochaine = d.inscrit_le ? dates.epreuve : dates.limite
          const jours = prochaine ? joursAvant(prochaine, aujourdHui) : null
          const gestes = aFaire(d)
          return (
            <div key={d.id} id={`dossier-${d.id}`} className="scroll-mt-20 rounded-xl border bg-white">
              <button type="button" aria-expanded={deplie === d.id} onClick={() => setDeplie(deplie === d.id ? null : d.id)} className="flex w-full items-start justify-between gap-4 p-4 text-left">
                <span className="min-w-0">
                  <span className="block font-semibold text-gray-900">{d.nom}</span>
                  <span className="block text-sm text-gray-600">{d.concours.intitule}</span>
                  <span className="mt-1 block text-sm">
                    <span className="text-gray-700">{LIBELLES_ETAPES[etapeDossier(d, aujourdHui)]}</span>
                    {gestes.length > 0 && <span className="font-semibold text-[#a84d16]"> · {gestes.join(', ')}</span>}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-sm">
                  {jours !== null && jours >= 0 && <span className={cn('tabular-nums', jours <= 7 ? 'font-semibold text-red-700' : 'text-gray-500')}>{d.inscrit_le ? 'Épreuve' : 'Clôture'} J-{jours}</span>}
                  <ChevronDown className={cn('h-4 w-4 text-gray-500 transition-transform', deplie === d.id && 'rotate-180')} aria-hidden />
                </span>
              </button>
              {deplie === d.id && <Detail d={d} enCours={enCours} lancer={lancer} aujourdHui={aujourdHui} />}
            </div>
          )
        })}
      </section>
    </div>
  )
}

const heureLocale = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 16)

function Detail({ d, enCours, lancer, aujourdHui }: { d: Dossier; enCours: boolean; lancer: Lancer; aujourdHui: string }) {
  const geste = (g: GesteDossier) => lancer(() => majDossier(d.id, g))
  const [commentaires, setCommentaires] = useState<Record<string, string>>({})
  const [note, setNote] = useState(d.conditions_note ?? '')
  const [rdv, setRdv] = useState(d.rdv_le ? heureLocale(d.rdv_le) : '')
  const [numero, setNumero] = useState(d.numero_dossier ?? '')
  const [piece, setPiece] = useState('')
  const age = d.date_naissance ? Math.floor(joursAvant(d.concours.date_limite ?? aujourdHui, d.date_naissance) / 365.25) : null
  const envoyes = d.messages.filter((m) => m.statut === 'envoye' || m.statut === 'envoi')

  return (
    <div className="space-y-6 border-t p-4 text-sm">
      <p className="flex flex-wrap gap-x-5 gap-y-1">
        <a href={`https://wa.me/${d.telephone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:underline">{d.telephone}</a>
        <a href={`/concours/suivi/${d.jeton}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#a84d16] hover:underline">Page du candidat <ExternalLink className="h-3 w-3" aria-hidden /></a>
        <a href={`/concours/suivi/${d.jeton}/guide`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#a84d16] hover:underline">Son guide <ExternalLink className="h-3 w-3" aria-hidden /></a>
        {d.messages_stop && <span className="text-amber-800">Rappels arrêtés</span>}
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h3 className="font-semibold text-gray-900">Conditions</h3>
          <p className="mt-1 whitespace-pre-line text-gray-600">{[d.concours.nationalites, d.concours.conditions].filter(Boolean).join('\n') || 'Aucune condition sur la fiche.'}</p>
          <p className="mt-2 text-gray-900">
            {d.conditions_lues_le
              ? `Le candidat déclare : ${d.nationalite}, ${age} ans${d.concours.date_limite ? ' à la date limite' : ''}, ${d.diplome}.`
              : 'Le candidat n’a pas encore rempli son profil.'}
          </p>
          <input aria-label="Point à voir avec le candidat" placeholder="Point à voir avec le candidat" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={cn(CHAMP, 'mt-2 w-full')} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={enCours || d.conditions_avis === 'ok'} onClick={() => geste({ type: 'conditions', avis: 'ok', note: '' })} className={BOUTON}>{d.conditions_avis === 'ok' ? 'Conditions remplies' : 'Il les remplit'}</button>
            <button type="button" disabled={enCours} onClick={() => geste({ type: 'conditions', avis: 'non_remplies', note })} className={BOUTON}>{d.conditions_avis === 'non_remplies' ? 'Point signalé, modifier' : 'Signaler ce point'}</button>
          </div>
        </section>

        <section>
          <h3 className="font-semibold text-gray-900">Inscription et dates</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="text-gray-600">Qui s’en charge
              <select value={d.mode_inscription ?? ''} disabled={enCours} onChange={(e) => e.target.value && geste({ type: 'mode', mode: e.target.value as ModeInscription })} className={cn(CHAMP, 'mt-1 w-full')}>
                <option value="">Pas encore choisi</option>
                {Object.entries(LIBELLES_MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="text-gray-600">Épreuve de ce candidat
              <input type="date" defaultValue={d.date_epreuve_perso ?? ''} disabled={enCours} onBlur={(e) => e.target.value !== (d.date_epreuve_perso ?? '') && geste({ type: 'epreuve', date: e.target.value })} className={cn(CHAMP, 'mt-1 w-full')} />
            </label>
            <label className="text-gray-600 sm:col-span-2">Résultats (pour tous les candidats de ce concours)
              <input type="date" defaultValue={d.concours.date_resultats ?? ''} disabled={enCours} onBlur={(e) => e.target.value !== (d.concours.date_resultats ?? '') && lancer(() => fixerDateResultats(d.id, d.concours.id, e.target.value))} className={cn(CHAMP, 'mt-1 w-full')} />
            </label>
          </div>
          {d.rdv_souhait && <p className="mt-3 font-semibold text-[#a84d16]">Rendez-vous souhaité : {d.rdv_souhait}</p>}
          {!d.inscrit_le && (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-gray-600">Rendez-vous sur place
                <input type="datetime-local" value={rdv} onChange={(e) => setRdv(e.target.value)} className={cn(CHAMP, 'mt-1 block')} />
              </label>
              <button type="button" disabled={enCours || !rdv} onClick={() => geste({ type: 'rdv', quand: rdv })} className={BOUTON}>Fixer</button>
              {d.rdv_le && <button type="button" disabled={enCours} onClick={() => { setRdv(''); geste({ type: 'rdv', quand: '' }) }} className={BOUTON}>Annuler</button>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {d.inscrit_le ? (
              <>
                <p className="w-full text-gray-900">Inscrit{d.numero_dossier ? `, numéro ${d.numero_dossier}` : ''}.</p>
                <button type="button" disabled={enCours} onClick={() => geste({ type: 'inscrit', oui: false, numero: '' })} className={BOUTON}>Annuler l’inscription</button>
              </>
            ) : (
              <>
                <input aria-label="Numéro de dossier" placeholder="Numéro de dossier" maxLength={80} value={numero} onChange={(e) => setNumero(e.target.value)} className={CHAMP} />
                <button type="button" disabled={enCours} onClick={() => geste({ type: 'inscrit', oui: true, numero })} className={BOUTON}>Marquer inscrit</button>
              </>
            )}
          </div>
        </section>
      </div>

      <section>
        <h3 className="font-semibold text-gray-900">Pièces</h3>
        <ul className="mt-2 divide-y border-y">
          {d.pieces.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <span className="min-w-0 flex-1 basis-60">
                <span className="block text-gray-900">{p.intitule}</span>
                <span className={cn('text-gray-500', p.statut === 'recue' && 'font-semibold text-[#a84d16]', p.statut === 'validee' && 'text-emerald-700')}>
                  {LIBELLES_PIECE[p.statut]}{p.commentaire ? ` : ${p.commentaire}` : ''}
                </span>
              </span>
              {p.chemin && <a href={`/api/admin/concours/pieces/${p.id}`} className={BOUTON}><Download className="h-3.5 w-3.5" aria-hidden /> Ouvrir</a>}
              {p.statut !== 'validee' && p.statut !== 'sans_objet' && (
                <>
                  <button type="button" disabled={enCours} onClick={() => lancer(() => reglerPiece(d.id, p.id, 'validee', ''))} className={BOUTON}>Valider</button>
                  {p.statut === 'a_fournir' ? (
                    <button type="button" disabled={enCours} onClick={() => lancer(() => reglerPiece(d.id, p.id, 'sans_objet', ''))} className={BOUTON}>Pas nécessaire</button>
                  ) : (
                    <>
                      <input aria-label={`À corriger : ${p.intitule}`} placeholder="Ce qu’il faut corriger" maxLength={300} value={commentaires[p.id] ?? ''} onChange={(e) => setCommentaires({ ...commentaires, [p.id]: e.target.value })} className={CHAMP} />
                      <button type="button" disabled={enCours} onClick={() => lancer(() => reglerPiece(d.id, p.id, 'a_refaire', commentaires[p.id] ?? ''))} className={BOUTON}>À refaire</button>
                    </>
                  )}
                </>
              )}
              {(p.statut === 'validee' || p.statut === 'sans_objet') && (
                <button type="button" disabled={enCours} onClick={() => lancer(() => reglerPiece(d.id, p.id, p.chemin ? 'recue' : 'a_fournir', ''))} className={BOUTON}>Revenir</button>
              )}
            </li>
          ))}
        </ul>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); lancer(() => ajouterPiece(d.id, piece)); setPiece('') }}>
          <input aria-label="Nouvelle pièce" placeholder="Ajouter une pièce pour ce candidat" minLength={2} maxLength={300} required value={piece} onChange={(e) => setPiece(e.target.value)} className={cn(CHAMP, 'min-w-0 flex-1')} />
          <button type="submit" disabled={enCours} className={BOUTON}>Ajouter</button>
        </form>
      </section>

      {envoyes.length > 0 && (
        <section>
          <h3 className="font-semibold text-gray-900">Messages envoyés</h3>
          <ul className="mt-1 space-y-1 text-gray-600">
            {envoyes.map((m) => (
              <li key={m.id}>{m.envoye_le ? dateHeure(m.envoye_le) : 'Envoi interrompu, à vérifier dans la messagerie'} : {m.texte.split('\n')[0]}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <label className="flex items-center gap-2 text-gray-600">Résultat
          <select value={d.resultat ?? ''} disabled={enCours} onChange={(e) => geste({ type: 'resultat', resultat: e.target.value as '' | 'admis' | 'non_admis' })} className={CHAMP}>
            <option value="">Pas encore connu</option>
            <option value="admis">Admis</option>
            <option value="non_admis">Non admis</option>
          </select>
        </label>
        {!d.resultat && <button type="button" disabled={enCours} onClick={() => geste({ type: 'cloture', oui: !d.clos_le })} className={BOUTON}>{d.clos_le ? 'Rouvrir le dossier' : 'Clore le dossier'}</button>}
        <button type="button" disabled={enCours} onClick={() => geste({ type: 'messages', stop: !d.messages_stop })} className={BOUTON}>{d.messages_stop ? 'Reprendre les rappels' : 'Arrêter les rappels'}</button>
        {d.clos_le && <span className="text-gray-500">Clos le {dateLongue(d.clos_le.slice(0, 10))}</span>}
      </div>
    </div>
  )
}
