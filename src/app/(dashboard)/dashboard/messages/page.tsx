import { redirect } from 'next/navigation'

/** La messagerie de l'espace étudiant est retirée : retour au tableau de bord. */
export default function MessagesPage() {
  redirect('/dashboard')
}
