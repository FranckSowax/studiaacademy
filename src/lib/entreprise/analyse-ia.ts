import { openRouterChat, type OpenRouterMessage } from '@/lib/ai/openrouter'
import type { DonneesSessionLive } from '@/lib/studia-live/pilotage'
import { enTexte, groupesVerbatims } from '@/lib/studia-live/suivi-regles'
import { normaliser } from './analyse'
import { CATALOGUE_B2B } from './catalogue'
import { PRESTATIONS } from './tarifs'

/**
 * Analyse des sessions d'une entreprise par un modèle de langage
 * (OpenRouter, modèle Z.ai « flash »), pour proposer de vraies formations
 * selon le secteur d'activité et les catalogues Studia Live / Studia Academy.
 *
 * Ce qui part vers OpenRouter : le secteur, l'effectif et la ville de
 * l'entreprise (jamais son nom), les indicateurs et les réponses des
 * sessions SANS IDENTITÉ — ni prénom, ni e-mail, ni identifiant. Les
 * textes libres sont en plus nettoyés des e-mails, des numéros de
 * téléphone et des prénoms des participants. Rien de tout cela n'est
 * journalisé ici.
 */

export const MODELE_PAR_DEFAUT = 'z-ai/glm-5.3-flash'
/** Modèle OpenRouter utilisé ; ENTREPRISE_ANALYSIS_MODEL permet d'en changer sans redéployer le code. */
export const modeleAnalyse = () => process.env.ENTREPRISE_ANALYSIS_MODEL?.trim() || MODELE_PAR_DEFAUT
export const analyseIaConfiguree = () => Boolean(process.env.OPENROUTER_API_KEY)

const MAX_REPONSES_PAR_ACTIVITE = 30
const MAX_CARACTERES_REPONSE = 240
const BUDGET_CONTEXTE = 60_000
const MAX_TOKENS_REPONSE = 8000
const DELAI_ANALYSE_MS = 100_000

// ---------- Anonymisation ----------

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi
const TELEPHONE = /(?:\+?\d[\s.-]?){8,}/g
const echapper = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Retire d'un texte libre ce qui peut identifier quelqu'un : e-mails,
 * numéros de téléphone et prénoms des participants de la session.
 */
export function anonymiserTexte(texte: unknown, prenoms: string[]): string {
  let t = enTexte(texte).replace(EMAIL, '[e-mail]').replace(TELEPHONE, '[téléphone]')
  for (const p of prenoms) {
    if (p.length < 3) continue
    t = t.replace(new RegExp(`(?<![\\p{L}])${echapper(p)}(?![\\p{L}])`, 'giu'), '[participant]')
  }
  return t.replace(/\s+/g, ' ').trim().slice(0, MAX_CARACTERES_REPONSE)
}

// ---------- Contexte envoyé au modèle ----------

export interface FormationCatalogue {
  id: string
  titre: string
  description: string | null
  niveau: string | null
  duree: string | null
  secteur: string | null
  /** Formation animée sur Studia Live. */
  studia_live: boolean
}

export interface SessionAAnalyser {
  titre: string
  formation: string | null
  date: string | null
  donnees: DonneesSessionLive | null
}

interface ActiviteContexte {
  titre: string
  type: string
  /** QCM : répartition des choix. Autres activités : réponses sans identité. */
  reponses: string[] | { reponse: string; nombre: number }[]
}

