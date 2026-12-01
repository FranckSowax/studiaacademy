// ============================================
// Notifications du formateur — contenu (règles pures)
// ============================================

import { formatNumber } from '@/lib/utils'

export interface ContenuNotification {
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string
  link: string
}

export interface SessionNotifiee {
  id: string
  titre: string
  date: string | null
  code: string
}

const jour = (iso: string | null) =>
  iso
    ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : 'date à préciser'

const resume = (s: SessionNotifiee) => `${s.titre} — ${jour(s.date)} (code ${s.code})`

export function notificationAttribuee(s: SessionNotifiee): ContenuNotification {
  return { type: 'info', title: 'Une session vous est attribuée', message: resume(s), link: '/professeur/sessions' }
}

export function notificationRetiree(s: SessionNotifiee): ContenuNotification {
  return { type: 'warning', title: 'Une session vous a été retirée', message: resume(s), link: '/professeur/sessions' }
}

/**
 * WHY: le lien porte l'identifiant de la session ; avec le titre, il sert de
 * clé pour ne pas créer deux fois le même rappel si la tâche tourne deux fois.
 */
export function notificationRappel(s: SessionNotifiee): ContenuNotification {
  return { type: 'info', title: 'Rappel : session demain', message: resume(s), link: `/professeur/sessions?rappel=${s.id}` }
}

export function notificationResultats(s: SessionNotifiee): ContenuNotification {
  return { type: 'success', title: 'Résultats disponibles', message: resume(s), link: `/professeur/sessions/${s.id}` }
}

const fcfa = (montant: number) => `${formatNumber(montant)} FCFA`

/** Une rémunération vient d'être enregistrée (session ou ligne libre). */
export function notificationRemuneration(montant: number, libelle: string): ContenuNotification {
  return { type: 'info', title: `Nouvelle rémunération : ${fcfa(montant)}`, message: libelle, link: '/professeur/remuneration' }
}

/** Une ligne vient d'être marquée payée. */
export function notificationPaiement(montant: number, libelle: string): ContenuNotification {
  return { type: 'success', title: `Paiement effectué : ${fcfa(montant)}`, message: libelle, link: '/professeur/remuneration' }
}

/**
 * L'administration a écrit au formateur. Le texte du message n'est pas
 * recopié : il se lit dans le fil.
 */
export function notificationMessage(): ContenuNotification {
  return {
    type: 'info',
    title: 'Nouveau message de Studia Academy',
    message: 'L’administration vous a écrit.',
    link: '/professeur/messages',
  }
}

/**
 * Qui prévenir après une attribution locale. Réattribuer à la même personne
 * ne notifie personne.
 *
 * @example
 * destinatairesAttribution('c1', 'c2') // { nouveau: true, ancien: 'c1' }
 */
export function destinatairesAttribution(
  ancien: string | null,
  nouveau: string,
): { nouveau: boolean; ancien: string | null } {
  if (ancien === nouveau) return { nouveau: false, ancien: null }
  return { nouveau: true, ancien }
}

/**
 * Lendemain d'une date AAAA-MM-JJ.
 *
 * @example
 * demainDe('2026-12-31') // '2027-01-01'
 */
export function demainDe(aujourdhui: string): string {
  const d = new Date(`${aujourdhui}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
