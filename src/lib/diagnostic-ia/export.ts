import { BOM, celluleCsv } from '@/lib/studia-live/export-csv'
import type { Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import { DESTINATAIRES, DIFFICULTES, DUREES, FORMES, FREQUENCES, INTERETS, NIVEAUX_IA, SOUHAITS, SOURCES } from './referentiels'
import type { LigneReponse } from './reponses-lecture'

/**
 * Exports des réponses d'un diagnostic, pour l'équipe Studia uniquement : ils contiennent les
 * fonctions et les textes libres. À ne servir que derrière requireAdmin().
 */

const SEPARATEUR = ';'
const FIN_DE_LIGNE = '\r\n'
const JOINTURE = ' | '
const SLUG_MAX = 40

const EN_TETE = [
  'Reçue le (UTC)', 'Département', 'Fonction', 'Niveau', 'Tâche', 'Tâche libre', 'Fréquence', 'Durée', 'Heures par an', 'Potentiel',
  'Sources', 'Difficultés', 'Forme', 'Destinataires', 'Souhaits', 'Résultat idéal', 'Intérêts', 'Formats', 'Freins', 'Question',
  'Incohérente', 'Envois',
]

type Referentiel = readonly { id: string | number; label: string }[]

/** Libellé d'un identifiant ; l'identifiant lui-même s'il a quitté le référentiel, vide s'il est absent. */
const libelle = (referentiel: Referentiel, id: string | number | null | undefined) =>
  referentiel.find((e) => e.id === id)?.label ?? (id === null || id === undefined ? '' : String(id))
const libelles = (referentiel: Referentiel, ids: readonly string[]) => ids.map((id) => libelle(referentiel, id)).join(JOINTURE)
const ouiNon = (v: boolean) => (v ? 'oui' : 'non')
/** @example horodatage('2026-12-01T08:15:30.000Z') // '2026-12-01 08:15' */
const horodatage = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const ligne = (cellules: unknown[]) => cellules.map(celluleCsv).join(SEPARATEUR)

function departement(r: LigneReponse, fiche: Fiche): string {
  const connu = fiche.departements.find((d) => d.id === r.departement_id)
  if (connu) return connu.label
  const libre = r.contenu.deptLibre || r.departement_libre
  return libre ? `Autre : ${libre}` : 'Autre'
}

/**
 * Fichier CSV pour Excel français (BOM, « ; », CRLF) : une ligne par tâche, la réponse répétée
 * sur chacune. WHY: chaque cellule passe par `celluleCsv`, qui neutralise un texte libre
 * commençant par = + - @ — sinon Excel l'exécuterait comme une formule.
 *
 * @example
 * new Response(exporterCsv(reponses, diagnostic.fiche, catalogue), { headers: { 'Content-Type': 'text/csv; charset=utf-8' } })
 */
export function exporterCsv(reponses: LigneReponse[], fiche: Fiche, catalogue: Catalogue): string {
  const interets: Referentiel = INTERETS.map((i) => ({ id: i.id, label: catalogue.interets_libelles[i.id] ?? i.label }))
  const lignes = [ligne(EN_TETE)]
  for (const r of reponses) {
    const c = r.contenu
    for (const t of c.tasks) {
      lignes.push(
        ligne([
          horodatage(r.recue_le), departement(r, fiche), c.fonction, libelle(NIVEAUX_IA, c.level), t.label, ouiNon(t.custom === true),
          libelle(FREQUENCES, t.freq), libelle(DUREES, t.dur), t.hours, t.potential,
          libelles(SOURCES, t.source), libelles(DIFFICULTES, t.pain), libelle(FORMES, t.format), libelles(DESTINATAIRES, t.audience),
          libelles(SOUHAITS, t.wish), t.ideal, libelles(interets, c.interests), c.formatPref.join(JOINTURE), c.brakes.join(JOINTURE),
          c.question, ouiNon(r.incoherente), r.envois,
        ]),
      )
    }
  }
  return BOM + lignes.join(FIN_DE_LIGNE) + FIN_DE_LIGNE
}

/**
 * Fichier JSON : le contenu de chaque réponse avec sa date, son incohérence et son nombre d'envois.
 * WHY: l'identifiant de navigateur (`cid`) ne sert qu'à repérer les doublons à la collecte ; il
 * ne sort jamais de la base.
 *
 * @example
 * new Response(exporterJson(reponses), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
 */
export function exporterJson(reponses: LigneReponse[]): string {
  const sansCid = (contenu: object) => Object.fromEntries(Object.entries(contenu).filter(([cle]) => cle !== 'cid'))
  return JSON.stringify(
    reponses.map((r) => ({ ...sansCid(r.contenu), recue_le: r.recue_le, incoherente: r.incoherente, envois: r.envois })),
    null,
    2,
  )
}

/**
 * Nom de fichier sûr pour un en-tête Content-Disposition : lettres ASCII, chiffres et tirets.
 *
 * @example
 * nomFichier('Brasserie du Nord', 'csv') // 'diagnostic-brasserie-du-nord-2026-12-01.csv'
 */
export function nomFichier(nomEntreprise: string, extension: 'csv' | 'json', jour: Date = new Date()): string {
  const slug = nomEntreprise
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '')
  return `diagnostic-${slug || 'entreprise'}-${jour.toISOString().slice(0, 10)}.${extension}`
}
