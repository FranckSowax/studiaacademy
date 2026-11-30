// ============================================
// Retour à la page d'origine après connexion — règles pures (sans E/S)
// ============================================
// Les pages qui demandent un compte envoient vers /login?redirect=<chemin>.
// Ce chemin n'est suivi que s'il reste sur le site.

/** Paramètre d'adresse lu par /login et /signup. */
export const PARAM_RETOUR = 'redirect'
/**
 * Cookie qui garde le chemin pendant un aller-retour hors du site (Google,
 * lien de confirmation reçu par e-mail).
 * WHY: l'adresse de retour donnée au fournisseur d'identité doit rester
 * exactement celle déclarée ; on n'y ajoute donc aucun paramètre.
 */
export const COOKIE_RETOUR = 'studia_retour'
export const COOKIE_RETOUR_DUREE_S = 3600

const LONGUEUR_MAX = 500
const BASE = 'https://studia.invalid'
/** Pages vers lesquelles revenir n'a pas de sens (boucle de connexion). */
const SANS_RETOUR = ['/login', '/signup', '/forgot-password', '/auth']

/**
 * Chemin de retour sûr, ou null : relatif au site, jamais une autre origine,
 * jamais une page de connexion.
 *
 * @example
 * lireRetour('/cadeau/abc')        // '/cadeau/abc'
 * lireRetour('//evil.example')     // null
 * lireRetour('/login?redirect=/x') // null
 */
export function lireRetour(brut: string | null | undefined): string | null {
  if (!brut || brut.length > LONGUEUR_MAX) return null
  if (!brut.startsWith('/') || brut.startsWith('//') || brut.includes('\\')) return null
  // Espaces et caractères de contrôle : certains navigateurs les retirent
  // avant de résoudre l'adresse (« /\t/evil.example »).
  if (/[\s\u0000-\u001f\u007f]/.test(brut)) return null
  let url: URL
  try {
    url = new URL(brut, BASE)
  } catch {
    return null
  }
  if (url.origin !== BASE) return null
  if (SANS_RETOUR.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return null
  return brut
}

/**
 * Adresse d'une page de connexion qui ramènera à `retour`.
 *
 * @example
 * avecRetour('/login', '/cadeau/abc') // '/login?redirect=%2Fcadeau%2Fabc'
 * avecRetour('/signup', null)         // '/signup'
 */
export function avecRetour(page: string, retour: string | null | undefined): string {
  const sur = lireRetour(retour)
  if (!sur) return page
  const separateur = page.includes('?') ? '&' : '?'
  return `${page}${separateur}${PARAM_RETOUR}=${encodeURIComponent(sur)}`
}

/** Valeur de `document.cookie` qui pose (ou efface, si `retour` est null) le cookie de retour. */
export function cookieRetour(retour: string | null): string {
  const sur = lireRetour(retour)
  return sur
    ? `${COOKIE_RETOUR}=${encodeURIComponent(sur)}; Path=/; Max-Age=${COOKIE_RETOUR_DUREE_S}; SameSite=Lax`
    : `${COOKIE_RETOUR}=; Path=/; Max-Age=0; SameSite=Lax`
}

/** Chemin de retour gardé dans l'en-tête `Cookie` d'une requête, ou null. */
export function lireCookieRetour(enTete: string | null | undefined): string | null {
  for (const morceau of (enTete ?? '').split(';')) {
    const [nom, ...reste] = morceau.trim().split('=')
    if (nom !== COOKIE_RETOUR) continue
    try {
      return lireRetour(decodeURIComponent(reste.join('=')))
    } catch {
      return null
    }
  }
  return null
}
