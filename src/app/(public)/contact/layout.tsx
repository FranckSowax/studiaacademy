import type { Metadata } from 'next'

// WHY: la page contact est un composant client, qui ne peut pas déclarer ses métadonnées.
export const metadata: Metadata = {
  title: 'Contact — Studia Academy, Libreville',
  description:
    'Contactez Studia Academy à Libreville : WhatsApp +241 077 67 01 58, contact@studia.academy. Réponse sous 24 h, du lundi au samedi.',
}

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children
}
