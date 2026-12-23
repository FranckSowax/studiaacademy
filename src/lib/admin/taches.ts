// ============================================
// Tableau de bord admin — tâches préparées par les agents (règles pures)
// ============================================
// Transforme les lignes lues en base (prospection, publications, concours,
// relances WhatsApp) en fenêtres « À faire » : chaque tâche porte le lien
// qui ouvre la bonne fiche.

import { joursAvant } from '@/lib/concours/regles'
import { cancelledByReply, dueBucket, TASK_KINDS, type TaskKind } from '@/lib/copilot/task-rules'
import type { Etape } from '@/lib/prospection/etapes'

export type CleFenetre = 'messages' | 'courriers' | 'suites' | 'publications' | 'concours' | 'whatsapp'

export interface Tache {
  id: string
  titre: string
  detail: string
  href: string
  /** Étiquette courte devant le détail (canal, « En retard »…). */
  etiquette?: string
  urgent?: boolean
  /** Second lien, hors du site (profil LinkedIn). */
  externe?: { href: string; label: string }
  /** Courrier papier : entreprise à marquer « déposé ». */
  courrierPour?: string
}

export interface Fenetre {
  cle: CleFenetre
  titre: string
  /** Agent ou équipe à l'origine des tâches. */
  par: string
  aide: string
  taches: Tache[]
  toutVoir: { href: string; label: string; externe?: boolean }
  /** Vrai : les données n'ont pas pu être lues (à ne pas confondre avec « rien à faire »). */
  indisponible: boolean
}

/** Interface de pilotage des agents, où Franck valide les publications. */
export const URL_PILOTAGE = 'https://motion-control-tracker-production.up.railway.app/'

const INFOS: Record<CleFenetre, Omit<Fenetre, 'cle' | 'taches' | 'indisponible'>> = {
  messages: {
    titre: 'Messages à envoyer',
    par: 'Jade',
    aide: 'Emails, WhatsApp et LinkedIn préparés pour les prospects.',
    toutVoir: { href: '/admin/entreprise/prospection', label: 'Ouvrir la prospection' },
  },
  courriers: {
    titre: 'Courriers à déposer',
    par: 'Jade',
    aide: 'Lettres papier des 14 derniers jours. Les PDF arrivent chaque matin par email.',
    toutVoir: { href: '/admin/entreprise/prospection', label: 'Ouvrir la prospection' },
  },
  suites: {
    titre: 'Réponses et diagnostics',
    par: 'Jade',
    aide: 'Prospects qui avancent et diagnostics à traiter.',
    toutVoir: { href: '/admin/entreprise/diagnostics', label: 'Voir les diagnostics' },
  },
  publications: {
    titre: 'Publications à valider',
    par: 'Maya',
    aide: 'Publications en attente de votre accord ou en échec.',
    toutVoir: { href: URL_PILOTAGE, label: 'Ouvrir l’interface de pilotage', externe: true },
  },
  concours: {
    titre: 'Concours et certifications',
    par: 'Cléo',
    aide: 'Demandes reçues, fiches à relire et dates limites proches.',
    toutVoir: { href: '/admin/concours', label: 'Ouvrir les concours' },
  },
  whatsapp: {
    titre: 'Relances WhatsApp',
    par: 'Équipe',
    aide: 'Relances et rendez-vous dus aujourd’hui ou en retard.',
    toutVoir: { href: '/messagerie/actions', label: 'Voir les actions du jour' },
  },
}

/** Assemble une fenêtre ; `null` à la place des tâches signale une lecture impossible. */
export function fenetre(cle: CleFenetre, taches: Tache[] | null): Fenetre {
  return { cle, ...INFOS[cle], taches: taches ?? [], indisponible: taches === null }
}

const lienProspect = (companyId: string) => `/admin/entreprise/${companyId}#prospection`

// ── Jade : messages ─────────────────────────

export interface LigneMessage {
  id: string
  company_id: string
  canal: string
  statut: string
  erreur: string | null
  entreprise: string
  contact: { nom: string; linkedin_url: string | null } | null
}

