'use client'

import { useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Copy, Eye, Link2, Link2Off, Loader2, Plus, Trash2 } from 'lucide-react'
import { EntrepriseProgres } from '@/components/admin/EntrepriseProgres'
import { EntrepriseRelance } from '@/components/admin/EntrepriseRelance'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SessionEntreprise } from '@/lib/entreprise/dossier-regles'
import type { SuiviRelance } from '@/lib/entreprise/relance-acces'
import type { SuiviAdmin } from '@/lib/entreprise/suivi-acces'
import type { EspaceAdmin } from '@/lib/entreprise/ressources-acces'
import {
  creerEspace, deplacerRessource, genererLienPartage, modifierEspace, publierEspace, revoquerLienPartage, supprimerRessource,
} from '@/lib/entreprise/ressources-actions'
import { envoyerRessources, messageBilan, refusEnvoiGroupe } from '@/lib/entreprise/ressources-envoi'
import { GROUPES, grouperRessources, LIBELLE_GROUPE } from '@/lib/entreprise/ressources-regles'

type Info = { ok: boolean; texte: string } | null

/** Section « Ressources et suivi » : un espace de ressources par session rattachée. */
export function EntrepriseRessources({
  entrepriseId, sessions, espaces, erreur, suivis, progres,
}: {
  entrepriseId: string
  sessions: SessionEntreprise[]
  espaces: EspaceAdmin[]
  erreur: string | null
  suivis: Record<string, SuiviRelance>
  progres: Record<string, SuiviAdmin>
}) {
  return (
    <section className="rounded-2xl border bg-white">
      <div className="border-b p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Ressources et suivi</h2>
        <p className="text-xs text-muted-foreground">
          La suite de la formation, en trois étapes : publier la page des participants, les inviter, suivre leurs progrès.
        </p>
      </div>
      {erreur && <p className="p-4 text-sm text-red-700">{erreur}</p>}
      {!erreur && sessions.length === 0 && <p className="p-4 text-sm text-gray-600">Rattachez d’abord une session à l’entreprise.</p>}
      <div className="divide-y">
        {sessions.map((s) => {
          const espace = espaces.find((e) => e.company_session_id === s.lien_id) ?? null
          return <EspaceDeSession
            key={s.lien_id}
            entrepriseId={entrepriseId}
            session={s}
            espace={espace}
            suivi={espace ? (suivis[espace.id] ?? null) : null}
            progres={espace ? (progres[espace.id] ?? null) : null}
          />
        })}
      </div>
    </section>
  )
}