function activitesDeSession(d: DonneesSessionLive, prenoms: string[], plafond: number): ActiviteContexte[] {
  const parActivite = new Map<string, { titre: string; type: string; ordre: number; qcm: boolean; textes: string[] }>()
  const ajouter = (id: string, titre: unknown, type: unknown, ordre: unknown, texte: unknown, qcm: boolean) => {
    const propre = anonymiserTexte(texte, prenoms)
    if (!propre) return
    const a = parActivite.get(id) ?? { titre: enTexte(titre), type: enTexte(type), ordre: typeof ordre === 'number' ? ordre : 0, qcm, textes: [] }
    a.textes.push(propre)
    a.qcm = a.qcm || qcm
    parActivite.set(id, a)
  }
  for (const p of d.participants ?? []) {
    for (const r of p.reponses ?? []) ajouter(r.activite_id, r.titre, r.type, r.ordre, r.texte, r.correct !== null && r.correct !== undefined)
  }
  for (const a of d.reponses_anonymes ?? []) {
    for (const r of a.reponses ?? []) ajouter(a.activite_id, a.titre, a.type, a.ordre, r, false)
  }

  return [...parActivite.values()]
    .sort((a, b) => a.ordre - b.ordre)
    .map((a) => {
      if (a.qcm) {
        const compte = new Map<string, number>()
        for (const t of a.textes) compte.set(t, (compte.get(t) ?? 0) + 1)
        const repartition = [...compte.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([reponse, nombre]) => ({ reponse, nombre }))
        return { titre: a.titre, type: a.type, reponses: repartition }
      }
      return { titre: a.titre, type: a.type, reponses: [...new Set(a.textes)].slice(0, plafond) }
    })
}

function sessionPourContexte(s: SessionAAnalyser, plafond: number) {
  const d = s.donnees
  if (!d) return null
  const i = d.indicateurs
  const prenoms = [...new Set((d.participants ?? []).map((p) => enTexte(p.prenom).trim()).filter(Boolean))]
  return {
    titre: s.titre,
    formation: s.formation,
    date: s.date,
    participants: (d.participants ?? []).length,
    indice_sur_100: i?.indice ?? null,
    reussite_pct: i?.acquisition?.reussite_moy ?? null,
    participation_pct: i?.engagement?.participation_moy ?? null,
    satisfaction_sur_5: i?.satisfaction?.moyenne ?? null,
    synthese_formateur: anonymiserTexte(i?.synthese, prenoms) || null,
    themes: (i?.themes ?? []).map((t) => ({
      titre: enTexte(t.titre),
      reussite_pct: t.taux,
      questions: (t.questions ?? []).slice(0, 8).map((q) => ({ titre: enTexte(q.titre), reussite_pct: q.taux })),
    })),
    recommandations_formateur: (i?.recommandations ?? []).map((r) => ({
      type: r.type, axe: enTexte(r.axe) || null, texte: anonymiserTexte(r.texte, prenoms),
    })),
    exercices_sans_puis_avec_ia: (i?.impact?.exercices ?? []).map((e) => ({
      titre: enTexte(e.titre), minutes_sans_ia: e.sans, minutes_avec_ia: e.avec, gain_pct: e.gain,
    })),
    activites: activitesDeSession(d, prenoms, plafond),
    commentaires_de_satisfaction: groupesVerbatims(i?.satisfaction?.verbatims).map((g) => ({
      question: g.titre, textes: g.textes.slice(0, plafond).map((t) => anonymiserTexte(t, prenoms)),
    })),
  }
}

export interface ContexteIA {
  /** Objet envoyé au modèle. */
  contexte: Record<string, unknown>
  /** Référence courte (A1, A2…) → identifiant de la formation en ligne. */
  references: Map<string, FormationCatalogue>
  sessions: number
}

/**
 * Assemble le contexte envoyé au modèle. Les formations en ligne
 * reçoivent une référence courte (A1, A2…) : le modèle ne manipule
 * aucun identifiant de la base.
 */
