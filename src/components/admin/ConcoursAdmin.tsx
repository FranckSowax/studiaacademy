'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Bot, ExternalLink, ImageIcon, Pencil, Plus, Star, Upload } from 'lucide-react'
import { VignetteConcours } from '@/components/concours/ConcoursCard'
import { ConcoursSuivi } from '@/components/admin/ConcoursSuivi'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BadgeStatut, BadgeZone } from '@/components/concours/ConcoursCard'
import {
  attacherImage,
  creerConcours,
  enregistrerContacts,
  type ChampsModifiables,
  mettreEnAvant,
  modifierConcours,
  publierConcours,
  retirerImage,
  suivreDemande,
  videoPourToutes,
} from '@/lib/concours/admin-actions'
import {
  dateLongue,
  FAMILLES,
  inscriptionSeule,
  LIBELLES_FAMILLES,
  LIBELLES_OFFRES,
  type NouvelleFiche,
  type Offre,
  OFFRES,
  PRIX_INSCRIPTION_SEULE,
  LIBELLES_BESOINS,
  LIBELLES_STATUTS,
  LIBELLES_STATUTS_INSCRIPTION,
  LIBELLES_ZONES,
  PARCOURS,
  type Parcours,
  prochaineEcheance,
  statutAffiche,
  STATUTS,
  STATUTS_INSCRIPTION,
  type StatutInscription,
  trierCalendrier,
  type Zone,
  ZONES,
} from '@/lib/concours/regles'
import type { CompteAlertes } from '@/lib/concours/alertes'
import { relancerAlertes } from '@/lib/concours/alertes-actions'
import type { ConcoursAdmin, InscriptionConcours } from '@/lib/concours/service'
import type { Dossier } from '@/lib/concours/suivi'
import { ouvrirSuivi } from '@/lib/concours/suivi-admin-actions'
import type { ModeEnvoi } from '@/lib/concours/suivi-regles'

interface Props {
  fiches: ConcoursAdmin[]
  /** Contacts des centres d'examen, par fiche : admin seulement. */
  contacts: Record<string, string>
  /** Personnes à prévenir quand la date est publiée, par fiche. */
  alertes: Record<string, CompteAlertes>
  demandes: InscriptionConcours[]
  /** Ligne à montrer à l'arrivée (lien du tableau de bord). */
  ouvrir?: { fiche?: string; demande?: string; dossier?: string }
  /** Dossiers des candidats inscrits. */
  suivi: { dossiers: Dossier[]; erreur: string | null; envoi: ModeEnvoi }
  aujourdHui: string
}

/** Admin — calendrier de Cléo (publication, corrections, prix) et demandes reçues du site. */
export function ConcoursAdmin({ fiches, contacts, alertes, demandes, aujourdHui, ouvrir, suivi }: Props) {
  const nouvelles = demandes.filter((d) => d.statut === 'nouvelle').length
  const brouillons = fiches.filter((f) => !f.publie).length
  const aEnvoyer = suivi.dossiers.reduce((n, d) => n + d.messages.filter((m) => m.statut === 'a_valider').length, 0)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Concours & certifications</h1>
        <p className="mt-1 text-sm text-gray-500">
          Fiches trouvées par <strong>Cléo</strong>, l’agent de veille (tour complet chaque lundi, dates manquantes chaque jour), ou créées par l’équipe. Une fiche
          n’apparaît sur le site qu’une fois publiée.{' '}
          <Link href="/concours" target="_blank" className="inline-flex items-center gap-1 text-[#a84d16] hover:underline">
            Voir la page publique <ExternalLink className="h-3 w-3" />
          </Link>
        </p>
      </div>
      <Tabs defaultValue={ouvrir?.dossier !== undefined ? 'suivi' : ouvrir?.fiche ? 'fiches' : ouvrir?.demande || nouvelles ? 'demandes' : 'fiches'}>
        <TabsList>
          <TabsTrigger value="fiches">
            Fiches ({fiches.length}){brouillons ? ` · ${brouillons} brouillon${brouillons > 1 ? 's' : ''}` : ''}
          </TabsTrigger>
          <TabsTrigger value="demandes">
            Demandes ({demandes.length}){nouvelles ? ` · ${nouvelles} nouvelle${nouvelles > 1 ? 's' : ''}` : ''}
          </TabsTrigger>
          <TabsTrigger value="suivi">
            Suivi ({suivi.dossiers.length}){aEnvoyer ? ` · ${aEnvoyer} message${aEnvoyer > 1 ? 's' : ''}` : ''}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="fiches" className="mt-4">
          <Fiches fiches={fiches} contacts={contacts} alertes={alertes} aujourdHui={aujourdHui} ouverte={ouvrir?.fiche} />
        </TabsContent>
        <TabsContent value="demandes" className="mt-4">
          <Demandes demandes={demandes} suivies={new Set(suivi.dossiers.map((d) => d.inscription_id))} />
        </TabsContent>
        <TabsContent value="suivi" className="mt-4">
          <ConcoursSuivi {...suivi} aujourdHui={aujourdHui} ouvert={ouvrir?.dossier} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Téléverse une image depuis l'ordinateur (route API : le corps d'une action serveur est limité à 1 Mo). */
