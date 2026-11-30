import { redirect } from 'next/navigation'

// WHY: La correction de copies et les classes sont retirées de l'espace formateur.
// Le code et les données restent ; seule la gestion est fermée.
export default function PageRetiree() {
  redirect('/professeur')
}