export function construireContexteIA(source: {
  entreprise: { secteur: string | null; effectif_estime: string | null; ville: string | null }
  sessions: SessionAAnalyser[]
  formations: FormationCatalogue[]
}): ContexteIA {
  const references = new Map<string, FormationCatalogue>()
  const enLigne = source.formations.slice(0, 80).map((f, n) => {
    const ref = `A${n + 1}`
    references.set(ref, f)
    return {
      ref, titre: f.titre, description: (f.description ?? '').replace(/\s+/g, ' ').slice(0, 220) || null, niveau: f.niveau, duree: f.duree,
      secteur: f.secteur, animee_sur_studia_live: f.studia_live,
    }
  })
  const assembler = (plafond: number) => {
    const sessions = source.sessions.map((s) => sessionPourContexte(s, plafond)).filter(Boolean)
    return {
      entreprise: { secteur: source.entreprise.secteur, effectif: source.entreprise.effectif_estime, ville: source.entreprise.ville },
      sessions,
      catalogue_studia_academy_en_ligne: enLigne,
      catalogue_formations_entreprise: CATALOGUE_B2B.map((f) => ({ ref: f.ref, titre: f.titre, format: f.format, duree: f.duree, niveau: f.niveau })),
      formats_studia_live_en_presentiel: PRESTATIONS.filter((p) => p.mode === 'seance').map((p) => ({
        code: p.code, libelle: p.libelle, duree: p.duree, participants_max_par_groupe: p.tailleMax,
      })),
    }
  }
  // Si le contexte est trop long, on garde moins de réponses par activité plutôt que de couper des sessions.
  let plafond = MAX_REPONSES_PAR_ACTIVITE
  let contexte = assembler(plafond)
  while (JSON.stringify(contexte).length > BUDGET_CONTEXTE && plafond > 3) {
    plafond = Math.floor(plafond / 2)
    contexte = assembler(plafond)
  }
  return { contexte, references, sessions: contexte.sessions.length }
}

// ---------- Prompt ----------

export const PROMPT_SYSTEME = `Tu es conseiller pédagogique chez Studia Academy, organisme de formation à Libreville (Gabon), spécialisé dans l'IA au travail et les outils numériques. Studia Academy anime des formations en présentiel avec Studia Live (quiz, exercices chronométrés avec et sans IA, questions ouvertes) et propose des formations en ligne.

On te donne, en JSON : le secteur d'activité d'une entreprise cliente, les résultats de ses sessions de formation passées (indicateurs, taux de réussite par thème, réponses des participants sans identité, commentaires) et nos catalogues.

Ta mission : dresser un bilan honnête pour la direction de l'entreprise, puis proposer les formations qui feront le plus progresser ses équipes.

Méthode :
1. Lis les réponses ouvertes et les exercices : ils montrent les vrais usages, les blocages et les attentes, mieux que les seuls taux.
2. Repère ce qui est acquis et ce qui ne l'est pas, en t'appuyant sur des chiffres du JSON.
3. Propose 3 à 6 formations, de la plus utile à la moins utile. Pour chacune, choisis :
   - "en_ligne" : une formation de catalogue_studia_academy_en_ligne, avec sa "ref" exacte ;
   - "entreprise" : une formation de catalogue_formations_entreprise, avec sa "ref" exacte ;
   - "sur_mesure" : une formation à créer, quand aucun catalogue ne répond au besoin. Elle doit être concrète et pensée pour le métier du secteur (cas d'usage, documents et situations réels de ce secteur), pas un intitulé générique.
4. Pour chaque formation en présentiel ou sur mesure, indique le "format" le plus adapté parmi les codes de formats_studia_live_en_presentiel.

Règles strictes :
- N'invente aucune référence : une "ref" absente des catalogues est interdite.
- Ne cite jamais une réponse mot pour mot et ne désigne jamais une personne : parle des équipes, des participants, d'une partie du groupe.
- N'invente aucun chiffre : n'utilise que ceux du JSON.
- Si les sessions sont peu nombreuses ou peu remplies, dis-le dans la synthèse plutôt que de sur-interpréter.
- Écris en français, sobrement, sans superlatif ni jargon. Pas de prix.

Réponds uniquement par un objet JSON de cette forme, sans texte autour :
{
  "synthese": "3 à 5 phrases pour la direction",
  "points_forts": ["2 à 4 constats appuyés sur un chiffre"],
  "axes_de_progres": ["2 à 4 constats appuyés sur un chiffre"],
  "formations": [
    {
      "type": "en_ligne | entreprise | sur_mesure",
      "ref": "référence du catalogue, ou null pour sur_mesure",
      "titre": "titre de la formation",
      "pourquoi": "1 à 2 phrases reliant la formation aux résultats observés",
      "objectifs": ["2 à 4 objectifs concrets, commençant par un verbe"],
      "format": "code de format, ou null pour une formation en ligne",
      "public": "qui dans l'entreprise est concerné",
      "priorite": 1
    }
  ]
}
"priorite" vaut 1 (à faire en premier), 2 ou 3.`

