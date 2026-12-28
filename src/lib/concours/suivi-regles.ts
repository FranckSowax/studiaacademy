// ============================================
// Suivi des candidats inscrits — règles pures (sans E/S)
// ============================================
// Étape d'un dossier, dates utiles et messages WhatsApp dus aujourd'hui.
// `messagesDus` est sans mémoire : on lui donne l'état du dossier et les clés
// déjà traitées, elle rend tout ce qui doit partir maintenant. Un message en
// attente qui n'est plus dû (candidat inscrit entre-temps, date changée) est
// donc retiré de lui-même au passage suivant.

import { dateLongue, joursAvant } from './regles'

export const BUCKET_DOSSIERS = 'concours-dossiers'
export const TAILLE_MAX_PIECE = 10 * 1024 * 1024
export const TYPES_PIECES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}
export const ACCEPT_PIECES = '.pdf,.jpg,.jpeg,.png'
/** Les fichiers d'un candidat sont supprimés ce nombre de jours après la clôture de son dossier. */
export const JOURS_CONSERVATION = 60

const JETON = /^[A-Za-z0-9_-]{32,64}$/
export const estJetonDossier = (v: unknown): v is string => typeof v === 'string' && JETON.test(v)
export const extensionPiece = (nom: string) => nom.split('.').pop()?.toLowerCase() ?? ''

/** Motif de refus d'un fichier, ou null. */
export function refusPiece(nom: string, taille: number): string | null {
  if (!nom || !(extensionPiece(nom) in TYPES_PIECES)) return 'Format accepté : PDF, JPG ou PNG.'
  if (!Number.isFinite(taille) || taille <= 0) return 'Ce fichier est vide.'
  if (taille > TAILLE_MAX_PIECE) return 'Fichier trop lourd : 10 Mo maximum.'
  return null
}

export const STATUTS_PIECE = ['a_fournir', 'recue', 'validee', 'a_refaire', 'sans_objet'] as const
export type StatutPiece = (typeof STATUTS_PIECE)[number]
export const LIBELLES_PIECE: Record<StatutPiece, string> = {
  a_fournir: 'À fournir',
  recue: 'Reçue, en vérification',
  validee: 'Validée',
  a_refaire: 'À refaire',
  sans_objet: 'Pas nécessaire',
}

export type ModeInscription = 'seul' | 'rdv' | 'studia'
export const LIBELLES_MODE: Record<ModeInscription, string> = {
  seul: 'Seul, avec le guide',
  rdv: 'Avec nous, sur rendez-vous',
  studia: 'Faite par l’équipe',
}

export type ModeEnvoi = 'validation' | 'auto'

export interface PieceDossier {
  id: string
  rang: number
  intitule: string
  statut: StatutPiece
  nom_fichier: string | null
  commentaire: string | null
  revue_le: string | null
}

export interface DatesAnnoncees {
  limite: string | null
  epreuve: string | null
  resultats: string | null
}

/** Ce que les règles lisent d'un dossier. */
export interface EtatDossier {
  jeton: string
  created_at: string
  conditions_lues_le: string | null
  conditions_avis: 'a_verifier' | 'ok' | 'non_remplies'
  conditions_note: string | null
  conditions_revue_le: string | null
  mode_inscription: ModeInscription | null
  rdv_souhait: string | null
  rdv_le: string | null
  inscrit_le: string | null
  date_epreuve_perso: string | null
  resultat: 'admis' | 'non_admis' | null
  clos_le: string | null
  dates_annoncees: DatesAnnoncees | null
  messages_stop: boolean
  pieces: PieceDossier[]
  nom: string
  /** Demande abandonnée ou remboursée : plus aucun message. */
  arrete: boolean
  concours: {
    intitule: string
    date_ouverture: string | null
    date_limite: string | null
    date_epreuve: string | null
    date_resultats: string | null
    url_officielle: string | null
  }
}

/** Dates qui valent pour CE candidat. */
export function datesDossier(d: EtatDossier, aujourdHui: string): DatesAnnoncees & { ouverture: string | null } {
  const annoncee = d.dates_annoncees?.epreuve ?? null
  // WHY: la fiche passe un jour à la session suivante ; un candidat qui a déjà
  // composé garde la date de SA session.
  const compose = d.inscrit_le && annoncee && joursAvant(annoncee, aujourdHui) < 0 ? annoncee : null
  return {
    ouverture: d.concours.date_ouverture,
    limite: d.concours.date_limite,
    epreuve: d.date_epreuve_perso ?? compose ?? d.concours.date_epreuve,
    resultats: d.concours.date_resultats,
  }
}

