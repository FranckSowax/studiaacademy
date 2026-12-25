'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BadgeCheck, Copy, ExternalLink, Loader2, Mail, MessageCircle, Send, UserMinus, UserX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  ajouterNote,
  annulerMessage,
  changerEtape,
  confirmerPoste,
  desinscrireContact,
  envoyerMessage,
  marquerEnvoye,
  modifierMessage,
  signalerDepart,
  validerEtEnvoyer,
} from '@/lib/prospection/admin-actions'
import { attendValidation, ETAPES, LIBELLES_ETAPES, REPERE_LIEN, type Etape } from '@/lib/prospection/etapes'
import type { CompteursRh } from '@/lib/prospection/rh'
import type { DossierProspection, EtatRh, MessageEnAttente, ProspectResume } from '@/lib/prospection/service'
import { EmailRhEditeur } from './EmailRhEditeur'
import { CANAL, date, Retour, useGeste } from './prospection-commun'

const SELECT = 'h-9 rounded-xl border border-input bg-white px-3 text-sm'
const STATUT: Record<string, string> = {
  a_valider: 'En attente',
  en_cours: 'Envoi en cours',
  envoye: 'Envoyé',
  echec: 'Échec',
  annule: 'Annulé',
  fait: '',
}
const POSTE: Record<string, string> = { affiche_actuel: 'poste affiché actuel', a_confirmer: 'poste à confirmer', confirme: 'poste confirmé', parti: 'a changé de poste' }
const EMAIL_RH: Record<string, string> = { verifie: 'e-mail vérifié', non_verifie: 'e-mail non vérifié', introuvable: 'e-mail introuvable', a_chercher: 'e-mail à chercher' }

/** « priorité A · e-mail vérifié · poste affiché actuel » */
const resumeRh = (c: EtatRh) =>
  [c.priorite && `priorité ${c.priorite}`, c.email_statut && EMAIL_RH[c.email_statut], c.poste_statut && POSTE[c.poste_statut]].filter(Boolean).join(' · ')

