import { validerFichier } from './ressources-regles'

/**
 * Envoi des ressources depuis le formulaire de l'admin (navigateur).
 *
 * Un fichier par requête : Next limite la taille du corps des requêtes qui
 * traversent le middleware, et plusieurs fichiers ensemble la dépassent vite.
 * Aucune dépendance au DOM : `envoyer` (fetch) est injectable pour les tests.
 */

export const MESSAGE_SESSION_EXPIREE = 'Votre session a expiré. Rechargez la page et reconnectez-vous.'
export const MESSAGE_PLUSIEURS_FICHIERS = 'Pour plusieurs fichiers, choisissez la rubrique Documents et laissez le texte et les demandes vides.'
const MESSAGE_RESEAU = 'Envoi impossible. Vérifiez la connexion et réessayez.'

export interface SaisieRessource {
  groupe: string
  titre: string
  texte: string
  demandes: string
}

export interface BilanEnvoi {
  ajoutees: number
  erreurs: string[]
}

/**
 * Plusieurs fichiers = une ressource par fichier, titrée par son nom : le
 * texte et les demandes n'auraient nulle part où aller. Renvoie le message
 * de refus, ou null si l'envoi est permis.
 */
export function refusEnvoiGroupe(saisie: SaisieRessource, nombreFichiers: number): string | null {
  if (nombreFichiers < 2) return null
  const permis = saisie.groupe === 'documents' && !saisie.texte.trim() && !saisie.demandes.trim()
  return permis ? null : MESSAGE_PLUSIEURS_FICHIERS
}

type Envoyer = (url: string, init: { method: 'POST'; body: FormData }) => Promise<Response>
type Issue = { ok: true } | { ok: false; error: string; arret: boolean }

async function envoyerUne(envoyer: Envoyer, url: string, corps: FormData): Promise<Issue> {
  let reponse: Response
  try {
    reponse = await envoyer(url, { method: 'POST', body: corps })
  } catch {
    return { ok: false, error: MESSAGE_RESEAU, arret: true }
  }
  // Session expirée : la garde admin redirige vers la connexion, et c'est une page HTML qui revient.
  if (reponse.redirected || !(reponse.headers.get('content-type') ?? '').includes('application/json')) {
    return { ok: false, error: MESSAGE_SESSION_EXPIREE, arret: true }
  }
  try {
    const r = (await reponse.json()) as { ok?: boolean; error?: string }
    return r.ok === true ? { ok: true } : { ok: false, error: r.error || 'Enregistrement impossible. Réessayez dans un instant.', arret: false }
  } catch {
    return { ok: false, error: MESSAGE_SESSION_EXPIREE, arret: true }
  }
}

/**
 * Envoie la ressource saisie : une requête sans fichier, ou une requête par
 * fichier, l'une après l'autre. S'arrête à la première panne de réseau ou
 * session expirée ; les autres erreurs n'empêchent pas les fichiers suivants.
 */
export async function envoyerRessources({
  url, espaceId, saisie, fichiers, envoyer = (u, init) => fetch(u, init),
}: {
  url: string
  espaceId: string
  saisie: SaisieRessource
  fichiers: File[]
  envoyer?: Envoyer
}): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { ajoutees: 0, erreurs: [] }
  const plusieurs = fichiers.length > 1
  const corps = (fichier: File | null) => {
    const f = new FormData()
    f.set('espace_id', espaceId)
    f.set('groupe', saisie.groupe)
    // Plusieurs fichiers : titre vide, le serveur titre chaque ressource par le nom de son fichier.
    f.set('titre', plusieurs ? '' : saisie.titre)
    f.set('texte', saisie.texte)
    f.set('demandes', saisie.demandes)
    if (fichier) f.set('fichier', fichier)
    return f
  }

  for (const fichier of fichiers.length > 0 ? fichiers : [null]) {
    const prefixe = fichier && plusieurs ? `${fichier.name} : ` : ''
    const controle = fichier ? validerFichier(fichier) : null
    if (controle && !controle.ok) {
      bilan.erreurs.push(`${fichier?.name} : ${controle.error}`)
      continue
    }
    const issue = await envoyerUne(envoyer, url, corps(fichier))
    if (issue.ok) {
      bilan.ajoutees++
      continue
    }
    bilan.erreurs.push(issue.arret ? issue.error : `${prefixe}${issue.error}`)
    if (issue.arret) break
  }
  return bilan
}

/** Message final : le nombre de ressources ajoutées, puis les erreurs. */
export function messageBilan(bilan: BilanEnvoi): { ok: boolean; texte: string } {
  const n = bilan.ajoutees
  const compte = n > 0 ? `${n} ressource${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.` : ''
  return { ok: bilan.erreurs.length === 0, texte: [compte, ...bilan.erreurs].filter(Boolean).join(' ') }
}
