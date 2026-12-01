import Link from 'next/link'
import { Header } from '@/components/layout/header'

export const metadata = { title: 'Diagnostic indisponible — Studia Academy', robots: { index: false } }

/** Anciens liens de diagnostic : le questionnaire de compétences a été retiré. */
export default function AncienDiagnosticPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fbf8f3]">
      <Header />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 pt-24 text-center">
        <h1 className="font-heading text-2xl font-extrabold text-gray-900">Ce diagnostic n&apos;est plus disponible</h1>
        <p className="mt-3 text-gray-600">
          Studia Academy propose désormais un diagnostic IA adapté à chaque entreprise.
        </p>
        <Link href="/entreprise" className="mt-6 rounded-xl bg-[#e97e42] px-5 py-3 text-sm font-semibold text-white hover:bg-[#d56f37]">
          Découvrir le diagnostic IA
        </Link>
      </main>
    </div>
  )
}