/** Un message en attente : texte modifiable, envoi immédiat (email, WhatsApp) ou envoi manuel (LinkedIn). */
function MessageCarte({ m, avecEntreprise }: { m: MessageEnAttente | (DossierProspection['actions'][number] & { contact?: MessageEnAttente['contact'] }); avecEntreprise?: boolean }) {
  const [objet, setObjet] = useState(m.objet ?? '')
  const [contenu, setContenu] = useState(m.contenu)
  const { enCours, info, lancer } = useGeste()
  const modifie = objet !== (m.objet ?? '') || contenu !== m.contenu
  const contact = 'contact' in m ? m.contact : null
  const aValider = attendValidation(m)
  // Corriger un message déjà validé efface sa validation : l'envoi la redonne.
  const envoi = () => (m.validation_requise ? validerEtEnvoyer(m.id) : envoyerMessage(m.id))
  const enregistrerPuis = async <T,>(suite: () => Promise<T>) => {
    if (modifie) {
      const r = await modifierMessage(m.id, objet, contenu)
      if (!r.ok) return r
    }
    return suite()
  }
  const copier = async () => {
    await navigator.clipboard.writeText(contenu.split(REPERE_LIEN).join('[lien du diagnostic]'))
  }
  return (
    <div className="space-y-2 rounded-2xl border bg-white p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-[#fff1e7] px-2 py-0.5 text-xs font-bold text-[#a84d16]">{CANAL[m.canal]}</span>
        {avecEntreprise && 'entreprise' in m && (
          <Link href={`/admin/entreprise/${m.company_id}`} className="font-semibold text-gray-900 hover:underline">{m.entreprise}</Link>
        )}
        {contact && <span className="text-gray-600">→ {contact.nom}{contact.fonction ? `, ${contact.fonction}` : ''}</span>}
        <span className="text-xs text-gray-400">{m.auteur === 'agent' ? 'Jade' : 'Équipe'} · {date(m.created_at)}</span>
        {aValider && m.canal !== 'linkedin' && <span className="text-xs font-semibold text-[#a84d16]">Attend votre validation</span>}
        {m.statut === 'echec' && <span className="text-xs font-semibold text-red-700">Échec</span>}
      </div>
      {m.erreur && <p className="text-xs text-amber-700">{m.erreur}</p>}
      {m.modele ? (
        <EmailRhEditeur key={`${m.objet}|${JSON.stringify(m.variables)}`} actionId={m.id} objetInitial={m.objet ?? ''} variables={m.variables} valide={!aValider} />
      ) : (<>
      {m.canal === 'email' && <Input value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Objet" maxLength={160} />}
      <Textarea value={contenu} onChange={(e) => setContenu(e.target.value)} rows={6} maxLength={3000} />
      <div className="flex flex-wrap gap-2">
        {m.canal === 'linkedin' ? (
          <>
            <Button size="sm" variant="outline" onClick={copier}><Copy className="mr-1 h-4 w-4" />Copier</Button>
            {contact?.linkedin_url && (
              <Button size="sm" variant="outline" asChild>
                <a href={contact.linkedin_url} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-4 w-4" />Ouvrir le profil</a>
              </Button>
            )}
            <Button size="sm" disabled={enCours} onClick={() => lancer(() => enregistrerPuis(() => marquerEnvoye(m.id)), 'Marqué comme envoyé.')}>
              {enCours ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}Marquer envoyé
            </Button>
          </>
        ) : (
          <Button size="sm" disabled={enCours} onClick={() => lancer(() => enregistrerPuis(envoi), aValider ? 'Validé et envoyé.' : 'Envoyé.')}>
            {enCours ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : m.canal === 'email' ? <Mail className="mr-1 h-4 w-4" /> : <MessageCircle className="mr-1 h-4 w-4" />}
            {aValider || (m.validation_requise && modifie) ? 'Valider et envoyer' : 'Envoyer maintenant'}
          </Button>
        )}
        {modifie && (
          <Button size="sm" variant="outline" disabled={enCours} onClick={() => lancer(() => modifierMessage(m.id, objet, contenu), 'Enregistré.')}>
            Enregistrer
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={enCours} onClick={() => lancer(() => annulerMessage(m.id), 'Annulé.')}>
          <X className="mr-1 h-4 w-4" />Annuler
        </Button>
      </div>
      <Retour info={info} />
      </>)}
    </div>
  )
}

function SelectEtape({ companyId, etape }: { companyId: string; etape: Etape | null }) {
  const { enCours, info, lancer } = useGeste()
  return (
    <div className="space-y-1">
      <select
        className={SELECT}
        value={etape ?? ''}
        disabled={enCours}
        onChange={(e) => lancer(() => changerEtape(companyId, e.target.value as Etape), 'Étape mise à jour.')}
        aria-label="Étape de prospection"
      >
        {!etape && <option value="">—</option>}
        {ETAPES.map((x) => <option key={x} value={x}>{LIBELLES_ETAPES[x]}</option>)}
      </select>
      <Retour info={info} />
    </div>
  )
}

/** Page Prospection : pipeline des entreprises prospectées et messages qui attendent un geste. */
export function PageProspection({
  prospects,
  messages,
  envoiAuto,
  plafonds,
  rh,
}: {
  prospects: ProspectResume[]
  messages: MessageEnAttente[]
  envoiAuto: boolean
  plafonds: { email: number; whatsapp: number }
  /** Vue « RH » : ses chiffres, ou « indisponible » si la lecture a échoué. Absente : toute la prospection. */
  rh?: CompteursRh | 'indisponible'
}) {
  const parEtape = ETAPES.map((e) => ({ e, n: prospects.filter((p) => p.etape === e).length }))
  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Prospection</h1>
        <p className="mt-1 text-sm text-gray-600">
          Entreprises trouvées par Jade, l’agent de prospection, ou par l’équipe.{' '}
          {envoiAuto
            ? `Envoi automatique actif : ${plafonds.email} emails et ${plafonds.whatsapp} WhatsApp par jour au plus, du lundi au vendredi de 8 h à 18 h.`
            : 'Envoi automatique coupé : les messages attendent votre clic.'}{' '}
          Les messages LinkedIn s’envoient toujours à la main.
        </p>
      </div>

      <nav aria-label="Filtrer les prospects" className="flex flex-wrap gap-2">
        {[{ href: '/admin/entreprise/prospection', label: 'Tous', actif: !rh }, { href: '/admin/entreprise/prospection?canal=rh', label: 'RH', actif: Boolean(rh) }].map((f) => (
          <Link key={f.label} href={f.href} aria-current={f.actif ? 'page' : undefined} className={`inline-flex min-h-9 items-center rounded-full border px-4 text-sm font-semibold ${f.actif ? 'border-[#a84d16] bg-[#fff1e7] text-[#a84d16]' : 'bg-white text-gray-600 hover:text-[#a84d16]'}`}>{f.label}</Link>
        ))}
      </nav>
      {rh === 'indisponible' && <p role="alert" className="text-sm text-red-700">Les chiffres RH ne peuvent pas être lus pour le moment.</p>}
      {rh && rh !== 'indisponible' && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 rounded-2xl border bg-white px-4 py-3 text-sm text-gray-700">
          {[
            [rh.contacts, 'contacts'], [rh.emails_trouves, 'e-mails trouvés'], [rh.envoyes, 'e-mails envoyés'], [rh.diagnostics_avec_reponses, 'diagnostics avec réponses'], [rh.essais_ouverts, 'essais ouverts'], [rh.rendez_vous, 'rendez-vous'],
          ].map(([n, l]) => <span key={l} className="whitespace-nowrap"><strong className="tabular-nums">{n}</strong> {l}</span>)}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {parEtape.map(({ e, n }) => (
          <div key={e} className="rounded-2xl border bg-white p-3">
            <p className="text-xs text-gray-500">{LIBELLES_ETAPES[e]}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{n}</p>
          </div>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="font-heading text-lg font-bold">Messages en attente ({messages.length})</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-gray-500">Aucun message en attente.</p>
        ) : (
          messages.map((m) => <MessageCarte key={m.id} m={m} avecEntreprise />)
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-lg font-bold">Entreprises prospectées ({prospects.length})</h2>
        <div className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="p-3">Entreprise</th>
                <th className="p-3">Score</th>
                <th className="p-3">Étape</th>
                <th className="p-3">Diagnostic</th>
                <th className="p-3">Contacts</th>
                <th className="p-3">Dernier message</th>
              </tr>
            </thead>
            <tbody>
              {prospects.map((p) => (
                <tr key={p.id} className="border-t align-top">
                  <td className="p-3">
                    <Link href={`/admin/entreprise/${p.id}`} className="font-semibold text-gray-900 hover:underline">{p.nom}</Link>
                    <p className="text-xs text-gray-500">{[p.secteur, p.ville].filter(Boolean).join(' · ')}</p>
                  </td>
                  <td className="p-3 tabular-nums">{p.score ?? '—'}</td>
                  <td className="p-3"><SelectEtape companyId={p.id} etape={p.etape} /></td>
                  <td className="p-3 text-xs">
                    {p.diagnostic ? (
                      <>
                        {p.diagnostic.lien ? <a href={p.diagnostic.lien} target="_blank" rel="noreferrer" className="text-[#a84d16] hover:underline">Publié</a> : p.diagnostic.statut}
                        <span className="text-gray-500"> · {p.diagnostic.reponses} réponse{p.diagnostic.reponses > 1 ? 's' : ''}</span>
                      </>
                    ) : '—'}
                  </td>
                  <td className="p-3 text-xs">
                    {p.contacts.map((c) => (
                      <p key={c.id} className={c.desinscrit ? 'text-gray-400 line-through' : ''}>
                        {c.nom}{c.fonction ? `, ${c.fonction}` : ''}
                        {c.rh && <span className="block text-gray-500">{resumeRh(c.rh)}</span>}
                      </p>
                    ))}
                  </td>
                  <td className="p-3 text-xs text-gray-600">
                    {p.derniers_messages[0] ? `${CANAL[p.derniers_messages[0].canal]} · ${STATUT[p.derniers_messages[0].statut]} · ${date(p.derniers_messages[0].date)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

/** Volet prospection du dossier d'une entreprise : brief, contacts, diagnostic, suivi. */
export function VoletProspection({ companyId, dossier }: { companyId: string; dossier: DossierProspection }) {
  const [note, setNote] = useState('')
  const { enCours, info, lancer } = useGeste()
  const b = dossier.brief
  const contacts = new Map(dossier.contacts.map((c) => [c.id, c]))
  const enAttente = dossier.actions.filter((a) => ['email', 'whatsapp', 'linkedin'].includes(a.canal) && ['a_valider', 'echec'].includes(a.statut))
  const historique = dossier.actions.filter((a) => !enAttente.includes(a))
  return (
    <section id="prospection" className="scroll-mt-20 space-y-4 rounded-3xl border bg-[#fffaf5] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-bold">Prospection</h2>
          <p className="text-sm text-gray-600">Score de potentiel : <strong>{dossier.score ?? '—'}/100</strong></p>
        </div>
        <SelectEtape companyId={companyId} etape={dossier.etape} />
      </div>

      {b && (
        <div className="space-y-2 text-sm text-gray-700">
          {b.resume && <p>{b.resume}</p>}
          {b.potentiel && <p><strong>Potentiel pour Studia :</strong> {b.potentiel}</p>}
          {!!b.besoins?.length && <p><strong>Besoins probables :</strong> {b.besoins.join(' ; ')}</p>}
          {!!b.declencheurs?.length && <p><strong>Déclencheurs :</strong> {b.declencheurs.join(' ; ')}</p>}
          {!!b.sources?.length && (
            <p className="text-xs text-gray-500">
              Sources :{' '}
              {b.sources.map((s, i) => (
                <a key={i} href={s.url} target="_blank" rel="noreferrer" className="mr-2 hover:underline">{new URL(s.url).hostname}{s.date ? ` (${s.date})` : ''}</a>
              ))}
            </p>
          )}
          <p className="text-xs">
            {dossier.site_web && <a href={dossier.site_web} target="_blank" rel="noreferrer" className="mr-3 text-[#a84d16] hover:underline">Site web</a>}
            {dossier.linkedin_url && <a href={dossier.linkedin_url} target="_blank" rel="noreferrer" className="text-[#a84d16] hover:underline">Page LinkedIn</a>}
          </p>
        </div>
      )}

      <div className="text-sm">
        <strong>Diagnostic :</strong>{' '}
        {dossier.diagnostic ? (
          <>
            {dossier.diagnostic.lien ? <a href={dossier.diagnostic.lien} target="_blank" rel="noreferrer" className="text-[#a84d16] hover:underline">{dossier.diagnostic.lien}</a> : `pas encore publié (${dossier.diagnostic.statut})`}
            {' · '}{dossier.diagnostic.reponses} réponse{dossier.diagnostic.reponses > 1 ? 's' : ''} ·{' '}
            <Link href={`/admin/entreprise/diagnostics/${dossier.diagnostic.id}`} className="hover:underline">ouvrir</Link>
          </>
        ) : 'aucun'}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold">Contacts</h3>
        {dossier.contacts.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm">
            <div className={c.desinscrit ? 'text-gray-400' : ''}>
              <p className="font-semibold">{c.nom}{c.fonction ? `, ${c.fonction}` : ''}{c.principal ? ' · principal' : ''}{c.desinscrit ? ' · désinscrit' : ''}</p>
              {(c.priorite || c.email_statut || c.poste_statut) && <p className="text-xs text-gray-600">{resumeRh(c)}{c.en_poste_depuis ? ` · en poste depuis ${c.en_poste_depuis}` : ''}</p>}
              <p className="text-xs">
                {[c.email, c.whatsapp].filter(Boolean).join(' · ')}
                {c.linkedin_url && <> · <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="hover:underline">LinkedIn</a></>}
                {' · '}<a href={c.source_url} target="_blank" rel="noreferrer" className="text-gray-500 hover:underline">source</a>
              </p>
            </div>
            {!c.desinscrit && (
              <div className="flex flex-wrap gap-1">
                {c.poste_statut === 'a_confirmer' && (
                  <Button size="sm" variant="outline" disabled={enCours} onClick={() => lancer(() => confirmerPoste(c.id), 'Poste confirmé.')}>
                    <BadgeCheck className="mr-1 h-4 w-4" />Confirmer le poste
                  </Button>
                )}
                {c.poste_statut && c.poste_statut !== 'parti' && (
                  <Button size="sm" variant="outline" disabled={enCours} onClick={() => lancer(() => signalerDepart(c.id), 'Changement de poste noté. Ses messages en attente sont annulés.')}>
                    <UserMinus className="mr-1 h-4 w-4" />A changé de poste
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={enCours} onClick={() => lancer(() => desinscrireContact(c.id), 'Contact désinscrit.')}>
                  <UserX className="mr-1 h-4 w-4" />Désinscrire
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {enAttente.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold">Messages en attente</h3>
          {enAttente.map((a) => {
            const c = a.contact_id ? contacts.get(a.contact_id) : undefined
            return <MessageCarte key={a.id} m={{ ...a, contact: c ? { nom: c.nom, fonction: c.fonction, email: c.email, whatsapp: c.whatsapp, linkedin_url: c.linkedin_url } : null }} />
          })}
        </div>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-bold">Suivi</h3>
        <div className="flex gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter une note (appel, réponse, rendez-vous…)" maxLength={2000} />
          <Button size="sm" disabled={enCours || !note.trim()} onClick={() => lancer(async () => { const r = await ajouterNote(companyId, note); if (r.ok) setNote(''); return r }, 'Note ajoutée.')}>
            Ajouter
          </Button>
        </div>
        <Retour info={info} />
        <ol className="space-y-2">
          {historique.map((a) => {
            const c = a.contact_id ? contacts.get(a.contact_id) : undefined
            return (
              <li key={a.id} className="rounded-xl border bg-white p-3 text-sm">
                <p className="text-xs text-gray-500">
                  {date(a.envoye_le ?? a.created_at)} · {CANAL[a.canal]}{STATUT[a.statut] ? ` · ${STATUT[a.statut]}` : ''} · {a.auteur === 'agent' ? 'Jade' : 'Équipe'}
                  {c ? ` · ${c.nom}` : ''}
                </p>
                {a.objet && <p className="font-semibold">{a.objet}</p>}
                <p className="whitespace-pre-line text-gray-700">{a.contenu}</p>
                {a.erreur && <p className="text-xs text-red-700">{a.erreur}</p>}
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