export const ETAPES = ['dossier', 'inscription', 'epreuve', 'resultats', 'termine'] as const
export type EtapeDossier = (typeof ETAPES)[number]
export const LIBELLES_ETAPES: Record<EtapeDossier, string> = {
  dossier: 'Dossier à compléter',
  inscription: 'Inscription à faire',
  epreuve: 'Épreuve à venir',
  resultats: 'Résultats attendus',
  termine: 'Terminé',
}

export const piecesManquantes = (pieces: PieceDossier[]) => pieces.filter((p) => p.statut === 'a_fournir' || p.statut === 'a_refaire')

/** Conditions vérifiées et toutes les pièces utiles validées par l'équipe. */
export function dossierComplet(d: Pick<EtatDossier, 'conditions_avis' | 'pieces'>): boolean {
  return d.conditions_avis === 'ok' && d.pieces.every((p) => p.statut === 'validee' || p.statut === 'sans_objet')
}

export function etapeDossier(d: EtatDossier, aujourdHui: string): EtapeDossier {
  if (d.clos_le || d.resultat) return 'termine'
  if (d.inscrit_le) {
    const { epreuve } = datesDossier(d, aujourdHui)
    return epreuve && joursAvant(epreuve, aujourdHui) < 0 ? 'resultats' : 'epreuve'
  }
  return dossierComplet(d) ? 'inscription' : 'dossier'
}

// ─── Messages ───────────────────────────────

export interface MessageDu {
  cle: string
  texte: string
}

const PALIERS_LIMITE = [0, 1, 3, 7, 14, 30]
const PALIERS_EPREUVE = [1, 7, 14]
const RELANCES_MAX = 3

const palier = (paliers: number[], jours: number) => (jours < 0 ? undefined : paliers.find((p) => jours <= p))
const jourDe = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10)

/** « mardi 12 janvier 2027 à 10:00 », heure de Libreville. */
export const dateHeure = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Libreville',
  })

/** « aujourd'hui », « demain », sinon la date en toutes lettres. */
function quand(date: string, aujourdHui: string): string {
  const j = joursAvant(date, aujourdHui)
  return j === 0 ? `aujourd’hui, ${dateLongue(date)}` : j === 1 ? `demain, ${dateLongue(date)}` : `le ${dateLongue(date)}`
}

/**
 * Messages dus aujourd'hui, le plus important d'abord.
 *
 * @param traitees clés déjà envoyées ou écartées par l'équipe
 * @param dernierEnvoi jour (AAAA-MM-JJ) du dernier message parti
 */
