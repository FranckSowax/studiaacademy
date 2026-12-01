import { openRouterChat, type OpenRouterMessage } from '@/lib/ai/openrouter'
import { extraireJson, MODELE_PAR_DEFAUT } from '@/lib/entreprise/analyse-ia'
import { controlerCatalogue, lireCatalogue, type Catalogue } from './catalogue'
import type { Fiche } from './fiche'
import { FAMILLES, INTERETS, LICENCES_IA, PISTES, SUITES } from './referentiels'

/** Modèle OpenRouter de la génération ; DIAGNOSTIC_GENERATION_MODEL permet d'en changer sans redéployer. */
export const modeleDiagnostic = () =>
  process.env.DIAGNOSTIC_GENERATION_MODEL?.trim() || process.env.ENTREPRISE_ANALYSIS_MODEL?.trim() || MODELE_PAR_DEFAUT
export const generationConfiguree = () => Boolean(process.env.OPENROUTER_API_KEY)

const MAX_TOKENS = 8000
const DELAI_MS = 100_000

const SYSTEME = `Tu prépares le questionnaire de diagnostic d'un atelier d'initiation pour Studia Academy, organisme de formation à Libreville (Gabon).
Tu écris le catalogue des tâches répétitives que les personnes de chaque département font chaque semaine.

Règles :
- 6 à 12 tâches visibles par département, en comptant les tâches universelles.
- Deux tâches universelles obligatoires, avec exactement ces identifiants : "emails" (« Lire et rédiger des e-mails ») et "reunions" (« Réunions et comptes rendus »), toutes deux avec d = ["*"].
- Chaque tâche est une ACTIVITÉ décrite avec les mots du métier et du secteur, jamais une solution : aucun nom d'outil ou de logiciel, pas de « IA », « automatiser », « automatique », « générer », « en un clic », « formule », « macro ».
- Libellé de 70 caractères au maximum, en français, sans émoji.
- "id" : minuscules, chiffres et tirets bas, unique.
- "d" : identifiants des départements où la tâche apparaît, pris UNIQUEMENT dans la liste fournie, ou ["*"].
- "kw" : 3 à 6 mots-clés en minuscules sans accents (synonymes, abréviations, termes locaux) pour reconnaître une tâche écrite librement.
- "pistes" : une à trois valeurs parmi ${PISTES.join(', ')}.
Écris aussi :
- "accroche" : une phrase qui relie le secteur à la chasse au temps perdu, 200 caractères au maximum, sans nommer de solution.
- "exemples_fonction" : 3 intitulés de poste plausibles dans cette entreprise.
- "interets_libelles" : pour les clés ${INTERETS.map((i) => i.id).join(', ')}, un libellé de 80 caractères au maximum adapté au secteur.

Réponds uniquement par un objet JSON de cette forme :
{"accroche":"…","exemples_fonction":["…","…","…"],"interets_libelles":{"chiffres":"…"},"taches":[{"id":"…","label":"…","d":["…"],"kw":["…","…","…"],"pistes":["…"]}]}`

const libelle = (liste: readonly { id: string; label: string }[], id: string) => liste.find((e) => e.id === id)?.label ?? id

/**
 * Messages envoyés au modèle. WHY: ni le nom de l'entreprise ni le contact ne partent chez le
 * fournisseur ; le secteur, l'activité et les départements suffisent à écrire le catalogue.
 */
export function construireMessages(fiche: Fiche, secteurLabel: string): OpenRouterMessage[] {
  const contexte = {
    secteur: secteurLabel,
    activite: fiche.activite,
    pays: 'Gabon',
    departements: fiche.departements.map((d) => ({ id: d.id, label: d.label, famille: libelle(FAMILLES, d.famille) })),
    suite_bureautique: libelle(SUITES, fiche.suite),
    licence: libelle(LICENCES_IA, fiche.licence_ia),
    logiciels_metier: fiche.logiciels || 'non précisé',
  }
  return [
    { role: 'system', content: SYSTEME },
    { role: 'user', content: JSON.stringify(contexte) },
  ]
}

export interface TraceGeneration {
  modele: string
  jetonsEntree: number | null
  jetonsSortie: number | null
  cout: number | null
}

export type ResultatGeneration =
  | { ok: true; catalogue: Catalogue; defauts: string[]; trace: TraceGeneration }
  | { ok: false; error: string }

/**
 * Fait écrire le catalogue de tâches par le modèle, puis le passe aux contrôles automatiques.
 * Un catalogue fautif est renvoyé avec ses défauts : l'admin le corrige à la main.
 *
 * @example
 * const r = await genererCatalogue(fiche, 'Industrie et BTP')
 * if (r.ok) enregistrer(r.catalogue, r.defauts, r.trace)
 */
export async function genererCatalogue(fiche: Fiche, secteurLabel: string): Promise<ResultatGeneration> {
  if (!generationConfiguree()) return { ok: false, error: 'La génération par modèle n’est pas configurée.' }
  const modele = modeleDiagnostic()
  let reponse: Awaited<ReturnType<typeof openRouterChat>>
  try {
    reponse = await openRouterChat({
      model: modele,
      messages: construireMessages(fiche, secteurLabel),
      temperature: 0.4,
      maxTokens: MAX_TOKENS,
      jsonObject: true,
      reasoning: { effort: 'low', exclude: true },
      timeoutMs: DELAI_MS,
    })
  } catch {
    return { ok: false, error: 'Le modèle est indisponible pour le moment.' }
  }

  const brut = extraireJson(reponse.content)
  if (!brut || typeof brut !== 'object') return { ok: false, error: 'Le modèle a renvoyé une réponse illisible.' }
  const lu = lireCatalogue(brut)
  if (!lu) return { ok: false, error: 'Le modèle a renvoyé un catalogue incomplet.' }

  // Un département inventé par le modèle est retiré plutôt que de bloquer toute la relecture.
  const connus = new Set(['*', ...fiche.departements.map((d) => d.id)])
  const catalogue: Catalogue = {
    ...lu,
    taches: lu.taches.map((t) => ({ ...t, d: t.d.filter((d) => connus.has(d)) })).filter((t) => t.d.length > 0),
  }
  return {
    ok: true,
    catalogue,
    defauts: controlerCatalogue(catalogue, fiche.departements),
    trace: {
      modele,
      jetonsEntree: reponse.usage?.promptTokens ?? null,
      jetonsSortie: reponse.usage?.completionTokens ?? null,
      cout: reponse.cost,
    },
  }
}
