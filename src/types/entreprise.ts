// ============================================
// Types — Espace Entreprise
// ============================================

export interface CompanyProfile {
  id: string
  user_id: string
  nom_entreprise: string
  secteur: string | null
  effectif_estime: string | null
  ville: string | null
  contact_nom: string | null
  contact_phone: string | null
  contact_email: string | null
  logo_url: string | null
  created_at: string
}
