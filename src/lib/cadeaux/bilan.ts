// ============================================
// Bilan hebdomadaire envoyé à l'acheteur (serveur uniquement)
// ============================================
// Appelé par la tâche planifiée nocturne. Un e-mail par cadeau, qui récapitule
// tous ses bénéficiaires. Les règles (quand envoyer, quoi dire) sont dans
// `bilan-regles.ts`.

import { createAdminClient } from '@/lib/supabase/admin'
import { isEmailConfigured, sendEmail } from '@/lib/email/send'
import { bilanAEnvoyer, contenuBilan, type LigneBilan } from './bilan-regles'
import { lireCible, type CadeauComplet } from './envoi'

type Admin = ReturnType<typeof createAdminClient>

/** Taille d'une page de lecture des cadeaux ouverts. */
const TAILLE_PAGE = 200
/** Plafond de sécurité : cadeaux ouverts examinés par nuit (les moins récemment traités d'abord). */
const PLAFOND_CADEAUX = 5000
/** Cadeaux traités ensemble pour les lectures liées (bénéficiaires, remboursements). */
const CADEAUX_PAR_LOT = 50

interface CadeauABilan extends Pick<CadeauComplet, 'id' | 'cible_type' | 'formation_id' | 'session_id' | 'acheteur_nom'> {
  acheteur_email: string
  paye_le: string
  dernier_bilan_le: string | null
}