const CANAUX: Record<string, string> = { email: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn' }

/** Échecs d'abord, puis LinkedIn (toujours à la main), puis emails et WhatsApp. */
export function tachesMessages(messages: LigneMessage[], envoiAuto: boolean): Tache[] {
  const rang = (m: LigneMessage) => (m.statut === 'echec' ? 0 : m.canal === 'linkedin' ? 1 : 2)
  return [...messages]
    .sort((a, b) => rang(a) - rang(b))
    .map((m) => {
      const suite =
        m.statut === 'echec'
          ? (m.erreur ?? 'envoi en échec')
          : m.canal === 'linkedin'
            ? 'à envoyer à la main'
            : (m.erreur ?? (envoiAuto ? 'partira automatiquement' : 'attend votre clic'))
      return {
        id: m.id,
        titre: m.entreprise,
        etiquette: CANAUX[m.canal] ?? m.canal,
        detail: [m.contact?.nom, suite].filter(Boolean).join(' · '),
        href: lienProspect(m.company_id),
        urgent: m.statut === 'echec',
        ...(m.canal === 'linkedin' && m.contact?.linkedin_url
          ? { externe: { href: m.contact.linkedin_url, label: `Ouvrir le profil LinkedIn de ${m.contact.nom}` } }
          : {}),
      }
    })
}

// ── Jade : courriers papier ─────────────────

/** Note qui clôt un courrier : c'est elle qui le retire de la liste. */
export const NOTE_COURRIER = 'Courrier déposé au secrétariat.'
export const JOURS_COURRIER = 14

export interface LigneEntreprise {
  id: string
  nom_entreprise: string
  ville: string | null
  prospection_etape: Etape | null
  created_at: string
}

/** Une lettre par entreprise prospectée, tant qu'elle n'est ni déposée ni close (gagnée, perdue). */
export function tachesCourriers(entreprises: LigneEntreprise[], deposes: ReadonlySet<string>, maintenant: Date): Tache[] {
  const depuis = maintenant.getTime() - JOURS_COURRIER * 86_400_000
  return entreprises
    .filter(
      (e) =>
        new Date(e.created_at).getTime() >= depuis &&
        !deposes.has(e.id) &&
        e.prospection_etape !== 'gagne' &&
        e.prospection_etape !== 'perdu',
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((e) => ({
      id: e.id,
      titre: e.nom_entreprise,
      detail: [e.ville, `lettre du ${jourMois(e.created_at)}`].filter(Boolean).join(' · '),
      href: lienProspect(e.id),
      courrierPour: e.id,
    }))
}

// ── Jade : suites commerciales et diagnostics ─

export interface LigneDiagnostic {
  id: string
  company_id: string
  statut: string
  entreprise: string
  origine: string | null
  reponses: number
}

const SUITES: Partial<Record<Etape, string>> = {
  repondu: 'A répondu : proposer un rendez-vous',
  rdv: 'Rendez-vous à préparer',
  diagnostic: 'Diagnostic en cours : préparer la restitution',
  proposition: 'Proposition envoyée : relancer',
}

/**
 * Prospects à une étape qui attend un geste, puis diagnostics : demandes du
 * site à valider et questionnaires qui ont reçu des réponses.
 */
export function tachesSuites(entreprises: LigneEntreprise[], diagnostics: LigneDiagnostic[]): Tache[] {
  const suites = entreprises.flatMap((e): Tache[] => {
    const detail = e.prospection_etape ? SUITES[e.prospection_etape] : undefined
    return detail
      ? [{ id: `suite-${e.id}`, titre: e.nom_entreprise, detail, href: lienProspect(e.id), urgent: e.prospection_etape === 'repondu' }]
      : []
  })
  const diags = diagnostics.flatMap((d): Tache[] => {
    const base = { id: `diag-${d.id}`, titre: d.entreprise, etiquette: 'Diagnostic', href: `/admin/entreprise/diagnostics/${d.id}` }
    // WHY: le diagnostic d'un prospect reste « à valider » jusqu'à l'envoi du message, qui le publie tout seul.
    if (d.origine !== 'prospection' && (d.statut === 'demande' || d.statut === 'a_valider')) {
      return [{ ...base, detail: 'Demande du site à relire et publier', urgent: true }]
    }
    if (d.statut === 'publie' && d.reponses > 0) {
      return [{ ...base, detail: `${d.reponses} réponse${d.reponses > 1 ? 's' : ''} reçue${d.reponses > 1 ? 's' : ''} : voir la synthèse` }]
    }
    return []
  })
  return [...suites, ...diags].sort((a, b) => Number(b.urgent ?? false) - Number(a.urgent ?? false))
}

// ── Maya : publications ─────────────────────

export interface LignePublication {
  id: string
  numero: number
  canaux: string[]
  texte: string
  statut: string
  publier_le: string | null
}

/** Publications en attente ou en échec, la plus proche d'abord. `lien` signe l'adresse de validation. */
export function tachesPublications(posts: LignePublication[], lien: (id: string) => string, maintenant: Date): Tache[] {
  return [...posts]
    .sort((a, b) => (a.publier_le ?? '9').localeCompare(b.publier_le ?? '9'))
    .map((p) => {
      const depassee = p.publier_le !== null && new Date(p.publier_le).getTime() < maintenant.getTime()
      const quand = p.publier_le ? `${depassee ? 'prévue le' : 'le'} ${jourMoisHeure(p.publier_le)}` : 'sans date'
      return {
        id: p.id,
        titre: p.texte.split('\n')[0].slice(0, 90),
        etiquette: p.statut === 'echec' ? 'Échec' : depassee ? 'En retard' : 'À valider',
        detail: `${p.canaux.join(', ')} · ${quand}`,
        href: lien(p.id),
        urgent: p.statut === 'echec' || depassee,
      }
    })
}

// ── Cléo : concours ─────────────────────────

export interface LigneConcours {
  id: string
  intitule: string
  publie: boolean
  statut: string
  source: string
  date_limite: string | null
}
export interface LigneDemande {
  id: string
  nom: string
  concours: string
}

export const JOURS_LIMITE = 14

/** Demandes de candidats, puis dates limites proches, puis brouillons de Cléo à relire. */
export function tachesConcours(fiches: LigneConcours[], demandes: LigneDemande[], aujourdHui: string): Tache[] {
  const recues = demandes.map((d) => ({
    id: `demande-${d.id}`,
    titre: d.nom,
    etiquette: 'Demande',
    detail: `À contacter · ${d.concours}`,
    href: `/admin/concours?demande=${d.id}#demande-${d.id}`,
    urgent: true,
  }))
  const limites = fiches
    .filter((f) => f.publie && f.statut !== 'clos' && f.date_limite !== null)
    .map((f) => ({ f, jours: joursAvant(f.date_limite!, aujourdHui) }))
    .filter(({ jours }) => jours >= 0 && jours <= JOURS_LIMITE)
    .sort((a, b) => a.jours - b.jours)
    .map(({ f, jours }) => ({
      id: `limite-${f.id}`,
      titre: f.intitule,
      etiquette: jours === 0 ? 'Aujourd’hui' : `J-${jours}`,
      detail: 'Date limite proche : relancer les candidats',
      href: `/admin/concours?fiche=${f.id}#fiche-${f.id}`,
    }))
  const brouillons = fiches
    .filter((f) => !f.publie && f.source === 'agent' && f.statut !== 'clos' && (!f.date_limite || f.date_limite >= aujourdHui))
    .map((f) => ({
      id: `fiche-${f.id}`,
      titre: f.intitule,
      etiquette: 'Brouillon',
      detail: 'Fiche à relire et publier',
      href: `/admin/concours?fiche=${f.id}#fiche-${f.id}`,
    }))
  return [...recues, ...limites, ...brouillons]
}

// ── Messagerie : relances ───────────────────

export interface LigneRelance {
  id: string
  conversation_id: string
  kind: string
  status: string
  due_at: string
  label: string | null
  created_at: string
  conversation: { name: string | null; phone: string | null; last_inbound_at: string | null } | null
}

/** Mêmes règles que « Mes actions du jour » : dues ou en retard, sans les relances auxquelles le client a répondu. */
export function tachesWhatsApp(lignes: LigneRelance[], maintenant: Date, fuseau: string): Tache[] {
  return lignes.flatMap((r): Tache[] => {
    if (cancelledByReply(r, r.conversation?.last_inbound_at ?? null)) return []
    const quand = dueBucket(r.due_at, maintenant, fuseau)
    if (quand === 'later' && r.kind !== 'transfer') return []
    const c = r.conversation
    return [
      {
        id: r.id,
        titre: c?.name?.trim() || (c?.phone ? `+${c.phone}` : 'Conversation'),
        etiquette: quand === 'overdue' ? 'En retard' : 'Aujourd’hui',
        detail: [TASK_KINDS[r.kind as TaskKind]?.label ?? r.kind, r.label].filter(Boolean).join(' · '),
        href: `/messagerie?c=${r.conversation_id}`,
        urgent: quand === 'overdue',
      },
    ]
  })
}

// ── Dates ───────────────────────────────────

const FUSEAU = 'Africa/Libreville'
const jourMois = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: FUSEAU, day: 'numeric', month: 'short' })
const jourMoisHeure = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { timeZone: FUSEAU, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
