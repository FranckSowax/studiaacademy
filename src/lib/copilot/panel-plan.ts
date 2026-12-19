// ============================================
// Copilote — plan d'écran piloté par l'intention (pur)
// ============================================
// Une seule fonction décide quelles sections le panneau montre et dans quel
// état. C'est elle qui porte l'adaptation à l'écran :
// - une intention sans objet du catalogue ne montre ni offres ni panier ;
// - une intention d'achat sans assez d'informations montre les questions
//   manquantes, pas le catalogue ;
// - l'exploration manuelle du catalogue reste toujours possible, étiquetée.

import type { QualificationStatus } from './qualification'
import { INTENTS, type CopilotIntent } from './taxonomy'

export type SectionId = 'handover' | 'qualification' | 'offers' | 'company' | 'off_catalog' | 'support' | 'payment' | 'explore'
export type SectionState = 'ready' | 'needs_info' | 'info'

export interface PanelSection {
  id: SectionId
  state: SectionState
  /** Phrase affichée en tête de section, dans les mots du métier. */
  hint: string
}

export interface PanelPlanInput {
  intent: CopilotIntent
  qualification: QualificationStatus
  /** Une offre précise est identifiée (critère offerName connu). */
  offerKnown: boolean
}

/**
 * Sections du panneau, dans l'ordre d'affichage.
 *
 * @example
 * panelPlan({ intent: 'complaint', qualification, offerKnown: false })[0].id // 'handover'
 */
export function panelPlan(input: PanelPlanInput): PanelSection[] {
  const { intent, qualification } = input
  const sections: PanelSection[] = []
  const complete = qualification.next === null

  if (INTENTS[intent].handover) {
    sections.push({
      id: 'handover',
      state: 'info',
      hint: 'Réclamation : un administrateur reprend la conversation. Pas de proposition commerciale.',
    })
  }

  if (qualification.required.length > 0) {
    sections.push({
      id: 'qualification',
      state: complete ? 'ready' : 'needs_info',
      hint: complete ? 'Les informations utiles sont connues.' : `À demander : ${qualification.next?.question ?? ''}`,
    })
  }

  if (INTENTS[intent].catalog) {
    const ready = complete || input.offerKnown
    sections.push({
      id: 'offers',
      state: ready ? 'ready' : 'needs_info',
      hint: ready
        ? 'Assez d’informations pour proposer une offre : panier ou sélection depuis la zone de réponse.'
        : 'Complétez d’abord la qualification avant de proposer une offre.',
    })
  }

  if (intent === 'company') {
    sections.push({
      id: 'company',
      state: complete ? 'ready' : 'needs_info',
      hint: complete
        ? 'Besoin qualifié : ouvrez ou complétez le dossier dans l’espace Entreprise.'
        : 'Qualifiez la structure et l’équipe avant d’ouvrir un dossier entreprise.',
    })
  }

  if (intent === 'off_catalog') {
    sections.push({ id: 'off_catalog', state: 'info', hint: 'Notez la demande en recherche client pour que l’équipe la traite.' })
  }

  if (intent === 'payment') {
    sections.push({ id: 'payment', state: 'info', hint: 'Vérifiez l’inscription et le paiement avant de confirmer quoi que ce soit au client.' })
  }

  if (intent === 'learner_support') {
    sections.push({ id: 'support', state: 'info', hint: 'Contact déjà client : répondez à sa demande avant toute nouvelle offre.' })
  }

  // Toujours disponible, étiquetée comme telle : le collaborateur garde la main.
  sections.push({ id: 'explore', state: 'info', hint: 'Exploration libre du catalogue, hors recommandation.' })
  return sections
}
