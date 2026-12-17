// ============================================
// Types — Formations (en ligne + présentiel)
// ============================================

import type { TypeFormation } from '@/lib/formations/type-formation'

export type LessonType = 'video' | 'pdf' | 'texte' | 'quiz'
export type EnrollmentStatus = 'pending' | 'active' | 'rejected' | 'completed' | 'revoked'
export type ReservationStatus = 'reserved' | 'confirmed' | 'cancelled'

export interface Formation {
  id: string
  slug: string
  titre: string
  sous_titre: string | null
  description: string | null
  cover_image: string | null
  categorie: string | null
  /** Catégorie affichée (enum `formation_type`) ; absente tant que la migration formations_type n'est pas appliquée. */
  type_formation?: TypeFormation | null
  niveau: string
  duree_estimee: string | null
  prix_fcfa: number
  objectifs: string[]
  prerequis: string[]
  formateur_nom: string | null
  formateur_bio: string | null
  formateur_avatar: string | null
  is_published: boolean
  ordre: number
  final_quiz: LessonQuizQuestion[]
  final_quiz_generated_at: string | null
  /** Code de la formation sur Studia Live ; null → lecteur Academy. */
  live_code: string | null
  /** Vidéo de présentation de la fiche publique (YouTube, Vimeo, .mp4) ; absente tant que la migration n'est pas appliquée. */
  intro_video_url?: string | null
  /** Secteur dont c'est la formation métier (slug de `SECTEURS`) ; absent tant que la migration n'est pas appliquée. */
  secteur_slug?: string | null
  /** Nombre maximal d'inscriptions ; null ou absent = illimité (migration formations_places_limitees). */
  places_max?: number | null
  /** Fiche concours dont c'est la préparation : sa seule page publique est alors /concours/<slug> (migration formations_concours). */
  concours_id?: string | null
  /** Formule de la préparation sur la fiche concours : standard, intensif ou commando. */
  formule_concours?: 'standard' | 'intensif' | 'commando' | null
  created_at: string
  updated_at: string
}

export interface LessonQuizQuestion {
  question: string
  options: string[]
  reponse_correcte: number
  explication: string
}

// ── Blocs interactifs d'une leçon (cours « vivant ») ──
export type LessonBlock =
  | { type: 'accroche'; texte: string }
  | { type: 'section'; titre: string; resume: string; details: string }
  | { type: 'concepts'; items: { terme: string; definition: string }[] }
  | { type: 'a_retenir'; points: string[] }
  | { type: 'exemple'; titre?: string; texte: string }
  | { type: 'le_saviez_vous'; texte: string }
  | { type: 'question_flash'; question: string; options: string[]; reponse_correcte: number; explication: string }

export interface FormationLesson {
  id: string
  formation_id: string
  ordre: number
  titre: string
  type: LessonType
  video_url: string | null
  contenu: string | null
  document_url: string | null
  quiz: LessonQuizQuestion[]
  blocks: LessonBlock[]
  duree_minutes: number
  is_preview: boolean
  created_at: string
}

export interface FormationEnrollment {
  id: string
  formation_id: string
  user_id: string
  status: EnrollmentStatus
  message: string | null
  phone: string | null
  progress: string[] // ids des leçons complétées
  requested_at: string
  granted_at: string | null
  granted_by: string | null
  completed_at: string | null
  /** Paiement (absents tant que la migration enrollment_payments n'est pas appliquée). */
  payment_method?: 'cash' | 'airtel_money' | 'mobile_money' | null
  payment_amount_fcfa?: number | null
  payment_reference?: string | null
  /** Chemin dans le bucket privé `payment-proofs`. */
  payment_proof_path?: string | null
  /** Motif laissé par l'admin lors d'un refus. */
  admin_note?: string | null
}

export interface PresentielSession {
  id: string
  titre: string
  description: string | null
  cover_image: string | null
  categorie: string | null
  date_debut: string
  date_fin: string | null
  lieu: string | null
  ville: string
  places_total: number
  places_reservees: number
  /** Affiché dans l'agenda de la page d'accueil ; absent tant que la migration n'est pas appliquée (= affiché). */
  afficher_accueil?: boolean
  prix_fcfa: number
  formateur_nom: string | null
  is_published: boolean
  /** formation | masterclass | presentation | evenement ; absent avant la migration events_types_payments. */
  type?: string | null
  /** Formation en ligne dont l'événement est la version en présentiel. */
  formation_id?: string | null
  /** Identifiant commun aux dates d'un événement récurrent. */
  serie_id?: string | null
  created_at: string
}

export interface PresentielReservation {
  id: string
  session_id: string
  user_id: string | null
  prenom: string
  nom: string
  email: string | null
  phone: string
  status: ReservationStatus
  /** Paiement (absents avant la migration events_types_payments). */
  payment_method?: 'cash' | 'airtel_money' | 'mobile_money' | null
  payment_amount_fcfa?: number | null
  payment_reference?: string | null
  payment_proof_path?: string | null
  admin_note?: string | null
  created_at: string
}
