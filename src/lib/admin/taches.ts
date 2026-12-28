// ============================================
// Tableau de bord admin — tâches préparées par les agents (règles pures)
// ============================================
// Transforme les lignes lues en base (prospection, publications, concours,
// relances WhatsApp) en fenêtres « À faire » : chaque tâche porte le lien
// qui ouvre la bonne fiche.

import { joursAvant } from '@/lib/concours/regles'
import { cancelledByReply, dueBucket, TASK_KINDS, type TaskKind } from '@/lib/copilot/task-rules'
import { attendValidation, type Etape } from '@/lib/prospection/etapes'
import type { ContactRh } from '@/lib/prospection/rh'

export type CleFenetre = 'messages' | 'rh' | 'courriers' | 'suites' | 'publications' | 'concours' | 'whatsapp'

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
  /** Page de l'admin qui liste ces tâches ; absente quand il n'y en a pas. */
  toutVoir?: { href: string; label: string }
  /** Vrai : les données n'ont pas pu être lues (à ne pas confondre avec « rien à faire »). */
  indisponible: boolean
}

const INFOS: Record<CleFenetre, Omit<Fenetre, 'cle' | 'taches' | 'indisponible'>> = {
  messages: {
    titre: 'Messages à envoyer',
    par: 'Jade',
    aide: 'Emails, WhatsApp et LinkedIn préparés pour les prospects.',
    toutVoir: { href: '/admin/entreprise/prospection', label: 'Ouvrir la prospection' },
  },
  rh: {
    titre: 'Prospects RH',
    par: 'Jade',
    aide: 'Contacts RH à compléter, à confirmer ou à rappeler.',
    toutVoir: { href: '/admin/entreprise/prospection?canal=rh', label: 'Voir les prospects RH' },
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
  validation_requise?: boolean
  valide_le?: string | null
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
            : attendValidation(m)
              ? 'attend votre validation'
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

// ── Jade : prospects RH ─────────────────────

const JOUR_MS = 86_400_000
/** Un essai terminé depuis plus longtemps ne se relance plus d'ici. */
export const JOURS_AVIS_ESSAI = 7
const PRIORITES = ['A', 'B', 'C']
const A_REPONDU: (Etape | null)[] = ['repondu', 'rdv', 'diagnostic', 'proposition']

interface CasRh {
  cas: number
  etiquette: string
  detail: string
}

/** Ce qu'il reste à faire pour un contact RH : le premier cas qui convient, ou null. */
function casRh(c: ContactRh, maintenant: number): CasRh | null {
  const fin = c.essai?.fin_le ? new Date(c.essai.fin_le).getTime() : null
  if (fin !== null && fin <= maintenant && maintenant - fin < JOURS_AVIS_ESSAI * JOUR_MS && !A_REPONDU.includes(c.etape)) {
    return { cas: 1, etiquette: 'Essai terminé', detail: 'Appeler pour recueillir son avis' }
  }
  if (fin !== null && fin > maintenant) return { cas: 2, etiquette: 'Essai en cours', detail: `Fin le ${jourMoisHeure(c.essai!.fin_le!)}` }
  if (c.poste_statut === 'a_confirmer') return { cas: 3, etiquette: 'Poste', detail: 'À confirmer au standard' }
  if (c.email_statut === 'introuvable') return { cas: 4, etiquette: 'E-mail', detail: 'Introuvable : passer par LinkedIn ou le standard' }
  if (c.email_statut === 'a_chercher') return { cas: 5, etiquette: 'E-mail', detail: 'Jade relance la recherche' }
  if (c.email_connu && !c.messages.length) return { cas: 6, etiquette: 'Message', detail: 'À préparer par Jade' }
  return null
}

/**
 * Une ligne par contact RH, triée par cas puis par priorité. Écarte les contacts désinscrits ou partis,
 * les dossiers clos, et ceux dont le message LinkedIn attend déjà dans « Messages à envoyer ».
 */
export function tachesRh(contacts: ContactRh[], maintenant: Date): Tache[] {
  const rang = (p: string | null) => (p ? PRIORITES.indexOf(p) : PRIORITES.length)
  return contacts
    .filter((c) => !c.desinscrit && c.poste_statut !== 'parti' && c.etape !== 'gagne' && c.etape !== 'perdu')
    .flatMap((c) => {
      const cas = casRh(c, maintenant.getTime())
      const dansMessages = c.messages.some((m) => m.statut === 'a_valider' || m.statut === 'echec')
      return cas && !(dansMessages && cas.cas >= 4) ? [{ c, cas }] : []
    })
    .sort((a, b) => a.cas.cas - b.cas.cas || rang(a.c.priorite) - rang(b.c.priorite))
    .map(({ c, cas }) => ({
      id: `rh-${c.id}`,
      titre: c.entreprise,
      etiquette: cas.etiquette,
      detail: `${cas.detail} · ${c.nom}`,
      href: lienProspect(c.company_id),
      urgent: cas.cas === 1,
    }))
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
  prospection_canal?: string | null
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
        // Les prospects RH sont contactés par e-mail : aucune lettre n'est écrite pour eux.
        e.prospection_canal !== 'rh_linkedin' &&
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

/** Ce que les dossiers des inscrits attendent de l'équipe. */
export interface CompteSuivi {
  messages: number
  pieces: number
  rdv: number
}

export const JOURS_LIMITE = 14

/** Demandes de candidats, puis suivi des inscrits, puis dates limites proches, puis brouillons de Cléo à relire. */
export function tachesConcours(fiches: LigneConcours[], demandes: LigneDemande[], aujourdHui: string, suivi: CompteSuivi | null = null): Tache[] {
  const inscrits = (
    [
      ['rdv', suivi?.rdv, 'rendez-vous à confirmer', 'rendez-vous à confirmer'],
      ['pieces', suivi?.pieces, 'pièce à vérifier', 'pièces à vérifier'],
      ['messages', suivi?.messages, 'message WhatsApp à valider', 'messages WhatsApp à valider'],
    ] as const
  ).flatMap(([cle, n, un, plusieurs]) =>
    n ? [{ id: `suivi-${cle}`, titre: `${n} ${n > 1 ? plusieurs : un}`, etiquette: 'Inscrits', detail: 'Suivi des candidats inscrits', href: '/admin/concours?dossier=' }] : [],
  )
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
  return [...recues, ...inscrits, ...limites, ...brouillons]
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
