import { COOKIE_RETOUR, lireCookieRetour, lireRetour } from '@/lib/auth/retour'
import { cheminInterne, originePublique } from '@/lib/http/origine'
import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  // The `/auth/callback` route is required for the server-side auth flow implemented
  // by the SSR package. It exchanges an auth code for the user's session.
  // https://supabase.com/docs/guides/auth/server-side/nextjs
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const demande = requestUrl.searchParams.get('next')
  // Page d'où vient la personne : « ?next= » d'abord, sinon le cookie posé par
  // /login ou /signup avant le départ chez Google ou vers la boîte e-mail.
  const next = lireRetour(demande) ?? lireCookieRetour(request.headers.get('cookie')) ?? cheminInterne(demande)

  if (code) {
    const supabase = await createClient()
    await supabase.auth.exchangeCodeForSession(code)
  }

  // URL to redirect to after sign in process completes — public origin:
  // behind Railway's proxy, requestUrl.origin is the container's own address
  const reponse = NextResponse.redirect(`${originePublique(request)}${next}`)
  // Le retour ne sert qu'une fois.
  reponse.cookies.set(COOKIE_RETOUR, '', { path: '/', maxAge: 0 })
  return reponse
}
