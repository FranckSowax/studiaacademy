import { NextResponse } from 'next/server'
import { avecRetour, lireRetour, PARAM_RETOUR } from '@/lib/auth/retour'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { estFicheFormateurActive, ficheFormateur } from '@/lib/studia-live/formateur'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /auth/apres-connexion — choisit l'espace d'arrivée du compte qui
 * vient de se connecter, entièrement côté serveur :
 *  - « ?redirect=<chemin du site> » : la page d'où vient la personne ;
 *  - formateur désigné par un administrateur : /professeur ;
 *  - compte « pro » : /pro ;
 *  - sinon : /dashboard.
 *
 * WHY: la page de connexion y arrive par une navigation complète. La
 * session vient d'être posée en cookies par le navigateur ; la relire
 * ici, dans une requête neuve, évite de dépendre d'un appel
 * intermédiaire entre la connexion et la redirection.
 * Location relative : derrière le proxy, request.url porte l'adresse
 * interne du conteneur.
 */
export async function GET(request?: Request) {
  const vers = (chemin: string) =>
    new NextResponse(null, { status: 307, headers: { Location: chemin, 'Cache-Control': 'no-store' } })

  // WHY: seule la partie « ?redirect= » de request.url est lue ; son origine
  // (adresse interne du conteneur) ne sert jamais.
  const retour = request ? lireRetour(new URL(request.url).searchParams.get(PARAM_RETOUR)) : null

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return vers(avecRetour('/login', retour))
  // La page d'où vient la personne passe avant l'espace par défaut de son compte.
  if (retour) return vers(retour)

  let formateur = false
  try {
    const fiche = await ficheFormateur(createAdminClient(), {
      id: user.id,
      email: user.email ?? null,
      emailConfirme: Boolean(user.email_confirmed_at),
    })
    formateur = estFicheFormateurActive(fiche)
  } catch {
    // Fiche illisible : on retombe sur le type de compte, jamais sur une erreur.
  }
  if (formateur) return vers('/professeur')

  const { data: profil } = await supabase
    .from('profiles')
    .select('account_type')
    .eq('id', user.id)
    .maybeSingle()
  const type = profil?.account_type
  // WHY: le type « teacher » n'ouvre plus l'espace formateur (réservé aux
  // formateurs désignés) ; un ancien professeur y accède depuis son tableau de bord.
  return vers(type === 'pro' ? '/pro' : '/dashboard')
}
