import { cleAgent } from '@/lib/prospection/regles'
import { verifierSignaturePost } from '@/lib/marketing/agent'
import { deciderPublication } from '@/lib/marketing/validation-action'
import { lirePost } from '@/lib/marketing/service'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Valider une publication — Studia Academy', robots: { index: false, follow: false } }

const MESSAGES: Record<string, string> = {
  valide: '✅ Publication validée. Maya la publiera au créneau prévu.',
  refuse: '❌ Publication refusée. Elle ne sera pas publiée.',
  deja: 'Cette publication a déjà été validée ou refusée.',
  invalide: 'Ce lien n’est pas valide.',
}

/**
 * Validation d'une publication de l'agent marketing. Confirmation par bouton :
 * WHY: WhatsApp ouvre les liens pour en faire l'aperçu ; un simple GET ne doit rien décider.
 */
export default async function ValiderPostPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { p, s, etat } = await searchParams
  if (etat) return <Cadre><p className="mt-4 text-gray-700" role="status">{MESSAGES[etat] ?? MESSAGES.invalide}</p></Cadre>
  const secret = cleAgent()
  const post = secret && p && s && verifierSignaturePost(secret, p, s) ? await lirePost(createAdminClient(), p) : null
  if (!post) return <Cadre><p className="mt-4 text-gray-700">{MESSAGES.invalide}</p></Cadre>
  const sondage = post.sondage as { question: string; options: string[] } | null
  return (
    <Cadre>
      <p className="mt-2 text-sm text-gray-500">
        Publication n° {post.numero} · lot du {post.lot} · {(post.canaux as string[]).join(', ')} · statut : {post.statut}
      </p>
      <div className="mt-4 whitespace-pre-wrap rounded-2xl border border-gray-200 bg-white p-4 text-gray-800">{post.texte}</div>
      {sondage && (
        <div className="mt-3 rounded-2xl bg-gray-50 p-4 text-gray-700">
          <p className="font-semibold">📊 {sondage.question}</p>
          <ul className="mt-2 list-disc pl-5">{sondage.options.map((o) => <li key={o}>{o}</li>)}</ul>
        </div>
      )}
      {post.statut === 'en_attente' ? (
        <form action={deciderPublication} className="mt-6 space-y-3">
          <input type="hidden" name="p" value={p} />
          <input type="hidden" name="s" value={s} />
          <textarea name="commentaire" rows={3} placeholder="Correction ou commentaire (facultatif)" className="w-full rounded-2xl border border-gray-300 p-3" />
          <div className="flex gap-3">
            <button type="submit" name="decision" value="valide" className="flex-1 rounded-2xl bg-green-600 px-6 py-3 font-bold text-white hover:bg-green-700">✅ Valider</button>
            <button type="submit" name="decision" value="refuse" className="flex-1 rounded-2xl bg-gray-900 px-6 py-3 font-bold text-white hover:bg-gray-800">❌ Refuser</button>
          </div>
        </form>
      ) : (
        <p className="mt-6 text-gray-700">{MESSAGES.deja}</p>
      )}
    </Cadre>
  )
}

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col justify-center px-6 py-16">
      <h1 className="font-heading text-2xl font-extrabold text-gray-900">Valider une publication</h1>
      {children}
    </main>
  )
}