async function televerserImage(id: string, fichier: File, type: string, page: string): Promise<{ ok: boolean; error?: string }> {
  if (fichier.size > 3 * 1024 * 1024) return { ok: false, error: 'Image de plus de 3 Mo.' }
  const corps = new FormData()
  corps.set('fichier', fichier)
  corps.set('type', type)
  corps.set('page', page)
  try {
    const res = await fetch(`/api/admin/concours/${id}/image`, { method: 'POST', body: corps })
    const r = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    return r?.ok ? { ok: true } : { ok: false, error: r?.error ?? 'Téléversement impossible.' }
  } catch {
    return { ok: false, error: 'Téléversement impossible.' }
  }
}

function useAction() {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const lancer = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    demarrer(async () => {
      setErreur(null)
      const r = await fn()
      if (!r.ok) setErreur(r.error ?? 'Erreur')
      router.refresh()
    })
  return { enCours, erreur, lancer }
}

function Fiches({
  fiches,
  contacts,
  alertes,
  aujourdHui,
  ouverte,
}: {
  fiches: ConcoursAdmin[]
  contacts: Record<string, string>
  alertes: Record<string, CompteAlertes>
  aujourdHui: string
  ouverte?: string
}) {
  const [zone, setZone] = useState<Zone | ''>('')
  const [vue, setVue] = useState<'toutes' | 'brouillons' | 'publiees'>('toutes')
  const [edition, setEdition] = useState<string | null>(ouverte ?? null)
  const [creation, setCreation] = useState(false)
  const { enCours, erreur, lancer } = useAction()

  const liste = useMemo(
    () =>
      trierCalendrier(fiches, aujourdHui).filter(
        (f) => (!zone || f.zone === zone) && (vue === 'toutes' || (vue === 'brouillons' ? !f.publie : f.publie)),
      ),
    [fiches, zone, vue, aujourdHui],
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <select value={zone} onChange={(e) => setZone(e.target.value as Zone | '')} className="rounded-md border px-2 py-1.5">
          <option value="">Toutes les zones</option>
          {ZONES.map((z) => (
            <option key={z} value={z}>
              {LIBELLES_ZONES[z]}
            </option>
          ))}
        </select>
        <select value={vue} onChange={(e) => setVue(e.target.value as typeof vue)} className="rounded-md border px-2 py-1.5">
          <option value="toutes">Publiées et brouillons</option>
          <option value="brouillons">Brouillons à relire</option>
          <option value="publiees">Publiées</option>
        </select>
        <button
          type="button"
          aria-expanded={creation}
          onClick={() => setCreation(!creation)}
          className="ml-auto inline-flex items-center gap-1 rounded-md border px-3 py-1.5 font-semibold hover:bg-gray-50"
        >
          <Plus className="h-4 w-4" aria-hidden /> Nouvelle fiche
        </button>
        {erreur && <span role="alert" className="text-red-600">{erreur}</span>}
      </div>
      {creation && (
        <Creation
          enCours={enCours}
          onCreer={(n) =>
            lancer(async () => {
              const r = await creerConcours(n)
              if (r.ok && r.id) {
                setCreation(false)
                setZone('')
                setVue('brouillons')
                setEdition(r.id)
              }
              return r
            })
          }
        />
      )}
      {liste.length === 0 && <p className="rounded-lg border bg-white p-6 text-center text-sm text-gray-500">Aucune fiche.</p>}
      <div className="space-y-2">
        {liste.map((f) => {
          const e = prochaineEcheance(f, aujourdHui)
          return (
            <div key={f.id} id={`fiche-${f.id}`} className="scroll-mt-20 rounded-xl border bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <VignetteConcours c={f} taille="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <BadgeZone zone={f.zone} />
                    <BadgeStatut statut={statutAffiche(f, aujourdHui)} />
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-600">{f.priorite}</span>
                    {f.source === 'agent' && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                        <Bot className="h-3 w-3" /> Cléo {f.ref_agent}
                      </span>
                    )}
                    {f.fiabilite === 'secondaire' && (
                      <span className="text-[11px] font-semibold text-amber-700">source non officielle</span>
                    )}
                  </div>
                  <p className="mt-1.5 font-semibold text-gray-900">
                    {f.publie ? (
                      <Link href={`/concours/${f.slug}`} target="_blank" className="hover:text-[#a84d16]">
                        {f.intitule}
                      </Link>
                    ) : (
                      f.intitule
                    )}
                  </p>
                  <p className="text-xs text-gray-500">
                    {f.organisme}
                    {e.date ? ` · prochaine échéance ${dateLongue(e.date)} (J-${e.jours})` : f.dates_note ? ` · ${f.dates_note}` : ''}
                    {f.inscriptions ? ` · ${f.inscriptions} demande${f.inscriptions > 1 ? 's' : ''}` : ''}
                    {inscriptionSeule(f)
                      ? ` · aide à l’inscription seule, ${PRIX_INSCRIPTION_SEULE.toLocaleString('fr-FR')} FCFA TTC`
                      : f.prepa_prix_fcfa !== null ? ` · prépa ${f.prepa_prix_fcfa.toLocaleString('fr-FR')} FCFA TTC` : ' · prix non fixé'}
                  </p>
                  {alertes[f.id] && (
                    <p className="mt-1 text-xs font-semibold text-[#0b7a55]">
                      {alertes[f.id]!.attente} à prévenir sur WhatsApp quand la date est publiée
                      {alertes[f.id]!.echecs > 0 && (
                        <button
                          type="button"
                          disabled={enCours}
                          onClick={() => lancer(() => relancerAlertes(f.id))}
                          className="ml-2 text-red-700 underline underline-offset-2"
                        >
                          {alertes[f.id]!.echecs} non envoyé{alertes[f.id]!.echecs > 1 ? 's' : ''} : relancer
                        </button>
                      )}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-2">
                    <Switch checked={f.publie} disabled={enCours} onCheckedChange={(v) => lancer(() => publierConcours(f.id, v))} />
                    Publiée
                  </label>
                  <label className="flex items-center gap-2" title="Sur l’accueil : passe devant les autres fiches sans date (les fiches datées suivent l’ordre des dates)">
                    <Switch checked={f.mis_en_avant} disabled={enCours} onCheckedChange={(v) => lancer(() => mettreEnAvant(f.id, v))} />
                    <Star className="h-3.5 w-3.5 text-amber-500" /> Accueil
                  </label>
                  <button
                    type="button"
                    onClick={() => setEdition(edition === f.id ? null : f.id)}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-gray-50"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Modifier
                  </button>
                </div>
              </div>
              {edition === f.id && (
                <ImageEdition
                  f={f}
                  enCours={enCours}
                  onAttacher={(url, type, page) => lancer(() => attacherImage(f.id, url, type, page))}
                  onRetirer={() => lancer(() => retirerImage(f.id))}
                  onTeleverser={(fichier, type, page) => lancer(() => televerserImage(f.id, fichier, type, page))}
                />
              )}
              {edition === f.id && (
                <Contacts valeur={contacts[f.id] ?? ''} enCours={enCours} onEnregistrer={(v) => lancer(() => enregistrerContacts(f.id, v))} />
              )}
              {edition === f.id && (
                <Edition
                  f={f}
                  enCours={enCours}
                  onVideoPourToutes={(url) => lancer(() => videoPourToutes(url))}
                  onValider={(c) =>
                    lancer(async () => {
                      const r = await modifierConcours(f.id, c)
                      if (r.ok) setEdition(null)
                      return r
                    })
                  }
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Edition({
  f,
  enCours,
  onValider,
  onVideoPourToutes,
}: {
  f: ConcoursAdmin
  enCours: boolean
  onValider: (c: ChampsModifiables) => void
  onVideoPourToutes: (url: string) => void
}) {
  const [c, setC] = useState<ChampsModifiables>({
    offre: f.offre,
    statut: f.statut,
    date_ouverture: f.date_ouverture,
    date_limite: f.date_limite,
    date_epreuve: f.date_epreuve,
    dates_note: f.dates_note,
    prepa_titre: f.prepa_titre,
    prepa_prix_fcfa: f.prepa_prix_fcfa,
    prepa_video_url: f.prepa_video_url,
    notes_internes: f.notes_internes,
  })
  const champ = 'mt-1 w-full rounded-md border px-2 py-1.5 text-sm'
  const date = (k: 'date_ouverture' | 'date_limite' | 'date_epreuve', label: string) => (
    <label className="text-xs text-gray-600">
      {label}
      <input type="date" value={c[k] ?? ''} onChange={(e) => setC({ ...c, [k]: e.target.value || null })} className={champ} />
    </label>
  )
  return (
    <form
      className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        onValider(c)
      }}
    >
      <label className="text-xs text-gray-600 sm:col-span-3">
        Ce que Studia propose sur cette fiche
        <select value={c.offre ?? 'preparation'} onChange={(e) => setC({ ...c, offre: e.target.value as Offre })} className={champ}>
          {OFFRES.map((o) => (
            <option key={o} value={o}>
              {LIBELLES_OFFRES[o]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-600">
        Statut
        <select
          value={c.statut}
          onChange={(e) =>
            setC({
              ...c,
              statut: e.target.value as ChampsModifiables['statut'],
            })
          }
          className={champ}
        >
          {STATUTS.map((s) => (
            <option key={s} value={s}>
              {LIBELLES_STATUTS[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-600 sm:col-span-2">
        Note sur les dates (affichée)
        <input value={c.dates_note ?? ''} onChange={(e) => setC({ ...c, dates_note: e.target.value })} className={champ} />
      </label>
      {date('date_ouverture', 'Ouverture')}
      {date('date_limite', 'Clôture')}
      {date('date_epreuve', 'Épreuve')}
      {!inscriptionSeule(c) && (<>
      <label className="text-xs text-gray-600 sm:col-span-2">
        Titre de la préparation
        <input value={c.prepa_titre ?? ''} onChange={(e) => setC({ ...c, prepa_titre: e.target.value })} className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Prix de la prépa (FCFA TTC, vide = non affiché)
        <input
          type="number"
          min={0}
          step={500}
          value={c.prepa_prix_fcfa ?? ''}
          onChange={(e) =>
            setC({
              ...c,
              prepa_prix_fcfa: e.target.value === '' ? null : Math.round(Number(e.target.value)),
            })
          }
          className={champ}
        />
      </label>
      </>)}
      <label className="text-xs text-gray-600 sm:col-span-2">
        Vidéo de présentation 16:9 (YouTube, Vimeo ou .mp4)
        <input
          value={c.prepa_video_url ?? ''}
          onChange={(e) => setC({ ...c, prepa_video_url: e.target.value })}
          placeholder="https://…"
          className={champ}
        />
      </label>
      <div className="flex items-end text-xs">
        <button
          type="button"
          disabled={enCours || !c.prepa_video_url?.trim()}
          onClick={() => onVideoPourToutes(c.prepa_video_url ?? '')}
          className="rounded-md border px-3 py-2 font-semibold hover:bg-gray-50 disabled:opacity-50"
        >
          Mettre cette vidéo sur toutes les fiches
        </button>
      </div>
      <label className="text-xs text-gray-600 sm:col-span-3">
        Notes internes
        <textarea
          rows={2}
          value={c.notes_internes ?? ''}
          onChange={(e) => setC({ ...c, notes_internes: e.target.value })}
          className={champ}
        />
      </label>
      <div className="sm:col-span-3">
        <button
          type="submit"
          disabled={enCours}
          className="rounded-md bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e] disabled:opacity-50"
        >
          Enregistrer
        </button>
      </div>
    </form>
  )
}

const FICHE_VIDE: NouvelleFiche = {
  intitule: '',
  organisme: '',
  famille: 'concours_ecole',
  zone: 'afrique_centrale',
  offre: 'preparation',
  date_limite: '',
  url_officielle: '',
  resume: '',
  conditions: '',
  pieces: '',
}

/** Nouvelle fiche, créée en brouillon. Le choix « aide à l'inscription seulement » évite de produire une préparation. */
function Creation({ enCours, onCreer }: { enCours: boolean; onCreer: (n: NouvelleFiche) => void }) {
  const [n, setN] = useState<NouvelleFiche>(FICHE_VIDE)
  const champ = 'mt-1 w-full rounded-md border px-2 py-1.5 text-sm'
  const maj = (k: keyof NouvelleFiche) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setN({ ...n, [k]: e.target.value } as NouvelleFiche)
  return (
    <form
      className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        onCreer(n)
      }}
    >
      <label className="text-xs text-gray-600">
        Nom du concours, de la bourse ou du stage
        <input required minLength={3} maxLength={200} value={n.intitule} onChange={maj('intitule')} className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Organisme
        <input required minLength={2} maxLength={200} value={n.organisme} onChange={maj('organisme')} className={champ} />
      </label>
      <label className="text-xs text-gray-600 sm:col-span-2">
        Ce que Studia propose sur cette fiche
        <select value={n.offre} onChange={maj('offre')} className={champ}>
          {OFFRES.map((o) => (
            <option key={o} value={o}>
              {LIBELLES_OFFRES[o]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-600">
        Type
        <select value={n.famille} onChange={maj('famille')} className={champ}>
          {FAMILLES.map((x) => (
            <option key={x} value={x}>
              {LIBELLES_FAMILLES[x]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-600">
        Zone
        <select value={n.zone} onChange={maj('zone')} className={champ}>
          {ZONES.map((z) => (
            <option key={z} value={z}>
              {LIBELLES_ZONES[z]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-gray-600">
        Clôture des inscriptions (vide si inconnue)
        <input type="date" value={n.date_limite} onChange={maj('date_limite')} className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Page officielle
        <input type="url" value={n.url_officielle} onChange={maj('url_officielle')} placeholder="https://…" className={champ} />
      </label>
      <label className="text-xs text-gray-600 sm:col-span-2">
        Résumé
        <textarea rows={2} maxLength={600} value={n.resume ?? ''} onChange={maj('resume')} className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Conditions
        <textarea rows={4} maxLength={800} value={n.conditions ?? ''} onChange={maj('conditions')} className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Pièces à réunir (une par ligne)
        <textarea rows={4} value={n.pieces} onChange={maj('pieces')} className={champ} />
      </label>
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={enCours}
          className="rounded-md bg-[#e97e42] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e] disabled:opacity-50"
        >
          Créer le brouillon
        </button>
      </div>
    </form>
  )
}

/** Contacts des centres d'examen et des organisateurs. Enregistrés à part : ils ne partent jamais sur le site. */
function Contacts({ valeur, enCours, onEnregistrer }: { valeur: string; enCours: boolean; onEnregistrer: (v: string) => void }) {
  const [texte, setTexte] = useState(valeur)
  return (
    <form
      className="mt-4 space-y-2 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault()
        onEnregistrer(texte)
      }}
    >
      <label className="block text-xs text-gray-600">
        Contacts des centres d’examen (admin seulement, jamais affichés sur le site)
        <textarea
          rows={texte ? 12 : 3}
          maxLength={10000}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          className="mt-1 w-full rounded-md border px-2 py-1.5 text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={enCours || texte === valeur}
        className="rounded-md border px-3 py-2 text-xs font-semibold hover:bg-gray-50 disabled:opacity-50"
      >
        Enregistrer les contacts
      </button>
    </form>
  )
}

function ImageEdition({
  f,
  enCours,
  onAttacher,
  onRetirer,
  onTeleverser,
}: {
  f: ConcoursAdmin
  enCours: boolean
  onAttacher: (url: string, type: string, page: string) => void
  onRetirer: () => void
  onTeleverser: (fichier: File, type: string, page: string) => void
}) {
  const [url, setUrl] = useState('')
  const fichierRef = useRef<HTMLInputElement>(null)
  const [type, setType] = useState<'affiche' | 'logo'>(f.image_type ?? 'affiche')
  const [page, setPage] = useState(f.image_page ?? '')
  const champ = 'mt-1 w-full rounded-md border px-2 py-1.5 text-sm'
  return (
    <form
      className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-[auto_1fr_auto_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        if (url.trim()) onAttacher(url.trim(), type, page)
      }}
    >
      <VignetteConcours c={f} taille="md" />
      <label className="text-xs text-gray-600">
        <span className="inline-flex items-center gap-1">
          <ImageIcon className="h-3.5 w-3.5" /> Image : URL, ou téléversez un fichier (JPEG, PNG ou WebP, 3 Mo max)
        </span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={champ} />
      </label>
      <label className="text-xs text-gray-600">
        Type
        <select value={type} onChange={(e) => setType(e.target.value as 'affiche' | 'logo')} className={champ}>
          <option value="affiche">Affiche du concours</option>
          <option value="logo">Logo de l’institution</option>
        </select>
      </label>
      <label className="text-xs text-gray-600">
        Page officielle où elle a été trouvée
        <input value={page} onChange={(e) => setPage(e.target.value)} placeholder="https://…" className={champ} />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={enCours || !url.trim()}
          className="rounded-md border px-3 py-2 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
        >
          Importer
        </button>
        <input
          ref={fichierRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const fichier = e.target.files?.[0]
            if (fichier) onTeleverser(fichier, type, page)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          disabled={enCours}
          onClick={() => fichierRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-md bg-[#e97e42] px-3 py-2 text-sm font-semibold text-white hover:bg-[#d56a2e] disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden /> Téléverser
        </button>
        {f.image_url && (
          <button
            type="button"
            disabled={enCours}
            onClick={onRetirer}
            className="rounded-md px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            Retirer
          </button>
        )}
      </div>
    </form>
  )
}

function Demandes({ demandes, suivies }: { demandes: InscriptionConcours[]; suivies: Set<string> }) {
  const [filtre, setFiltre] = useState<StatutInscription | ''>('')
  const { enCours, erreur, lancer } = useAction()
  const [notes, setNotes] = useState<Record<string, string>>({})
  const liste = demandes.filter((d) => !filtre || d.statut === filtre)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-sm">
        <select
          value={filtre}
          onChange={(e) => setFiltre(e.target.value as StatutInscription | '')}
          className="rounded-md border px-2 py-1.5"
        >
          <option value="">Tous les statuts</option>
          {STATUTS_INSCRIPTION.map((s) => (
            <option key={s} value={s}>
              {LIBELLES_STATUTS_INSCRIPTION[s]}
            </option>
          ))}
        </select>
        {erreur && <span className="text-red-600">{erreur}</span>}
      </div>
      {liste.length === 0 && <p className="rounded-lg border bg-white p-6 text-center text-sm text-gray-500">Aucune demande.</p>}
      {liste.map((d) => (
        <div key={d.id} id={`demande-${d.id}`} className="scroll-mt-20 rounded-xl border bg-white p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-gray-900">
                {d.nom}{' '}
                <a
                  href={`https://wa.me/${d.telephone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-normal text-emerald-700 hover:underline"
                >
                  {d.telephone}
                </a>
                {d.email && <span className="font-normal text-gray-500"> · {d.email}</span>}
              </p>
              <p className="text-xs text-gray-500">
                {new Date(d.created_at).toLocaleString('fr-FR', {
                  timeZone: 'Africa/Libreville',
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}{' '}
                ·{' '}
                <Link href={`/concours/${d.concours_slug}`} target="_blank" className="hover:text-[#a84d16]">
                  {d.concours_intitule}
                </Link>
              </p>
              <p className="mt-1 text-gray-700">
                {LIBELLES_BESOINS[d.besoin]}
                {d.parcours && d.parcours in PARCOURS ? ` · ${PARCOURS[d.parcours as Parcours].titre}` : ''}
                {d.prix_fcfa !== null ? ` · ${d.prix_fcfa.toLocaleString('fr-FR')} FCFA TTC` : ''}
                {d.pays ? ` · ${d.pays}` : ''}
                {d.niveau ? ` · ${d.niveau}` : ''}
              </p>
              {d.message && <p className="mt-1 italic text-gray-600">« {d.message} »</p>}
            </div>
            <select
              value={d.statut}
              disabled={enCours}
              onChange={(e) => lancer(() => suivreDemande(d.id, e.target.value as StatutInscription, notes[d.id] ?? d.notes))}
              className="rounded-md border px-2 py-1.5"
            >
              {STATUTS_INSCRIPTION.map((s) => (
                <option key={s} value={s}>
                  {LIBELLES_STATUTS_INSCRIPTION[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex gap-2">
            <input
              placeholder="Notes de suivi (pièces reçues, paiement, date d’inscription…)"
              value={notes[d.id] ?? d.notes ?? ''}
              onChange={(e) => setNotes({ ...notes, [d.id]: e.target.value })}
              className="flex-1 rounded-md border px-2 py-1.5"
            />
            <button
              type="button"
              disabled={enCours}
              onClick={() => lancer(() => suivreDemande(d.id, d.statut, notes[d.id] ?? d.notes))}
              className="rounded-md border px-3 py-1.5 hover:bg-gray-50"
            >
              Enregistrer
            </button>
            {!suivies.has(d.id) && d.statut !== 'abandon' && (
              <button type="button" disabled={enCours} onClick={() => lancer(() => ouvrirSuivi(d.id))} className="rounded-md border px-3 py-1.5 hover:bg-gray-50">
                Ouvrir le suivi
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
