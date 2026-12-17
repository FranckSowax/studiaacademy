'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SuiviRelance } from '@/lib/entreprise/relance-acces'
import { envoyerRelance } from '@/lib/entreprise/relance-actions'
import { DESTINATAIRES_MAX, LIBELLE_REPONSE } from '@/lib/entreprise/relance-regles'

const MESSAGE_DEFAUT =
  'Vous retrouvez ici la fiche, les demandes prêtes à l’emploi, les exercices et les documents de la formation. ' +
  'À la fin de la séance, vous aviez choisi une tâche à refaire. Où en êtes-vous ? ' +
  'Votre réponse nous aide à préparer la prochaine séance de questions-réponses.'

/** Relance des participants d'un espace : décompte, envoi confirmé, réponses reçues. */
export function EntrepriseRelance({
  entrepriseId, espaceId, titre, publie, suivi,
}: {
  entrepriseId: string
  espaceId: string
  titre: string
  publie: boolean
  suivi: SuiviRelance
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [objet, setObjet] = useState(`${titre} : vos ressources, et où en êtes-vous ?`.slice(0, 150))
  const [message, setMessage] = useState(MESSAGE_DEFAUT)
  const [confirme, setConfirme] = useState(false)
  const [info, setInfo] = useState<{ ok: boolean; texte: string } | null>(null)

  const tropNombreux = suivi.a_envoyer > DESTINATAIRES_MAX
    ? `Une relance porte sur ${DESTINATAIRES_MAX} participants au plus (${suivi.a_envoyer} ici).`
    : null
  const blocage = !publie ? 'Publiez l’espace de ressources avant de relancer.' : (suivi.blocage ?? tropNombreux)
  const reponses = suivi.destinataires.filter((d) => d.reponse !== null)
  const questions = reponses.filter((d) => d.question_clinique).map((d) => `- ${d.question_clinique}`)
  const r = suivi.resume

  const envoyer = () =>
    demarrer(async () => {
      const res = await envoyerRelance(entrepriseId, espaceId, { objet, message }, confirme)
      setInfo(
        res.ok
          ? { ok: true, texte: `${res.envoyes} e-mail${res.envoyes > 1 ? 's' : ''} envoyé${res.envoyes > 1 ? 's' : ''}${res.refuses > 0 ? `, ${res.refuses} refusé${res.refuses > 1 ? 's' : ''}` : ''}.` }
          : { ok: false, texte: res.error },
      )
      if (res.ok) {
        setConfirme(false)
        router.refresh()
      }
    })

  return (
    <div className="space-y-3 rounded-xl border p-3">
      <p className="text-sm font-semibold text-gray-900">Relance des participants</p>

      {suivi.envois.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {[
            ['Envoyés', r.envoyes], ['Répondus', r.repondus], [LIBELLE_REPONSE.fait, r.fait],
            [LIBELLE_REPONSE.pas_encore, r.pas_encore], [LIBELLE_REPONSE.aide, r.aide],
          ].map(([libelle, valeur]) => (
            <div key={libelle} className="rounded-lg bg-gray-50 p-2">
              <dt className="text-xs text-gray-500">{libelle}</dt>
              <dd className="text-lg font-bold tabular-nums text-gray-900">{valeur}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.mediane_avant !== null && r.mediane_apres !== null && (
        <p className="text-sm text-gray-700">
          Temps déclarés (médianes) : {r.mediane_avant} min avant, {r.mediane_apres} min cette fois-ci.
        </p>
      )}

      {reponses.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Réponses des participants</caption>
            <thead className="text-xs text-gray-500">
              <tr><th className="py-1 pr-3">Participant</th><th className="py-1 pr-3">Réponse</th><th className="py-1 pr-3">Tâche ou blocage</th><th className="py-1">Question</th></tr>
            </thead>
            <tbody className="divide-y">
              {reponses.map((d) => (
                <tr key={d.id} className="align-top">
                  <td className="py-1.5 pr-3">{d.prenom ?? d.email}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{d.reponse ? LIBELLE_REPONSE[d.reponse] : ''}</td>
                  <td className="py-1.5 pr-3">{d.tache ?? ''}</td>
                  <td className="py-1.5">{d.question_clinique ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gray-500">Liste réservée à l’équipe Studia : elle n’est jamais transmise à la direction de l’entreprise.</p>
        </div>
      )}
      {questions.length > 0 && (
        <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(questions.join('\n'))}>
          <Copy className="mr-2 h-4 w-4" />
          Copier les {questions.length} question{questions.length > 1 ? 's' : ''} pour la séance
        </Button>
      )}

      <p className="text-sm text-gray-700">
        {suivi.a_envoyer} destinataire{suivi.a_envoyer > 1 ? 's' : ''} ·{' '}
        {[`${suivi.sans_email} sans e-mail`, `${suivi.desinscrits} désinscrit${suivi.desinscrits > 1 ? 's' : ''}`, `${suivi.deja_repondu} ayant déjà répondu`].join(' · ')}
      </p>

      {blocage ? (
        <p className="rounded-lg bg-gray-50 p-2 text-sm text-gray-700">{blocage}</p>
      ) : (
        <div className="space-y-2">
          <Input aria-label="Objet de l’e-mail" value={objet} onChange={(e) => setObjet(e.target.value)} maxLength={150} />
          <textarea aria-label="Message" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={2000} className="w-full rounded-md border px-3 py-2 text-sm" />
          <p className="text-xs text-gray-500">
            L’e-mail commence par « Bonjour [prénom], » et se termine par le bouton des ressources, les trois réponses et le lien de désinscription.
          </p>
          <label className="flex items-start gap-2 text-sm text-gray-800">
            <input type="checkbox" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} className="mt-1 h-4 w-4" />
            Je confirme l’envoi à {suivi.a_envoyer} participant{suivi.a_envoyer > 1 ? 's' : ''}.
          </label>
          <Button size="sm" disabled={enCours || !confirme || suivi.a_envoyer === 0 || tropNombreux !== null} onClick={envoyer}>
            {enCours ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            {suivi.envois.length > 0 ? 'Relancer ceux qui n’ont pas répondu' : 'Relancer les participants'}
          </Button>
        </div>
      )}
      {info && (
        <p role="status" className={`text-sm ${info.ok ? 'text-green-800' : 'text-red-700'}`}>{info.texte}</p>
      )}
    </div>
  )
}