export function construireMessages(contexte: Record<string, unknown>): OpenRouterMessage[] {
  return [
    { role: 'system', content: PROMPT_SYSTEME },
    { role: 'user', content: JSON.stringify(contexte) },
  ]
}

// ---------- Lecture de la réponse ----------

export interface PropositionIA {
  type: 'catalogue' | 'sur_mesure'
  catalogue_ref: string | null
  formation_id: string | null
  titre: string
  justification: string
  score: number
  details: { objectifs: string[]; format: string | null; public: string | null }
}

export interface AnalyseIA {
  synthese: string
  points_forts: string[]
  axes_de_progres: string[]
  propositions: PropositionIA[]
}

const FORMATS = new Set(PRESTATIONS.filter((p) => p.mode === 'seance').map((p) => p.code))
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const liste = (v: unknown, max: number, taille: number) =>
  (Array.isArray(v) ? v : []).map((x) => texte(x, taille)).filter(Boolean).slice(0, max)

/**
 * Extrait l'objet JSON d'une réponse, même entourée de texte ou d'un bloc
 * de code. Si la réponse a été coupée en cours de route (limite de
 * longueur), on récupère ce qui était complet : on referme le tableau et
 * l'objet après la dernière formation entière.
 */
function extraireJson(contenu: string): unknown {
  const debut = contenu.indexOf('{')
  if (debut === -1) return null
  const corps = contenu.slice(debut)
  const fin = corps.lastIndexOf('}')
  if (fin > 0) {
    try {
      return JSON.parse(corps.slice(0, fin + 1))
    } catch {
      // réponse coupée ou suivie de texte : on tente la réparation ci-dessous
    }
  }
  let coupe = corps.length
  for (let essai = 0; essai < 12; essai++) {
    coupe = corps.lastIndexOf('}', coupe - 1)
    if (coupe <= 0) break
    for (const fermeture of [']}', '}']) {
      try {
        return JSON.parse(corps.slice(0, coupe + 1) + fermeture)
      } catch {
        // on recule encore
      }
    }
  }
  return null
}

/** Premier champ renseigné parmi plusieurs noms possibles : un modèle ne respecte pas toujours les clés demandées. */
const champ = (o: Record<string, unknown>, ...noms: string[]) => noms.map((n) => o[n]).find((v) => v !== undefined && v !== null)

/** Pourquoi une réponse est inutilisable, sans rien révéler de son contenu. */
export function diagnostiquerReponse(contenu: string): 'vide' | 'json_illisible' | 'sans_formation' | 'ok' {
  if (contenu.trim() === '') return 'vide'
  const brut = extraireJson(contenu)
  if (!brut || typeof brut !== 'object') return 'json_illisible'
  const r = brut as Record<string, unknown>
  return Array.isArray(champ(r, 'formations', 'propositions', 'recommandations')) ? 'ok' : 'sans_formation'
}

/**
 * Valide la réponse du modèle. Tout ce qui sort du contrat est écarté :
 * une référence inconnue ne devient jamais une formation du catalogue,
 * elle est requalifiée en sur mesure. Renvoie null si la réponse est
 * inutilisable.
 */
