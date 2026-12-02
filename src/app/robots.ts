import type { MetadataRoute } from 'next'
import { getAppConfig } from '@/lib/config/app-config'

// WHY: une seule source pour l'adresse du site, qui ignore aussi une variable laissée vide.
const BASE_URL = getAppConfig().brand.siteUrl

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin/',
        '/dashboard/',
        '/api/',
        '/bilan/',
        '/devis/',
        '/sondage/',
        '/panier',
        '/formations-ia/merci',
        '/formations-ia/inscription',
      ],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  }
}