function EspaceDeSession({
  entrepriseId, session, espace, suivi, progres,
}: {
  entrepriseId: string
  session: SessionEntreprise
  espace: EspaceAdmin | null
  suivi: SuiviRelance | null
  progres: SuiviAdmin | null
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [info, setInfo] = useState<Info>(null)
  const [lien, setLien] = useState<string | null>(null)
  const [titre, setTitre] = useState(espace?.titre ?? session.titre)
  const [introduction, setIntroduction] = useState(espace?.introduction ?? '')
  const [envoi, setEnvoi] = useState(false)

  const lancer = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, succes: string) =>
    demarrer(async () => {
      const r = await action()
      setInfo(r.ok ? { ok: true, texte: succes } : { ok: false, texte: r.error })
      if (r.ok) router.refresh()
    })

  if (!espace) {
    return (
      <div className="flex flex-wrap items-center gap-3 p-4">
        <p className="min-w-0 flex-1 text-sm text-gray-800">{session.titre}</p>
        <Button size="sm" disabled={enCours} onClick={() => lancer(() => creerEspace(entrepriseId, session.lien_id, { titre: session.titre }), 'Espace créé.')}>
          <Plus className="mr-2 h-4 w-4" />
          Créer l’espace de ressources
        </Button>
        {info && !info.ok && <p className="w-full text-sm text-red-700">{info.texte}</p>}
      </div>
    )
  }

  const creerLien = () =>
    demarrer(async () => {
      const r = await genererLienPartage(entrepriseId, espace.id)
      if (!r.ok) return setInfo({ ok: false, texte: r.error })
      setLien(`${window.location.origin}/ressources/${r.jeton}`)
      setInfo({ ok: true, texte: 'Nouveau lien généré. Copiez-le maintenant : il ne sera plus affiché. L’ancien lien ne fonctionne plus.' })
      router.refresh()
    })

  // Le presse-papiers peut être refusé (permission, contexte non sécurisé) : on le dit au lieu d'échouer en silence.
  const copierLien = async (texte: string) => {
    try {
      await navigator.clipboard.writeText(texte)
      setInfo({ ok: true, texte: 'Lien copié.' })
    } catch {
      setInfo({ ok: false, texte: 'Copie impossible : sélectionnez le lien à la main.' })
    }
  }

  // Un fichier par requête (voir ressources-envoi) : le message final cumule les ajouts et les erreurs.
  const ajouter = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formulaire = e.currentTarget
    const donnees = new FormData(formulaire)
    const champ = (nom: string) => String(donnees.get(nom) ?? '')
    const saisie = { groupe: champ('groupe'), titre: champ('titre'), texte: champ('texte'), demandes: champ('demandes') }
    const fichiers = donnees.getAll('fichiers').filter((f): f is File => f instanceof File && f.size > 0)
    const refus = refusEnvoiGroupe(saisie, fichiers.length)
    if (refus) return setInfo({ ok: false, texte: refus })
    setEnvoi(true)
    setInfo(null)
    try {
      const bilan = await envoyerRessources({ url: `/api/admin/entreprise/${entrepriseId}/ressources`, espaceId: espace.id, saisie, fichiers })
      setInfo(messageBilan(bilan))
      if (bilan.ajoutees > 0) {
        // Même en cas d'échec partiel : renvoyer le formulaire tel quel dupliquerait les fichiers déjà ajoutés.
        formulaire.reset()
        router.refresh()
      }
    } catch {
      setInfo({ ok: false, texte: 'Envoi impossible. Vérifiez la connexion et réessayez.' })
    } finally {
      setEnvoi(false)
    }
  }

  const occupe = enCours || envoi
  const groupes = grouperRessources(espace.ressources)
  const total = espace.ressources.length
  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 font-semibold text-gray-900">{session.titre}</p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${espace.publie ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
          {espace.publie ? 'Publié' : 'Non publié'}
        </span>
      </div>

      {info && (
        <div role="status" className={`rounded-xl border p-3 text-sm ${info.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {info.texte}
        </div>
      )}

      <div className="space-y-3 rounded-xl border p-3">
        <div>
          <p className="text-sm font-semibold text-gray-900">1. Relire et publier la page des participants</p>
          <p className="mt-1 text-sm text-gray-700">
            {total === 0
              ? 'La page est vide : ajoutez son contenu ci-dessous.'
              : `Elle contient : ${groupes.map((g) => `${g.libelle.toLowerCase()} (${g.ressources.length})`).join(', ')}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Aperçu admin : toujours disponible, même sans lien de partage et sans publication. */}
          <Button asChild size="sm" variant="outline">
            <Link href={`/admin/entreprise/${entrepriseId}/ressources/${espace.id}`}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Voir la page
            </Link>
          </Button>
          <Button
            size="sm"
            variant={espace.publie ? 'outline' : 'default'}
            disabled={occupe}
            onClick={() => lancer(() => publierEspace(entrepriseId, espace.id, !espace.publie), espace.publie ? 'Espace dépublié : les liens ne s’ouvrent plus.' : 'Espace publié.')}
          >
            {espace.publie ? 'Dépublier' : 'Publier'}
          </Button>
        </div>
        <details open={total === 0} className="rounded-lg border border-dashed">
          <summary className="cursor-pointer p-3 text-sm font-medium text-gray-800">Modifier le contenu (facultatif)</summary>
          <div className="space-y-4 border-t p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Input aria-label="Titre de l’espace" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={160} />
              <textarea
                aria-label="Introduction"
                value={introduction}
                onChange={(e) => setIntroduction(e.target.value)}
                maxLength={600}
                rows={2}
                placeholder="Deux ou trois lignes en tête de page (facultatif)"
                className="w-full rounded-md border px-3 py-2 text-sm"
              />
            </div>
            <Button size="sm" variant="outline" disabled={occupe} onClick={() => lancer(() => modifierEspace(entrepriseId, espace.id, { titre, introduction }), 'Titre et introduction enregistrés.')}>
              Enregistrer
            </Button>
          </div>

          {groupes.map((g) => (
            <div key={g.groupe}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{g.libelle} ({g.ressources.length})</h3>
              <ul className="divide-y rounded-xl border">
                {g.ressources.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-gray-800">
                      {r.titre}
                      <span className="ml-2 text-xs text-gray-500">
                        {[r.demandes.length > 0 && `${r.demandes.length} demande${r.demandes.length > 1 ? 's' : ''}`, r.fichier_nom].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Button size="icon" variant="ghost" aria-label={`Monter ${r.titre}`} disabled={occupe || i === 0} onClick={() => lancer(() => deplacerRessource(entrepriseId, espace.id, r.id, 'haut'), 'Ordre modifié.')}>
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Descendre ${r.titre}`} disabled={occupe || i === g.ressources.length - 1} onClick={() => lancer(() => deplacerRessource(entrepriseId, espace.id, r.id, 'bas'), 'Ordre modifié.')}>
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Supprimer ${r.titre}`}
                      disabled={occupe}
                      onClick={() => {
                        if (window.confirm(`Supprimer « ${r.titre} » ?`)) lancer(() => supprimerRessource(entrepriseId, espace.id, r.id), 'Ressource supprimée.')
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <form onSubmit={ajouter} className="space-y-2 rounded-xl border border-dashed p-3">
            <p className="text-sm font-semibold text-gray-900">Ajouter une ressource</p>
            <p className="rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-900">
              N’ajoutez jamais un document interne réel du client : uniquement des supports de formation et des documents fictifs.
            </p>
            <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
              <select name="groupe" aria-label="Rubrique" defaultValue="demandes" className="rounded-md border px-3 py-2 text-sm">
                {GROUPES.map((g) => (
                  <option key={g} value={g}>{LIBELLE_GROUPE[g]}</option>
                ))}
              </select>
              <Input name="titre" aria-label="Titre" placeholder="Titre (inutile si vous envoyez plusieurs fichiers)" maxLength={160} />
            </div>
            <textarea name="texte" aria-label="Texte" rows={2} maxLength={2000} placeholder="Consigne ou note (facultatif)" className="w-full rounded-md border px-3 py-2 text-sm" />
            <textarea name="demandes" aria-label="Demandes" rows={3} placeholder="Demandes à copier, une par ligne (facultatif)" className="w-full rounded-md border px-3 py-2 text-sm" />
            <input name="fichiers" type="file" multiple accept=".pdf,.txt,.csv,.xlsx,.docx" aria-label="Fichiers" className="block w-full text-sm" />
            <p className="text-xs text-gray-500">
              pdf, txt, csv, xlsx ou docx, 10 Mo au plus par fichier. Plusieurs fichiers : rubrique Documents uniquement, sans texte ni demandes ; une ressource par
              fichier, titrée par son nom.
            </p>
            <Button type="submit" size="sm" disabled={occupe}>
              {envoi ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Ajouter
            </Button>
          </form>
          </div>
        </details>
        <details className="rounded-lg border border-dashed">
          <summary className="cursor-pointer p-3 text-sm font-medium text-gray-800">Partager les ressources sans compte (facultatif)</summary>
          <div className="border-t p-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-gray-50 p-3 text-sm">
            <Link2 className="h-4 w-4 text-gray-500" />
            <span className="min-w-0 flex-1 text-gray-700">
              {lien ? <span className="break-all font-mono text-xs">{lien}</span> : espace.partage_actif ? 'Un lien de partage est actif.' : 'Aucun lien de partage.'}
            </span>
            {lien && (
              <Button size="sm" variant="outline" onClick={() => copierLien(lien)}>
                <Copy className="mr-2 h-4 w-4" />
                Copier
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={occupe} onClick={creerLien}>
              {espace.partage_actif ? 'Remplacer le lien' : 'Générer un lien'}
            </Button>
            {espace.partage_actif && (
              <Button size="sm" variant="outline" disabled={occupe} onClick={() => { setLien(null); lancer(() => revoquerLienPartage(entrepriseId, espace.id), 'Lien de partage révoqué.') }}>
                <Link2Off className="mr-2 h-4 w-4" />
                Révoquer
              </Button>
            )}
          </div>
          </div>
        </details>
      </div>

      {suivi && <EntrepriseRelance entrepriseId={entrepriseId} espaceId={espace.id} titre={espace.titre} publie={espace.publie} suivi={suivi} />}
      {progres && <EntrepriseProgres suivi={progres} />}
    </div>
  )
}