export function lireReponseIA(contenu: string, references: Map<string, FormationCatalogue>): AnalyseIA | null {
  const brut = extraireJson(contenu)
  if (!brut || typeof brut !== 'object') return null
  const r = brut as Record<string, unknown>
  // La synthèse peut manquer (réponse coupée) : les formations restent utilisables.
  const synthese = texte(champ(r, 'synthese', 'synthèse', 'bilan'), 1200)
  const formations = champ(r, 'formations', 'propositions', 'recommandations')
  if (!Array.isArray(formations)) return null

  const vues = new Set<string>()
  const propositions: PropositionIA[] = []
  for (const f of formations.slice(0, 8)) {
    if (!f || typeof f !== 'object') continue
    const p = f as Record<string, unknown>
    const ref = texte(champ(p, 'ref', 'reference', 'référence'), 20).toUpperCase()
    const justification = texte(champ(p, 'pourquoi', 'justification', 'raison'), 600)
    const priorite = typeof p.priorite === 'number' && p.priorite >= 1 && p.priorite <= 3 ? Math.round(p.priorite) : 2
    const format = FORMATS.has(texte(p.format, 40)) ? texte(p.format, 40) : null
    const details = { objectifs: liste(p.objectifs, 4, 200), format, public: texte(p.public, 200) || null }
    const score = (4 - priorite) * 10

    // WHY: on se fie à la référence, pas au « type » annoncé — c'est elle qui prouve
    // que la formation existe. Les deux catalogues n'ont aucune référence commune (A… / F…).
    const enLigne = references.get(ref)
    const entreprise = enLigne ? undefined : CATALOGUE_B2B.find((c) => c.ref === ref)
    let proposition: PropositionIA | null = null
    if (enLigne) {
      proposition = {
        type: 'catalogue', catalogue_ref: `formation:${enLigne.id}`, formation_id: enLigne.id, titre: enLigne.titre.slice(0, 200),
        justification, score, details: { ...details, format: null },
      }
    } else if (entreprise) {
      proposition = { type: 'catalogue', catalogue_ref: entreprise.ref, formation_id: null, titre: entreprise.titre, justification, score, details }
    } else {
      const titre = texte(p.titre, 180).replace(/^sur mesure\s*:\s*/i, '')
      if (titre) proposition = { type: 'sur_mesure', catalogue_ref: null, formation_id: null, titre: `Sur mesure : ${titre}`, justification, score, details }
    }
    if (!proposition || !justification) continue
    const cle = proposition.catalogue_ref ?? normaliser(proposition.titre)
    if (vues.has(cle)) continue
    vues.add(cle)
    propositions.push(proposition)
  }
  if (propositions.length === 0) return null

  return {
    synthese,
    points_forts: liste(champ(r, 'points_forts', 'forces'), 4, 300),
    axes_de_progres: liste(champ(r, 'axes_de_progres', 'axes_de_progrès', 'axes'), 4, 300),
    propositions: propositions.slice(0, 6),
  }
}

/**
 * Appelle le modèle et valide sa réponse. Ne lève jamais : renvoie null
 * si OpenRouter n'est pas configuré, ne répond pas, ou répond hors contrat
 * (l'appelant se replie alors sur l'analyse par règles).
 */
export async function analyserParIA(
  contexte: ContexteIA,
): Promise<{ analyse: AnalyseIA; modele: string } | { analyse: null; raison: 'non_configure' | 'aucune_session' | 'appel' | 'reponse' }> {
  if (!analyseIaConfiguree()) return { analyse: null, raison: 'non_configure' }
  if (contexte.sessions === 0) return { analyse: null, raison: 'aucune_session' }
  const modele = modeleAnalyse()
  try {
    const reponse = await openRouterChat({
      model: modele,
      messages: construireMessages(contexte.contexte),
      temperature: 0.3,
      // WHY: un modèle « flash » qui raisonne compte son raisonnement dans la limite ;
      // trop basse, elle laisse une réponse vide ou coupée au milieu du JSON.
      maxTokens: MAX_TOKENS_REPONSE,
      jsonObject: true,
      reasoning: { effort: 'low', exclude: true },
      timeoutMs: DELAI_ANALYSE_MS,
    })
    const analyse = lireReponseIA(reponse.content, contexte.references)
    if (!analyse) {
      // Diagnostic sans contenu : nature du défaut, raison de fin et taille de la réponse.
      console.error(
        `[entreprises] analyse IA : réponse hors contrat (${diagnostiquerReponse(reponse.content)}, fin=${reponse.finishReason ?? 'inconnue'}, ` +
          `${reponse.content.length} caractères, ${reponse.usage?.completionTokens ?? '?'} jetons)`,
      )
      return { analyse: null, raison: 'reponse' }
    }
    return { analyse, modele }
  } catch (e) {
    // Le message d'erreur du client OpenRouter ne contient jamais le dialogue envoyé.
    console.error(`[entreprises] analyse IA : ${e instanceof Error ? e.message : 'appel impossible'}`)
    return { analyse: null, raison: 'appel' }
  }
}
