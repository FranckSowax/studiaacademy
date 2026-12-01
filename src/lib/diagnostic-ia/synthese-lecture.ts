import type { createAdminClient } from '@/lib/supabase/admin'
import { lireCatalogue } from './catalogue'
import { ficheLisible, type Fiche } from './fiche'
import { libelleDepartement, lireReponses, type LigneReponse } from './reponses-lecture'
import { synthesePourDirection, synthesePourStudia, type SyntheseDirection, type SyntheseStudia } from './synthese'

/**
 * Ce que les pages obtiennent des réponses d'un diagnostic.
 * WHY: les pages n'appellent jamais `lireReponses` elles-mêmes. La page du gérant passe par
 * `lireSyntheseDirection`, qui ne rend que des agrégats : aucune réponse brute n'entre dans la
 * page, donc aucune ne peut être passée par mégarde à un composant ou au navigateur.
 */

type Admin = ReturnType<typeof createAdminClient>

/** Ce qu'il faut d'une demande : la fiche et le catalogue sont relus, jamais crus sur leur type. */
interface Demande { id: string; fiche: unknown; config: unknown }

function lireCadre(d: Demande) {
  const catalogue = lireCatalogue(d.config)
  return catalogue && ficheLisible(d.fiche) ? { catalogue, fiche: d.fiche } : null
}

/**
 * Synthèse pour le gérant, une fois le questionnaire clos. `synthese` vaut null sous 3 réponses
 * cohérentes ; `indisponible` signale une lecture impossible (rien n'est alors calculé sur des
 * réponses partielles).
 * WHY: tant que le questionnaire reçoit des réponses, aucune synthèse n'est calculée et la table
 * des réponses n'est pas lue. Deux synthèses vues à une réponse d'écart donneraient, par
 * différence, la réponse arrivée entre-temps ; une synthèse figée à la clôture ne le permet pas.
 *
 * @example
 * const { synthese, indisponible } = await lireSyntheseDirection(createAdminClient(), demande)
 * <SyntheseDirection synthese={synthese} />
 */
export async function lireSyntheseDirection(
  admin: Admin,
  d: Demande & { statut: string },
): Promise<{ synthese: SyntheseDirection | null; indisponible: boolean }> {
  if (d.statut !== 'clos') return { synthese: null, indisponible: false }
  const cadre = lireCadre(d)
  if (!cadre) return { synthese: null, indisponible: true }
  const { reponses, erreur, illisibles } = await lireReponses(admin, d.id)
  // WHY: une réponse illisible écartée en silence donnerait une synthèse partielle, ou un faux
  // « pas assez de réponses ». L'équipe Studia voit le bandeau correspondant et corrige.
  if (erreur || illisibles > 0) return { synthese: null, indisponible: true }
  return { synthese: synthesePourDirection(reponses, cadre.fiche, cadre.catalogue), indisponible: false }
}

/** Une réponse telle que le tableau de l'admin l'affiche : pas d'identifiant de navigateur. */
export interface ReponseResumee {
  id: string
  /** Date et heure à Libreville, déjà mises en forme. */
  recueLe: string
  departement: string
  fonction: string
  heures: number
  taches: string[]
  incoherente: boolean
  envois: number
}

// WHY: la date est mise en forme sur le serveur, dans le fuseau du Gabon : le navigateur de
// l'admin n'a rien à recalculer, donc aucun écart d'hydratation.
const HORLOGE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Libreville', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function dateLisible(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const p = Object.fromEntries(HORLOGE.formatToParts(date).map((part) => [part.type, part.value]))
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

/**
 * Réponses résumées pour le tableau de l'admin (un composant client).
 *
 * @example
 * <DiagnosticReponses diagnosticId={d.id} reponses={resumerReponses(reponses, d.fiche)} />
 */
export function resumerReponses(reponses: LigneReponse[], fiche: Fiche): ReponseResumee[] {
  return reponses.map((r) => ({
    id: r.id,
    recueLe: dateLisible(r.recue_le),
    departement: libelleDepartement(r, fiche),
    fonction: r.contenu.fonction,
    heures: r.contenu.tasks.reduce((s, t) => s + t.hours, 0),
    taches: r.contenu.tasks.map((t) => t.label),
    incoherente: r.incoherente === true,
    envois: typeof r.envois === 'number' ? r.envois : 1,
  }))
}

/**
 * Tableau de bord de l'équipe Studia : synthèse complète et liste des réponses. Null si la
 * fiche ou le catalogue est illisible. `erreur`, `tronque` et `illisibles` (réponses écartées
 * parce que leur contenu est abîmé) doivent être affichés à l'écran.
 *
 * @example
 * const tableau = await lireTableauStudia(admin, diagnostic)
 * if (tableau?.tronque) avertir('Seules 5 000 réponses sont prises en compte.')
 */
export async function lireTableauStudia(
  admin: Admin,
  d: Demande,
): Promise<{ synthese: SyntheseStudia; reponses: ReponseResumee[]; erreur: boolean; tronque: boolean; illisibles: number } | null> {
  const cadre = lireCadre(d)
  if (!cadre) return null
  const { reponses, erreur, tronque, illisibles } = await lireReponses(admin, d.id)
  return {
    synthese: synthesePourStudia(reponses, cadre.fiche, cadre.catalogue),
    reponses: resumerReponses(reponses, cadre.fiche),
    erreur,
    tronque,
    illisibles,
  }
}
