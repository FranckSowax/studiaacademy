import { redirect } from 'next/navigation'

// WHY: QCM et Kahoot sont retirés de l'espace formateur. Le code, les données
// et les pages publiques des élèves restent ; seule la gestion est fermée.
export default function PageRetiree() {
  redirect('/professeur')
}

// WHY: TeacherKahootManager (conservé) importe encore ce type depuis cette page.
// Il est effacé à la compilation : la page reste une simple redirection.
export interface SoloResult {
  pseudo: string
  score: number
  correct_count: number
  total_questions: number
  created_at: string
}