export function messagesDus(
  d: EtatDossier,
  o: { aujourdHui: string; traitees: ReadonlySet<string>; dernierEnvoi: string | null; siteUrl: string; adresse: string },
): MessageDu[] {
  if (d.arrete || d.messages_stop) return []
  const { aujourdHui } = o
  const prenom = d.nom.trim().split(/\s+/)[0]
  const titre = `*${d.concours.intitule}*`
  const lien = `${o.siteUrl}/concours/suivi/${d.jeton}`
  const dates = datesDossier(d, aujourdHui)
  const etape = etapeDossier(d, aujourdHui)
  const dus: MessageDu[] = []
  const ajouter = (cle: string, ...lignes: (string | null)[]) => {
    if (!o.traitees.has(cle)) dus.push({ cle, texte: [...lignes, '— Studia Academy'].filter(Boolean).join('\n') })
  }

  if (d.resultat) {
    if (d.resultat === 'admis') {
      ajouter('resultat-admis', `🎉 Félicitations ${prenom} ! Vous êtes admis(e) : ${titre}.`, 'Toute l’équipe est fière de votre parcours. Répondez-nous ici si vous avez besoin d’aide pour la suite.')
    } else {
      ajouter('resultat-non_admis', `Bonjour ${prenom}, le résultat de ${titre} n’est pas celui que nous espérions.`, 'Le travail fait reste acquis. Répondez-nous ici : nous regardons avec vous la prochaine session.')
    }
    return dus
  }
  if (etape === 'termine') return dus

  if (!o.traitees.has('bienvenue')) {
    // WHY: tant que le lien du dossier n'est pas parti, aucun autre message n'a de sens.
    const n = piecesManquantes(d.pieces).length
    ajouter(
      'bienvenue',
      `Bonjour ${prenom} 👋 Nous vous accompagnons jusqu’aux résultats : ${titre}.`,
      n ? `Votre dossier demande ${n} pièce${n > 1 ? 's' : ''}. La liste, les conditions et les dates sont ici : ${lien}` : `Votre dossier, les conditions et les dates sont ici : ${lien}`,
      dates.limite && joursAvant(dates.limite, aujourdHui) >= 0 ? `📅 Date limite d’inscription : ${dateLongue(dates.limite)}` : null,
      'Vous pouvez y photographier et envoyer vos pièces. Ce lien est personnel : ne le partagez pas.',
    )
    return dus
  }

  if (d.rdv_le && Date.parse(d.rdv_le) > Date.parse(`${aujourdHui}T00:00:00Z`)) {
    const iso = new Date(d.rdv_le).toISOString()
    ajouter(`rdv-${iso}`, `Bonjour ${prenom}, votre rendez-vous est confirmé pour ${titre}.`, `📅 ${dateHeure(iso)}`, `📍 Studia Academy, ${o.adresse}`, 'Apportez vos pièces originales et votre téléphone, pour recevoir les codes du site du concours.')
    if (joursAvant(jourDe(iso), aujourdHui) === 1 && o.dernierEnvoi !== aujourdHui) {
      ajouter(`rdv-rappel-${iso}`, `Bonjour ${prenom}, nous vous attendons demain pour votre inscription.`, `📅 ${dateHeure(iso)}`, `📍 Studia Academy, ${o.adresse}`)
    }
  }

  if (!d.inscrit_le && d.conditions_avis === 'non_remplies') {
    ajouter(
      `conditions-${d.conditions_revue_le ?? ''}`,
      `Bonjour ${prenom}, nous avons un point à voir avec vous sur les conditions de ${titre}.`,
      d.conditions_note,
      'Répondez-nous ici avant de continuer vos démarches.',
    )
    return dus
  }

  const refaire = d.inscrit_le ? [] : d.pieces.filter((p) => p.statut === 'a_refaire')
  if (refaire.length) {
    const revue = refaire.map((p) => p.revue_le ?? '').sort().at(-1)
    ajouter(
      `refaire-${revue}`,
      `Bonjour ${prenom}, ${refaire.length > 1 ? 'des pièces sont' : 'une pièce est'} à renvoyer pour ${titre} :`,
      ...refaire.map((p) => `• ${p.intitule}${p.commentaire ? ` : ${p.commentaire}` : ''}`),
      `Renvoyez-${refaire.length > 1 ? 'les' : 'la'} ici : ${lien}`,
    )
  }

  if (etape === 'inscription') {
    const pasOuvert = dates.ouverture && joursAvant(dates.ouverture, aujourdHui) > 0
    ajouter(
      'pret',
      `✅ ${prenom}, votre dossier est complet pour ${titre}.`,
      pasOuvert ? `Les inscriptions ouvrent le ${dateLongue(dates.ouverture!)}. Nous vous préviendrons ce jour-là.` : 'Vous pouvez maintenant faire votre inscription.',
      `Votre guide pas à pas : ${lien}`,
      d.rdv_le || d.rdv_souhait ? null : 'Vous préférez être aidé(e) ? Demandez un rendez-vous sur la même page.',
    )
  }

  // Dates nouvelles ou modifiées depuis la dernière annonce.
  if (d.dates_annoncees) {
    const a = d.dates_annoncees
    const change = (cle: keyof DatesAnnoncees) => {
      const v = dates[cle]
      return v && v !== a[cle] && joursAvant(v, aujourdHui) >= 0 ? v : null
    }
    const limite = d.inscrit_le ? null : change('limite')
    const epreuve = change('epreuve')
    const resultats = d.inscrit_le ? change('resultats') : null
    if (limite || epreuve || resultats) {
      ajouter(
        `dates-${limite ?? ''}-${epreuve ?? ''}-${resultats ?? ''}`,
        `📅 Bonjour ${prenom}, du nouveau sur les dates de ${titre} :`,
        limite && `• Date limite d’inscription : ${dateLongue(limite)}`,
        epreuve && `• Épreuve : ${dateLongue(epreuve)}`,
        resultats && `• Résultats : ${dateLongue(resultats)}`,
        `Votre dossier : ${lien}`,
      )
    }
  }

  if (d.inscrit_le) {
    ajouter(
      'inscrit',
      `✅ Bravo ${prenom}, votre inscription est notée : ${titre}.`,
      dates.epreuve && joursAvant(dates.epreuve, aujourdHui) >= 0 ? `📅 Épreuve : ${dateLongue(dates.epreuve)}` : 'Nous vous écrirons dès que la date de l’épreuve sera connue.',
      'Gardez votre reçu et votre numéro de dossier. Nous vous rappellerons les dates importantes.',
    )
  }

  // ── Rappels : jamais le même jour qu'un autre message, sauf la veille et le jour même.
  const calme = o.dernierEnvoi !== aujourdHui

  if (!d.inscrit_le) {
    const jo = dates.ouverture ? joursAvant(dates.ouverture, aujourdHui) : null
    if (calme && jo !== null && jo <= 0 && jo >= -3) {
      ajouter(`ouverture-${dates.ouverture}`, `📣 ${prenom}, les inscriptions sont ouvertes : ${titre}.`, dates.limite ? `Vous avez jusqu’au ${dateLongue(dates.limite)}.` : null, `Votre dossier et votre guide : ${lien}`)
    }
    const p = dates.limite ? palier(PALIERS_LIMITE, joursAvant(dates.limite, aujourdHui)) : undefined
    const manque = piecesManquantes(d.pieces)
    if (dates.limite && p !== undefined) {
      if (calme || p <= 1) {
        ajouter(
          `limite-${dates.limite}-${p}`,
          `⏰ Bonjour ${prenom}, les inscriptions ferment ${quand(dates.limite, aujourdHui)} : ${titre}.`,
          manque.length
            ? `Il manque encore : ${manque.slice(0, 5).map((x) => x.intitule).join(' ; ')}${manque.length > 5 ? '…' : ''}`
            : etape === 'inscription'
              ? 'Votre dossier est prêt : il reste à faire l’inscription.'
              : 'Nous finissons de vérifier votre dossier.',
          `Votre dossier : ${lien}`,
          p <= 3 ? 'Déjà inscrit(e) ? Indiquez-le sur cette page pour ne plus recevoir ce rappel.' : null,
        )
      }
    } else if (calme && etape === 'dossier' && (manque.length || !d.conditions_lues_le)) {
      const n = Math.floor(joursAvant(aujourdHui, jourDe(d.created_at)) / 7)
      if (n >= 1 && n <= RELANCES_MAX) {
        ajouter(
          `relance-${n}`,
          `Bonjour ${prenom}, où en êtes-vous de votre dossier pour ${titre} ?`,
          manque.length ? `Il reste ${manque.length} pièce${manque.length > 1 ? 's' : ''} à envoyer.` : 'Il reste à confirmer les conditions.',
          `C’est ici : ${lien}`,
          'Une difficulté pour obtenir une pièce ? Répondez-nous, nous vous aidons.',
        )
      }
    }
  }

  if (d.inscrit_le && dates.epreuve) {
    const j = joursAvant(dates.epreuve, aujourdHui)
    const p = palier(PALIERS_EPREUVE, j)
    if (p !== undefined && (calme || p <= 1)) {
      ajouter(
        `epreuve-${dates.epreuve}-${p}`,
        `📝 ${prenom}, votre épreuve a lieu ${quand(dates.epreuve, aujourdHui)} : ${titre}.`,
        p <= 1 ? 'Préparez votre convocation et votre pièce d’identité, et vérifiez l’heure et le lieu. Bon courage !' : 'Vérifiez que vous avez reçu votre convocation, et que l’heure et le lieu sont clairs pour vous.',
      )
    }
    if (calme && j <= -1 && j >= -4) {
      ajouter(
        `apres-${dates.epreuve}`,
        `Bonjour ${prenom}, comment s’est passée votre épreuve ? ${titre}`,
        dates.resultats && joursAvant(dates.resultats, aujourdHui) >= 0 ? `📅 Résultats annoncés le ${dateLongue(dates.resultats)}.` : 'Nous vous prévenons dès que la date des résultats est connue.',
      )
    }
  }
  if (d.inscrit_le && dates.resultats) {
    const j = joursAvant(dates.resultats, aujourdHui)
    if (calme && j <= 0 && j >= -3) {
      ajouter(
        `resultats-${dates.resultats}`,
        `📣 ${prenom}, les résultats sont annoncés pour ${j === 0 ? 'aujourd’hui' : `le ${dateLongue(dates.resultats)}`} : ${titre}.`,
        d.concours.url_officielle ? `Consultez-les ici : ${d.concours.url_officielle}` : null,
        'Dites-nous votre résultat en réponse à ce message.',
      )
    }
  }
  return dus
}

/** Clés dont l'envoi annonce les dates au candidat. */
export const annonceLesDates = (cle: string) => cle === 'bienvenue' || cle === 'inscrit' || cle.startsWith('dates-')

/** Envois automatiques entre 8 h et 19 h, heure de Libreville (UTC+1). */
export function heureEnvoi(maintenant: Date): boolean {
  const h = (maintenant.getUTCHours() + 1) % 24
  return h >= 8 && h < 19
}
