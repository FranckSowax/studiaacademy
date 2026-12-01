'use client'

import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { MessageSquare, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { CORPS_MAX, type JourDeFil } from '@/lib/formateur/messages-regles'

/** Recharge du fil quand la page est ouverte et visible. */
const RAFRAICHISSEMENT_MS = 30_000

type Resultat = { ok: true } | { ok: false; error: string }

interface FilMessagesProps {
  /** Le fil, déjà regroupé par jour et mis en forme côté serveur. */
  jours: JourDeFil[]
  /** Messages de l'autre partie non lus : les marquer lus à l'ouverture. */
  nonLus: number
  envoyer: (corps: string) => Promise<Resultat>
  marquerLus: () => Promise<void>
  /** Raison pour laquelle on ne peut pas écrire ; le champ est alors désactivé. */
  envoiImpossible?: string | null
  /** Recharger le fil toutes les 30 s tant que l'onglet est visible. */
  rafraichirAuto?: boolean
  vide: string
}

/**
 * Fil de messages entre un formateur et l'administration, avec le champ d'envoi.
 * Les messages s'affichent en texte (JSX), jamais en HTML.
 *
 * @example
 * <FilMessages jours={jours} nonLus={2} envoyer={envoyerMessageFormateur} marquerLus={marquerMessagesLusFormateur} rafraichirAuto vide="…" />
 */
export function FilMessages({ jours, nonLus, envoyer, marquerLus, envoiImpossible = null, rafraichirAuto = false, vide }: FilMessagesProps) {
  const router = useRouter()
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()
  const filRef = useRef<HTMLDivElement>(null)
  // Nombre de non-lus pour lequel le marquage a déjà été demandé.
  const marquageDemande = useRef(0)
  const total = jours.reduce((n, j) => n + j.messages.length, 0)

  // Ouvrir le fil marque comme lus les messages de l'autre partie.
  // WHY: une seule demande par nombre de non-lus. Si l'écriture échoue, la page
  // rechargée garde le même nombre mais une nouvelle référence d'action
  // (`.bind`) : sans cette garde, on redemanderait en boucle.
  useEffect(() => {
    if (nonLus === 0) {
      marquageDemande.current = 0
      return
    }
    if (marquageDemande.current === nonLus) return
    marquageDemande.current = nonLus
    void marquerLus()
  }, [nonLus, marquerLus])

  // Le plus récent en bas, visible.
  useEffect(() => {
    const fil = filRef.current
    if (fil) fil.scrollTop = fil.scrollHeight
  }, [total])

  useEffect(() => {
    if (!rafraichirAuto) return
    const rafraichir = () => {
      if (!document.hidden) router.refresh()
    }
    const minuterie = window.setInterval(rafraichir, RAFRAICHISSEMENT_MS)
    document.addEventListener('visibilitychange', rafraichir)
    return () => {
      window.clearInterval(minuterie)
      document.removeEventListener('visibilitychange', rafraichir)
    }
  }, [rafraichirAuto, router])

  const soumettre = (e: FormEvent) => {
    e.preventDefault()
    demarrer(async () => {
      setErreur(null)
      setConfirmation(null)
      const r = await envoyer(texte)
      if (r.ok) {
        setTexte('')
        setConfirmation('Message envoyé.')
      } else setErreur(r.error)
    })
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#f0ebe3] bg-white">
      <div ref={filRef} role="log" aria-label="Fil des messages" className="max-h-[60vh] space-y-4 overflow-y-auto bg-[#fbf8f3]/60 p-3 sm:p-4">
        {total === 0 ? (
          <div className="py-8 text-center">
            <MessageSquare className="mx-auto h-8 w-8 text-gray-300" aria-hidden />
            <p className="mt-2 text-sm text-gray-500">{vide}</p>
          </div>
        ) : (
          jours.map((jour) => (
            <section key={jour.jour} aria-label={jour.libelle} className="space-y-2">
              <p className="text-center text-xs font-medium text-gray-500">{jour.libelle}</p>
              <ul className="space-y-2">
                {jour.messages.map((m) => (
                  <li key={m.id} className={cn('flex', m.deMoi ? 'justify-end' : 'justify-start')}>
                    <div
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2 sm:max-w-[75%]',
                        // WHY: texte foncé sur fond clair — du blanc sur l'orange de la marque se lit mal en petit corps.
                        'border text-gray-900',
                        m.deMoi ? 'rounded-br-md border-[#f6d3b8] bg-[#fff7ed]' : 'rounded-bl-md border-[#f0ebe3] bg-white',
                      )}
                    >
                      <p className={cn('text-xs font-semibold', m.deMoi ? 'text-[#a84d16]' : 'text-[#141828]')}>
                        {m.auteur} <span className="font-normal">· {m.heure}</span>
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm">{m.corps}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <form onSubmit={soumettre} className="space-y-2 border-t border-[#f0ebe3] p-3 sm:p-4">
        <label htmlFor="message-corps" className="block text-sm font-medium text-gray-800">
          Votre message
        </label>
        <Textarea
          id="message-corps"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          maxLength={CORPS_MAX}
          rows={3}
          disabled={Boolean(envoiImpossible) || enCours}
          aria-describedby="message-aide"
          className="bg-white"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="message-aide" className="text-xs text-gray-500">
            {envoiImpossible ?? `${texte.length} / 2 000 caractères`}
          </p>
          <Button type="submit" disabled={Boolean(envoiImpossible) || enCours || texte.trim() === ''} className="bg-[#e97e42] text-white hover:bg-[#d56a2e]">
            <Send className="h-4 w-4" aria-hidden />
            {enCours ? 'Envoi…' : 'Envoyer'}
          </Button>
        </div>
        {erreur && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {erreur}
          </p>
        )}
        {confirmation && (
          <p role="status" className="text-sm text-green-700">
            {confirmation}
          </p>
        )}
      </form>
    </div>
  )
}
