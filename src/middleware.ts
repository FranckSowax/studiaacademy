import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { estHoteTechnique } from '@/lib/seo/hosts'

export async function middleware(request: NextRequest) {
  const response = await updateSession(request)
  // WHY: le domaine Railway sert le même site que www.studia.academy ; sans cette consigne,
  // Google l'indexe en doublon.
  const hote = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (estHoteTechnique(hote)) response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
