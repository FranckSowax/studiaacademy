import { redirect } from 'next/navigation'

// WHY: QCM et Kahoot sont retirés de l'espace formateur. Le code, les données
// et les pages publiques des élèves restent ; seule la gestion est fermée.
export default function PageRetiree() {
  redirect('/professeur')
}
