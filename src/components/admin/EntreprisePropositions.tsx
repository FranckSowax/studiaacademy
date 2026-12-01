'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Plus, RotateCcw, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SEUIL_A_RENFORCER, SEUIL_MAITRISE, type AnalyseEntreprise, type ThemeAgrege } from '@/lib/entreprise/analyse'
import { ajouterProposition, deciderProposition, lancerAnalyse, lierFormation } from '@/lib/entreprise/proposition-actions'
import {
  estACreer, estFormationEnLigne, REF_FORMATION, type AnalyseConservee, type FormationLiable, type Proposition, type StatutProposition,
} from '@/lib/entreprise/propositions'
import { phraseResultats } from '@/lib/entreprise/sondage'
import type { EtatFormation } from '@/lib/entreprise/sondage-acces'
import { getPrestation } from '@/lib/entreprise/tarifs'
import { jourHeure } from '@/lib/studia-live/suivi-regles'

const SELECT = 'h-9 w-full rounded-xl border border-input bg-white px-3 text-sm'
type Info = { ok: boolean; texte: string } | null

function Themes({ titre, themes, couleur, vide }: { titre: string; themes: ThemeAgrege[]; couleur: string; vide: string }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium text-gray-900">{titre}</h3>
      {themes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vide}</p>
      ) : (
        <ul className="space-y-2">
          {themes.slice(0, 6).map((t) => (
            <li key={t.titre} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-gray-800">{t.titre}</span>
                <span className="flex-shrink-0 tabular-nums text-gray-900">{Math.round(t.taux)} %</span>
              </div>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100">
                <span className={`block h-full rounded-full ${couleur}`} style={{ width: `${Math.max(2, Math.min(100, t.taux))}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Analyse des sessions passées et formations proposées à l'entreprise :
 * lancer l'analyse (par règles), retenir ou écarter chaque proposition,
 * en ajouter une à la main, relier la formation sur mesure une fois créée.
 */
export function EntreprisePropositions({
  entrepriseId,
  analyse,
  propositions,
  formations,
  erreur,
  synthese,
  etats = {},
}: {
  entrepriseId: string
  /** Décision de la direction et sondage des équipes, par identifiant de proposition. */
  etats?: Record<string, EtatFormation>
  /** Dernière analyse lancée (par IA, ou par règles en repli) ; null si aucune. */
  synthese: AnalyseConservee | null
  analyse: AnalyseEntreprise
  propositions: Proposition[]
  formations: FormationLiable[]
  /** Message à afficher si les propositions n'ont pas pu être lues. */
  erreur: string | null
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [occupe, setOccupe] = useState<string | null>(null)
  const [info, setInfo] = useState<Info>(erreur ? { ok: false, texte: erreur } : null)
  const [ajout, setAjout] = useState(false)
  // `choix` : '' (sur mesure), une référence F1…F8, ou `formation:<uuid>` (formation en ligne).
  const [form, setForm] = useState({ choix: '', titre: '', justification: '' })
  const [erreurAjout, setErreurAjout] = useState<string | null>(null)

  const titresFormations = new Map(formations.map((f) => [f.id, f]))
  const dejaAuCatalogue = new Set(propositions.map((p) => p.catalogue_ref).filter(Boolean))
  const aCreer = propositions.filter(estACreer).length

  const lancer = (cle: string, tache: () => Promise<void>) => {
    setOccupe(cle)
    demarrer(async () => {
      await tache()
      setOccupe(null)
    })
  }

  const analyser = () =>
    lancer('analyse', async () => {
      const r = await lancerAnalyse(entrepriseId)
      if (!r.ok) return setInfo({ ok: false, texte: r.error })
      const s = (n: number) => (n > 1 ? 's' : '')
      const bilan =
        (r.ajoutees === 0 && r.mises_a_jour === 0
          ? 'aucune nouvelle proposition'
          : `${r.ajoutees} nouvelle${s(r.ajoutees)} proposition${s(r.ajoutees)}, ${r.mises_a_jour} mise${s(r.mises_a_jour)} à jour`) +
        (r.retirees > 0 ? `, ${r.retirees} ancienne${s(r.retirees)} suggestion${s(r.retirees)} retirée${s(r.retirees)}` : '')
      setInfo(
        r.origine === 'ia'
          ? { ok: true, texte: `Analyse par IA de ${r.sessions} session${s(r.sessions)} : ${bilan}.` }
          : {
              ok: false,
              texte: `Le modèle d’IA n’a pas répondu correctement : analyse faite par règles sur ${r.sessions} session${s(r.sessions)} (${bilan}). Relancez pour réessayer avec l’IA.`,
            },
      )
      router.refresh()
    })

  const decider = (p: Proposition, statut: StatutProposition) =>
    lancer(p.id, async () => {
      const r = await deciderProposition(entrepriseId, p.id, statut)
      if (!r.ok) return setInfo({ ok: false, texte: r.error })
      if (statut === 'retenue' && p.type === 'sur_mesure' && !p.formation_id) {
        setInfo({
          ok: true,
          texte: r.equipePrevenue
            ? `« ${p.titre} » est à créer : l’équipe a été prévenue sur WhatsApp.`
            : `« ${p.titre} » est à créer : elle apparaît dans la file des formations sur mesure.`,
        })
      } else setInfo(null)
      router.refresh()
    })

  const lier = (p: Proposition, formationId: string) =>
    lancer(p.id, async () => {
      const r = await lierFormation(entrepriseId, p.id, formationId || null)
      setInfo(r.ok ? (formationId ? { ok: true, texte: `« ${p.titre} » est reliée à sa formation : elle n’est plus à créer.` } : null) : { ok: false, texte: r.error })
      if (r.ok) router.refresh()
    })

  const ajouter = () => {
    setErreurAjout(null)
    lancer('ajout', async () => {
      const enLigne = estFormationEnLigne(form.choix)
      const r = await ajouterProposition(entrepriseId, {
        formation_id: enLigne ? form.choix.slice(REF_FORMATION.length) : null,
        catalogue_ref: enLigne ? null : form.choix,
        titre: form.titre,
        justification: form.justification,
      })
      if (!r.ok) return setErreurAjout(r.error)
      setAjout(false)
      setForm({ choix: '', titre: '', justification: '' })
      router.refresh()
    })
  }

  return (
    <section className="rounded-2xl border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Analyse et formations proposées</h2>
          <p className="text-xs text-muted-foreground">
            {analyse.sessions_analysees} session{analyse.sessions_analysees > 1 ? 's' : ''} analysée{analyse.sessions_analysees > 1 ? 's' : ''}
            {analyse.sessions_sans_detail > 0 ? ` · ${analyse.sessions_sans_detail} sans détail reçu` : ''}
            {aCreer > 0 ? ` · ${aCreer} formation${aCreer > 1 ? 's' : ''} sur mesure à créer` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={enCours} onClick={() => { setErreurAjout(null); setAjout(true) }}>
            <Plus className="mr-2 h-4 w-4" />
            Ajouter une proposition
          </Button>
          <Button size="sm" disabled={enCours || analyse.sessions_analysees === 0} onClick={analyser}>
            {occupe === 'analyse' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
            Analyser les sessions
          </Button>
        </div>
      </div>

      {info && (
        <div role="status" className={`border-b px-4 py-3 text-sm ${info.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
          {info.texte}
        </div>
      )}

      {analyse.sessions_analysees === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Rattachez une session Studia Live clôturée pour lancer l’analyse. Vous pouvez déjà ajouter une proposition à la main.
        </p>
      ) : (
        <>
        {synthese && (
          <div className="space-y-3 border-b p-4">
            <p className="text-sm leading-relaxed text-gray-800">{synthese.synthese}</p>
            <div className="grid gap-4 md:grid-cols-2">
              {synthese.points_forts.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-medium text-gray-900">Points forts</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
                    {synthese.points_forts.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
              {synthese.axes_de_progres.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-medium text-gray-900">Axes de progrès</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
                    {synthese.axes_de_progres.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {synthese.origine === 'ia' ? `Analyse par IA (${synthese.modele ?? 'modèle inconnu'})` : 'Analyse par règles, sans IA'} du{' '}
              {jourHeure(synthese.created_at)}, sur {synthese.sessions} session{synthese.sessions > 1 ? 's' : ''}. À relire avant tout envoi.
            </p>
          </div>
        )}
        <div className="grid gap-6 border-b p-4 md:grid-cols-2">
          <Themes
            titre={`À renforcer (moins de ${SEUIL_A_RENFORCER} % de réussite)`}
            themes={analyse.themes_a_renforcer}
            couleur="bg-red-400"
            vide="Aucun thème sous le seuil."
          />
          <Themes
            titre={`Maîtrisés (${SEUIL_MAITRISE} % et plus)`}
            themes={analyse.themes_maitrises}
            couleur="bg-green-500"
            vide="Aucun thème au-dessus du seuil pour l’instant."
          />
        </div>
        </>
      )}

      {propositions.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          Aucune proposition enregistrée. Lancez l’analyse pour obtenir des formations adaptées.
        </p>
      ) : (
        <ul className="divide-y">
          {propositions.map((p) => {
            const aFaire = estACreer(p)
            const reliee = p.formation_id ? titresFormations.get(p.formation_id) : undefined
            return (
              <li key={p.id} className={`flex flex-wrap items-start gap-3 px-4 py-3 ${p.statut === 'ecartee' ? 'opacity-60' : ''}`}>
                {reliee?.cover && (
                  // eslint-disable-next-line @next/next/no-img-element -- couverture hébergée hors du domaine d'images configuré
                  <img src={reliee.cover} alt="" loading="lazy" className="h-16 w-28 flex-shrink-0 rounded-lg border object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${p.type === 'catalogue' ? 'bg-teal-50 text-teal-700' : 'bg-violet-50 text-violet-700'}`}>
                      {p.type !== 'catalogue'
                        ? 'Sur mesure'
                        : estFormationEnLigne(p.catalogue_ref)
                          ? 'Catalogue en ligne'
                          : `Catalogue ${p.catalogue_ref ?? ''}`.trim()}
                    </span>
                    <span className="font-medium text-gray-900">{p.titre}</span>
                    {p.statut === 'retenue' && !aFaire && (
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                        {p.type === 'sur_mesure' ? 'Disponible' : 'Retenue'}
                      </span>
                    )}
                    {aFaire && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">À créer</span>}
                    {p.statut === 'ecartee' && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">Écartée</span>}
                    {p.origine === 'manuelle' && <span className="text-xs text-gray-400">Ajoutée à la main</span>}
                    {p.origine === 'diagnostic' && <span className="text-xs text-gray-400">Issue du diagnostic IA</span>}
                  </p>
                  {p.justification && <p className="mt-1 text-sm text-gray-600">{p.justification}</p>}
                  {(etats[p.id]?.decision || etats[p.id]?.sondage) && (
                    <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-medium">
                      {etats[p.id]?.decision === 'retenue' && (
                        <span className="rounded-full bg-green-600 px-2 py-0.5 text-white">Retenue par la direction</span>
                      )}
                      {etats[p.id]?.decision === 'ecartee' && (
                        <span className="rounded-full bg-gray-600 px-2 py-0.5 text-white">Écartée par la direction</span>
                      )}
                      {etats[p.id]?.decidee_le && <span className="font-normal text-gray-500">le {jourHeure(etats[p.id].decidee_le)}</span>}
                      {etats[p.id]?.sondage && (
                        <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[#a84d16]">
                          Sondage des équipes : {phraseResultats(etats[p.id].resultats).toLowerCase()}
                        </span>
                      )}
                    </p>
                  )}
                  {p.details && (
                    <div className="mt-1.5 text-xs text-gray-500">
                      {[p.details.format ? getPrestation(p.details.format)?.libelle : null, p.details.public].filter(Boolean).length > 0 && (
                        <p>{[p.details.format ? getPrestation(p.details.format)?.libelle : null, p.details.public].filter(Boolean).join(' · ')}</p>
                      )}
                      {p.details.objectifs.length > 0 && (
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {p.details.objectifs.map((o) => (
                            <li key={o}>{o}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {p.type === 'sur_mesure' && p.statut === 'retenue' && (
                    <label className="mt-2 flex max-w-md flex-wrap items-center gap-2 text-xs text-gray-500">
                      Formation créée
                      <select
                        className={`${SELECT} flex-1`}
                        value={p.formation_id ?? ''}
                        disabled={enCours}
                        onChange={(e) => lier(p, e.target.value)}
                        aria-label={`Formation reliée à ${p.titre}`}
                      >
                        <option value="">Pas encore créée</option>
                        {p.formation_id && !reliee && <option value={p.formation_id}>Formation reliée</option>}
                        {formations.map((f) => (
                          <option key={f.id} value={f.id}>{f.titre}{f.publiee ? '' : ' (brouillon)'}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="flex gap-1">
                  {occupe === p.id && <Loader2 className="mt-2 h-4 w-4 animate-spin text-gray-400" />}
                  {p.statut !== 'retenue' && (
                    <Button variant="outline" size="sm" disabled={enCours} onClick={() => decider(p, 'retenue')}>
                      <Check className="mr-1.5 h-4 w-4" />
                      Retenir
                    </Button>
                  )}
                  {p.statut === 'proposee' && (
                    <Button variant="ghost" size="sm" disabled={enCours} onClick={() => decider(p, 'ecartee')}>
                      <X className="mr-1.5 h-4 w-4" />
                      Écarter
                    </Button>
                  )}
                  {p.statut !== 'proposee' && (
                    <Button variant="ghost" size="sm" disabled={enCours} onClick={() => decider(p, 'proposee')} aria-label={`Remettre ${p.titre} en attente`}>
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        L’analyse envoie à un modèle d’IA (via OpenRouter) les résultats et les réponses des sessions sans prénom, e-mail ni téléphone, avec
        le secteur de l’entreprise mais pas son nom. Sans réponse du modèle, une analyse par règles prend le relais.
      </p>

      <Dialog open={ajout} onOpenChange={(o) => !enCours && setAjout(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter une proposition</DialogTitle>
            <DialogDescription>
              Choisissez une formation du catalogue (celles qui portent un code Studia Live), ou décrivez un besoin sur mesure.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="prop-catalogue">Formation du catalogue</Label>
              <select
                id="prop-catalogue"
                className={SELECT}
                value={form.choix}
                onChange={(e) => setForm((f) => ({ ...f, choix: e.target.value }))}
              >
                <option value="">Aucune : formation sur mesure</option>
                <optgroup label="Formations Studia Live">
                  {formations
                    .filter((f) => f.publiee && f.studia_live && !dejaAuCatalogue.has(`${REF_FORMATION}${f.id}`))
                    .map((f) => (
                      <option key={f.id} value={`${REF_FORMATION}${f.id}`}>{f.titre}</option>
                    ))}
                </optgroup>
              </select>
            </div>
            {form.choix === '' && (
              <div className="space-y-1.5">
                <Label htmlFor="prop-titre">Titre de la formation sur mesure</Label>
                <Input
                  id="prop-titre"
                  maxLength={200}
                  placeholder="Copilot pour la logistique"
                  value={form.titre}
                  onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="prop-pourquoi">Pourquoi cette formation</Label>
              <Textarea
                id="prop-pourquoi"
                rows={3}
                maxLength={1000}
                value={form.justification}
                onChange={(e) => setForm((f) => ({ ...f, justification: e.target.value }))}
              />
            </div>
          </div>
          {erreurAjout && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erreurAjout}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={enCours} onClick={() => setAjout(false)}>Annuler</Button>
            <Button disabled={enCours || (form.choix === '' && form.titre.trim() === '')} onClick={ajouter}>
              {occupe === 'ajout' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Ajouter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
