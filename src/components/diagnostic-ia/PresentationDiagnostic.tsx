import Link from 'next/link'

const ETAPES = [
  { titre: 'Vous décrivez votre entreprise', duree: '2 minutes', texte: 'Votre secteur, vos départements, vos outils. Nous préparons un questionnaire adapté.' },
  { titre: 'Vos équipes répondent', duree: '8 minutes par personne', texte: 'Vous partagez un lien. Chacun répond sur son téléphone, sans créer de compte.' },
  { titre: 'Vous recevez la synthèse', duree: 'À la clôture', texte: 'Les heures passées par tâche et celles que l’IA peut vous faire gagner. Les réponses individuelles restent confidentielles.' },
]
const RETOUR = encodeURIComponent('/entreprise/diagnostic')

/** Ouverture de la page : la question posée au dirigeant. */
export function QuestionDiagnostic() {
  return (
    <div className="text-center">
      <p className="inline-block rounded-full bg-[#fff1e7] px-3 py-1 text-sm font-bold text-[#a84d16]">Diagnostic IA pour les entreprises</p>
      <h1 className="mx-auto mt-4 max-w-2xl text-balance font-heading text-3xl font-extrabold leading-tight text-gray-900 md:text-5xl">
        Savez-vous où part le temps de vos équipes ?
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-pretty text-gray-700 md:text-lg">
        Courriers, rapports, devis, saisies : l’IA peut vous rendre une partie de ces heures. Le diagnostic vous montre lesquelles.
      </p>
    </div>
  )
}

/** Les trois étapes du diagnostic, à lire avant le bouton ou le formulaire. */
export function CommentCaMarche() {
  return (
    <section aria-labelledby="comment-ca-marche">
      <h2 id="comment-ca-marche" className="text-center font-heading text-2xl font-bold text-gray-900">Comment ça marche</h2>
      <ol className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
        {ETAPES.map((e, i) => (
          <li key={e.titre} className="flex gap-4 rounded-2xl border border-[#ece4d8] bg-white p-4 md:flex-col md:gap-3 md:p-5">
            <span aria-hidden="true" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#fff1e7] font-heading text-sm font-extrabold text-[#a84d16]">
              {i + 1}
            </span>
            <div>
              <h3 className="font-heading font-bold text-gray-900">{e.titre}</h3>
              <p className="text-sm font-semibold text-[#a84d16]">{e.duree}</p>
              <p className="mt-1 text-sm text-gray-700">{e.texte}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Accès au diagnostic pour un visiteur : il faut un compte, le formulaire vient ensuite. */
export function CommencerDiagnostic() {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <Link
        href={`/signup?redirect=${RETOUR}`}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#b8541c] px-8 py-3.5 font-bold text-white transition-colors hover:bg-[#a84d16] sm:w-auto"
      >
        Commencer mon diagnostic gratuit
      </Link>
      <p className="text-sm text-gray-600">Sans engagement. La création d’un compte est demandée.</p>
      <Link href={`/login?redirect=${RETOUR}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-gray-900 underline underline-offset-4">
        J’ai déjà un compte
      </Link>
    </div>
  )
}
