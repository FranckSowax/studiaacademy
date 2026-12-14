import Link from 'next/link'
import { confirmerDesinscription } from '@/lib/prospection/desinscription-action'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Désinscription — Studia Academy', robots: { index: false, follow: false } }

const MESSAGES: Record<string, string> = {
  fait: 'C’est fait : vous ne recevrez plus de message de prospection de Studia Academy.',
  invalide: 'Ce lien de désinscription n’est pas valide. Répondez simplement « STOP » à notre message et nous retirerons vos coordonnées.',
  erreur: 'La désinscription n’a pas pu être enregistrée. Réessayez dans un instant, ou répondez « STOP » à notre message.',
}

/**
 * Page de désinscription des messages de prospection. Elle demande une confirmation par bouton :
 * WHY: les messageries ouvrent parfois les liens pour en vérifier la sécurité ; un simple GET ne doit
 * désinscrire personne.
 */
export default async function DesinscriptionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { c, s, etat } = await searchParams
  const message = etat ? MESSAGES[etat] : undefined
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col justify-center px-6 py-16">
      <h1 className="font-heading text-2xl font-extrabold text-gray-900">Ne plus recevoir nos messages</h1>
      {message ? (
        <p className="mt-4 text-gray-700" role="status">{message}</p>
      ) : c && s ? (
        <form action={confirmerDesinscription} className="mt-6 space-y-4">
          <p className="text-gray-700">
            Confirmez et Studia Academy ne vous écrira plus, ni par email ni par WhatsApp, au sujet de ses formations.
          </p>
          <input type="hidden" name="c" value={c} />
          <input type="hidden" name="s" value={s} />
          <button type="submit" className="rounded-2xl bg-gray-900 px-6 py-3 font-bold text-white hover:bg-gray-800">
            Me désinscrire
          </button>
        </form>
      ) : (
        <p className="mt-4 text-gray-700">{MESSAGES.invalide}</p>
      )}
      <Link href="/" className="mt-8 text-sm text-gray-500 hover:text-gray-700">Retour au site</Link>
    </main>
  )
}
