import type { Metadata } from 'next'

// WHY: /services est un écran de l'espace connecté ; Google l'indexait avec le titre de l'accueil.
export const metadata: Metadata = {
  title: 'Micro-Services IA — Studia Academy',
  robots: { index: false, follow: false },
}

export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  return children
}
