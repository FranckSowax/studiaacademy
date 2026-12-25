'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import type { Avancement } from '@/lib/diagnostic-ia/collecte'
import { messageDiffusion, messageRelance } from '@/lib/diagnostic-ia/messages'

const CARTE = 'rounded-2xl border border-[#f0ebe3] bg-white p-4 sm:p-5'
const TITRE = 'block text-sm font-semibold text-gray-900'
const CHAMP =
  'w-full rounded-xl border border-gray-400 bg-[#fbf8f3] px-3 py-2.5 text-sm text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141828]'
const LIGNE = 'border-t border-[#f0ebe3]'
const COPIE_AFFICHEE_MS = 2000

interface Props {
  lien: string
  entreprise: string
  avancement: Avancement
  clos: boolean
  /** Diagnostic de prospection : invitation au dirigeant, à relire puis envoyer par l'équipe. */
  invitation?: { sujet: string; email: string; whatsapp: string }
}

/** Bouton de copie : le libellé devient « Copié » pendant deux secondes. */
function BoutonCopie({ texte, libelle }: { texte: string; libelle: string }) {
  const [copie, setCopie] = useState(false)

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texte)
      setCopie(true)
      setTimeout(() => setCopie(false), COPIE_AFFICHEE_MS)
    } catch {
      // Presse-papiers refusé : le texte reste sélectionnable dans le champ.
    }
  }

  return (
    <Button type="button" variant="outline" onClick={copier} className="min-h-11 flex-shrink-0 rounded-xl border-gray-400 font-semibold text-gray-900">
      {copie ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      <span aria-live="polite">{copie ? 'Copié' : libelle}</span>
    </Button>
  )
}

/** Effectif inconnu : pas de taux de participation. */
const taux = (reponses: number, effectif: number | null) =>
  effectif !== null && effectif > 0 ? `${Math.min(100, Math.round((100 * reponses) / effectif))} %` : '—'

/**
 * Partage d'un questionnaire publié : lien, QR code, messages prêts à transférer et nombre
 * de réponses par département. Clos : il ne reste que l'avancement.
 *
 * @example
 * <PartageQuestionnaire lien={lienQuestionnaire(code)} entreprise={fiche.nom} avancement={avancement} clos={false} />
 */
export function PartageQuestionnaire({ lien, entreprise, avancement, clos, invitation }: Props) {
  const diffusion = messageDiffusion(entreprise, lien)
  const relance = messageRelance(lien)

  return (
    <div className="space-y-4">
      {clos ? (
        <p role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950">
          Ce questionnaire est clos : le lien n&apos;accepte plus de réponses.
        </p>
      ) : (
        <>
          <section className={CARTE}>
            <label htmlFor="partage-lien" className={TITRE}>Lien du questionnaire</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id="partage-lien" type="text" readOnly value={lien} onFocus={(e) => e.target.select()} className={CHAMP} />
              <BoutonCopie texte={lien} libelle="Copier le lien" />
            </div>
            <figure className="mt-5 flex flex-col items-center gap-2">
              <div className="rounded-2xl border border-[#f0ebe3] bg-white p-3">
                <QRCodeSVG value={lien} size={180} title="QR code du lien du questionnaire" />
              </div>
              <figcaption className="text-sm text-gray-600">À afficher ou à imprimer</figcaption>
            </figure>
          </section>

          {invitation && (
            <section className={`space-y-3 ${CARTE}`}>
              <p className={TITRE}>Invitation au dirigeant (prospection)</p>
              <p className="text-sm text-gray-600">Rien n&apos;a été envoyé : relisez, adaptez, puis envoyez après validation.</p>
              <label htmlFor="invitation-sujet" className="block text-sm font-medium text-gray-700">Objet de l&apos;e-mail</label>
              <input id="invitation-sujet" type="text" readOnly value={invitation.sujet} onFocus={(e) => e.target.select()} className={CHAMP} />
              <label htmlFor="invitation-email" className="block text-sm font-medium text-gray-700">E-mail</label>
              <textarea id="invitation-email" readOnly rows={14} value={invitation.email} className={CHAMP} />
              <BoutonCopie texte={invitation.email} libelle="Copier l’e-mail" />
              <label htmlFor="invitation-whatsapp" className="block text-sm font-medium text-gray-700">WhatsApp ou LinkedIn</label>
              <textarea id="invitation-whatsapp" readOnly rows={9} value={invitation.whatsapp} className={CHAMP} />
              <BoutonCopie texte={invitation.whatsapp} libelle="Copier le message" />
            </section>
          )}

          <section className={`space-y-3 ${CARTE}`}>
            <label htmlFor="partage-message" className={TITRE}>Message à transférer à vos équipes</label>
            <textarea id="partage-message" readOnly rows={9} value={diffusion} className={CHAMP} />
            <BoutonCopie texte={diffusion} libelle="Copier le message" />
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gray-900 underline">Message de relance</summary>
              <div className="mt-2 space-y-3">
                <textarea aria-label="Message de relance" readOnly rows={4} value={relance} className={CHAMP} />
                <BoutonCopie texte={relance} libelle="Copier le message" />
              </div>
            </details>
          </section>
        </>
      )}

      <section className={CARTE}>
        {avancement.indisponible ? <ComptageIndisponible /> : <TableauReponses avancement={avancement} />}
      </section>
    </div>
  )
}

/** WHY: un comptage en échec ne doit pas s'afficher comme « 0 réponse ». */
function ComptageIndisponible() {
  return (
    <>
      <p className={TITRE}>Réponses reçues</p>
      <p role="status" className="mt-2 text-sm text-gray-700">Comptage momentanément indisponible.</p>
    </>
  )
}

function TableauReponses({ avancement }: { avancement: Avancement }) {
  return (
    <>
      <p className={TITRE}>Réponses reçues : {avancement.total}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Réponses reçues par département</caption>
          <thead>
            <tr className="text-gray-600">
              <th scope="col" className="py-2 pr-2 font-semibold">Département</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Réponses</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Effectif visé</th>
              <th scope="col" className="py-2 pl-2 text-right font-semibold">Taux</th>
            </tr>
          </thead>
          <tbody>
            {avancement.parDepartement.map((d) => (
              <tr key={d.id} className={LIGNE}>
                <th scope="row" className="py-2 pr-2 font-medium text-gray-900">{d.label}</th>
                <td className="px-2 py-2 text-right tabular-nums">{d.reponses}</td>
                <td className="px-2 py-2 text-right tabular-nums">{d.effectif ?? '—'}</td>
                <td className="whitespace-nowrap py-2 pl-2 text-right font-semibold tabular-nums">{taux(d.reponses, d.effectif)}</td>
              </tr>
            ))}
            {avancement.autres > 0 && (
              <tr className={LIGNE}>
                <th scope="row" className="py-2 pr-2 font-medium text-gray-900">Autres services</th>
                <td className="px-2 py-2 text-right tabular-nums">{avancement.autres}</td>
                <td className="px-2 py-2 text-right">—</td>
                <td className="py-2 pl-2 text-right">—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