interface Destinataire {
  cadeau_id: string
  prenom: string
  nom: string
  active_le: string | null
  active_par: string | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Le plus récent de plusieurs instants ISO ; null s'il n'y en a aucun. */
function plusRecent(dates: (string | null)[]): string | null {
  let meilleur: string | null = null
  for (const d of dates) if (d && (meilleur === null || Date.parse(d) > Date.parse(meilleur))) meilleur = d
  return meilleur
}

/**
 * Lignes du bilan d'une formation en ligne : leçons, quiz et fin de formation
 * des bénéficiaires qui ont activé leur cadeau. Trois lectures par cadeau, pas
 * une par leçon ni par personne.
 */
async function lignesFormation(
  admin: Admin,
  cadeau: CadeauABilan,
  destinataires: Destinataire[],
  total: number,
  depuis: string,
): Promise<LigneBilan[]> {
  const formationId = cadeau.formation_id as string
  const comptes = destinataires.map((d) => d.active_par).filter((id): id is string => id !== null)
  const completions = new Map<string, string[]>()
  const quiz = new Map<string, { pourcent: number | null; le: string }>()
  const termine = new Map<string, string>()

  if (comptes.length > 0) {
    const [lecons, resultats, inscriptions] = await Promise.all([
      admin.from('lesson_completions').select('user_id, completed_at').eq('formation_id', formationId).in('user_id', comptes),
      // WHY: `score` est un nombre de points Kahoot, sans échelle fixe. Le
      // pourcentage se calcule avec `correct_count` / `total_questions`.
      admin
        .from('formation_quiz_results')
        .select('user_id, correct_count, total_questions, created_at')
        .eq('formation_id', formationId)
        .in('user_id', comptes)
        .order('created_at', { ascending: false }),
      admin.from('formation_enrollments').select('user_id, status, completed_at').eq('formation_id', formationId).in('user_id', comptes),
    ])
    // WHY: une lecture en échec ne doit pas devenir « 0 leçon » dans un e-mail.
    if (lecons.error || resultats.error || inscriptions.error) throw new Error('lecture impossible')
    for (const l of lecons.data ?? []) {
      const liste = completions.get(l.user_id as string) ?? []
      liste.push(l.completed_at as string)
      completions.set(l.user_id as string, liste)
    }
    // Triés du plus récent au plus ancien : on garde le premier de chaque compte.
    for (const q of resultats.data ?? []) {
      const uid = q.user_id as string
      if (quiz.has(uid)) continue
      const bonnes = num(q.correct_count)
      const questions = num(q.total_questions)
      quiz.set(uid, {
        pourcent: bonnes !== null && questions !== null && questions > 0 ? Math.round((bonnes / questions) * 100) : null,
        le: q.created_at as string,
      })
    }
    for (const e of inscriptions.data ?? []) {
      if (e.status === 'completed' && e.completed_at) termine.set(e.user_id as string, e.completed_at as string)
    }
  }

  const apres = Date.parse(depuis)
  return destinataires.map((d) => {
    const uid = d.active_par
    const faites = uid ? (completions.get(uid) ?? []) : []
    const dernierQuiz = uid ? quiz.get(uid) : undefined
    return {
      nom: `${d.prenom} ${d.nom}`,
      type: 'formation',
      activeLe: d.active_le,
      // WHY: une leçon supprimée depuis ne doit pas faire dépasser 100 %.
      leconsFaites: total > 0 ? Math.min(faites.length, total) : faites.length,
      leconsTotal: total,
      leconsDepuis: faites.filter((iso) => Date.parse(iso) > apres).length,
      derniereActivite: plusRecent([...faites, dernierQuiz?.le ?? null]),
      dernierQuiz: dernierQuiz?.pourcent ?? null,
      termineLe: uid ? (termine.get(uid) ?? null) : null,
    }
  })
}

/**
 * Lit TOUS les cadeaux dont le suivi est ouvert, page par page.
 * WHY: tri stable (`dernier_bilan_le` puis `id`) — sans second critère, deux
 * cadeaux au même `dernier_bilan_le` peuvent changer de page d'une lecture à
 * l'autre. La liste est lue en entier AVANT tout envoi : les envois modifient
 * `dernier_bilan_le` et déplaceraient les lignes sous les pages suivantes.
 * Au-delà du plafond de sécurité, le reste est examiné la nuit suivante
 * (les moins récemment traités passent en premier).
 */
async function lireCadeauxOuverts(admin: Admin): Promise<CadeauABilan[]> {
  const tous: CadeauABilan[] = []
  for (let debut = 0; debut < PLAFOND_CADEAUX; debut += TAILLE_PAGE) {
    const { data, error } = await admin
      .from('cadeaux')
      .select('id, cible_type, formation_id, session_id, acheteur_nom, acheteur_email, paye_le, dernier_bilan_le')
      .eq('statut', 'paye')
      .eq('bilans_clos', false)
      .not('acheteur_email', 'is', null)
      .not('paye_le', 'is', null)
      .order('dernier_bilan_le', { ascending: true, nullsFirst: true })
      .order('id', { ascending: true })
      .range(debut, debut + TAILLE_PAGE - 1)
    // WHY: une page manquante fausserait la liste ; on abandonne toute la nuit.
    if (error) throw new Error('lecture impossible')
    const page = (data ?? []) as unknown as CadeauABilan[]
    tous.push(...page)
    if (page.length < TAILLE_PAGE) break
  }
  return tous
}

/**
 * Envoie, à l'acheteur de chaque cadeau concerné, le bilan de progression de
 * ses bénéficiaires (hebdomadaire, puis final). Ne lève jamais ; ne journalise
 * ni nom ni adresse. `dernier_bilan_le` n'est écrit qu'une fois l'e-mail accepté.
 * Tous les cadeaux ouverts sont examinés chaque nuit.
 *
 * @example
 * const { envoyes, clos } = await envoyerBilansCadeaux(createAdminClient())
 */
export async function envoyerBilansCadeaux(
  admin: Admin,
  maintenant: Date = new Date(),
): Promise<{ envoyes: number; clos: number }> {
  const resultat = { envoyes: 0, clos: 0 }
  if (!isEmailConfigured()) return resultat

  try {
    const tous = await lireCadeauxOuverts(admin)
    const nombreLecons = new Map<string, number>()
    // Les lectures liées (bénéficiaires, remboursements) se font par lots : la
    // liste d'identifiants d'une requête `in` ne doit pas grossir sans limite.
    for (let debut = 0; debut < tous.length; debut += CADEAUX_PAR_LOT) {
      await traiterLot(admin, tous.slice(debut, debut + CADEAUX_PAR_LOT), maintenant, nombreLecons, resultat)
    }
  } catch {
    console.error('[cadeaux] bilans hebdomadaires impossibles')
  }
  return resultat
}

/** Examine un lot de cadeaux : clôture, attente ou envoi du bilan pour chacun. */
async function traiterLot(
  admin: Admin,
  cadeaux: CadeauABilan[],
  maintenant: Date,
  nombreLecons: Map<string, number>,
  resultat: { envoyes: number; clos: number },
): Promise<void> {
  const ids = cadeaux.map((c) => c.id)

  const [{ data: lignes, error: erreurLignes }, { data: rembourses, error: erreurRemboursements }] = await Promise.all([
    admin
      .from('cadeaux_beneficiaires')
      .select('cadeau_id, prenom, nom, active_le, active_par')
      .in('cadeau_id', ids)
      .neq('statut', 'annule')
      .order('created_at', { ascending: true }),
    // WHY: un remboursement ne change pas le statut du cadeau ; le registre
    // des paiements dit s'il faut cesser d'écrire à l'acheteur.
    admin.from('paiements_mobile_money').select('cible_id').eq('cible_type', 'cadeau').eq('statut', 'rembourse').in('cible_id', ids),
  ])
  // WHY: sans la liste des bénéficiaires, un cadeau passerait pour « vide » et serait clos à tort.
  if (erreurLignes || erreurRemboursements) throw new Error('lecture impossible')
  const parCadeau = new Map<string, Destinataire[]>()
  for (const l of (lignes ?? []) as unknown as Destinataire[]) {
    const liste = parCadeau.get(l.cadeau_id) ?? []
    liste.push(l)
    parCadeau.set(l.cadeau_id, liste)
  }
  const rembourse = new Set((rembourses ?? []).map((r) => r.cible_id as string))

  const iso = maintenant.toISOString()

  for (const cadeau of cadeaux) {
    try {
      const destinataires = parCadeau.get(cadeau.id) ?? []
      if (rembourse.has(cadeau.id) || destinataires.length === 0) {
        await admin.from('cadeaux').update({ bilans_clos: true }).eq('id', cadeau.id)
        resultat.clos += 1
        continue
      }
      const cible = await lireCible(admin, cadeau)
      if (!cible) continue
      const depuis = cadeau.dernier_bilan_le ?? cadeau.paye_le

      let lignesBilan: LigneBilan[]
      if (cadeau.cible_type === 'formation') {
        const formationId = cadeau.formation_id as string
        if (!nombreLecons.has(formationId)) {
          const { count } = await admin.from('formation_lessons').select('id', { count: 'exact', head: true }).eq('formation_id', formationId)
          nombreLecons.set(formationId, count ?? 0)
        }
        lignesBilan = await lignesFormation(admin, cadeau, destinataires, nombreLecons.get(formationId) ?? 0, depuis)
      } else {
        // Événement : la place est confirmée à l'activation.
        lignesBilan = destinataires.map((d) => ({
          nom: `${d.prenom} ${d.nom}`,
          type: 'evenement',
          activeLe: d.active_le,
          leconsFaites: 0,
          leconsTotal: 0,
          leconsDepuis: 0,
          derniereActivite: null,
          dernierQuiz: null,
          termineLe: d.active_le,
        }))
      }

      const decision = bilanAEnvoyer(
        { payeLe: cadeau.paye_le, dernierBilanLe: cadeau.dernier_bilan_le, clos: false },
        lignesBilan,
        iso,
      )
      if (decision === 'attendre') continue
      if (decision === 'clore') {
        await admin.from('cadeaux').update({ bilans_clos: true }).eq('id', cadeau.id)
        resultat.clos += 1
        continue
      }

      const final = decision === 'final'
      const contenu = contenuBilan({ acheteur: cadeau.acheteur_nom, titre: cible.titre, final, lignes: lignesBilan })
      const parti = await sendEmail({ to: cadeau.acheteur_email, subject: contenu.sujet, text: contenu.texte, html: contenu.html })
      // WHY: l'horodatage n'est écrit qu'une fois l'e-mail accepté — un échec
      // est retenté la nuit suivante.
      if (!parti) continue
      resultat.envoyes += 1
      const { error } = await admin
        .from('cadeaux')
        .update(final ? { dernier_bilan_le: iso, bilans_clos: true } : { dernier_bilan_le: iso })
        .eq('id', cadeau.id)
      if (error) console.error(`[cadeaux] bilan envoyé mais non enregistré: ${error.code ?? ''}`)
    } catch {
      console.error(`[cadeaux] bilan impossible pour ${cadeau.id}`)
    }
  }
}
