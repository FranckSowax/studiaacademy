import type { MetadataRoute } from 'next'
import { formationsIA } from '@/lib/formations-ia'
import { SECTEURS } from '@/lib/secteurs'
import { aiServices } from '@/lib/ai-services/definitions'
import { getAppConfig } from '@/lib/config/app-config'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lireConcoursPublies } from '@/lib/concours/service'

// WHY: une seule source pour l'adresse du site, qui ignore aussi une variable laissée vide.
const BASE_URL = getAppConfig().brand.siteUrl

/**
 * Formations en ligne publiées, lues en base.
 *
 * WHY: une panne de la base ne doit pas faire tomber tout le sitemap ; on renvoie alors
 * les pages fixes seules.
 */
async function formationsEnLigneRoutes(): Promise<MetadataRoute.Sitemap> {
  try {
    const supabase = await createClient()
    // WHY: une préparation rattachée à une fiche concours n'a pas de page à elle
    // (elle renvoie vers /concours/<slug>). Avant la migration formations_concours,
    // la colonne manque : on relit sans le filtre.
    const avecFiltre = await supabase
      .from('formations')
      .select('slug, updated_at, created_at')
      .eq('is_published', true)
      .is('concours_id', null)
    const { data } = avecFiltre.error
      ? await supabase.from('formations').select('slug, updated_at, created_at').eq('is_published', true)
      : avecFiltre
    return (data ?? []).map((f) => ({
      url: `${BASE_URL}/formations/en-ligne/${f.slug}`,
      lastModified: new Date(f.updated_at ?? f.created_at ?? Date.now()),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }))
  } catch {
    return []
  }
}

/** Fiches concours publiées ; une panne de la base renvoie une liste vide. */
async function concoursRoutes(): Promise<MetadataRoute.Sitemap> {
  try {
    const liste = await lireConcoursPublies(createAdminClient())
    return (liste ?? []).map((c) => ({
      url: `${BASE_URL}/concours/${c.slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }))
  } catch {
    return []
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    '',
    '/formations-ia',
    '/formations-ia/entreprises',
    '/formations',
    '/formations/en-ligne',
    '/formations/presentiel',
    '/outils',
    '/entreprise/diagnostic',
    '/institut-francais',
    '/studia-labs',
    '/concours',
    '/formateurs',
    '/contact',
    '/about',
    '/pricing',
  ].map((path) => ({
    url: `${BASE_URL}${path}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: path === '' ? 1 : path.startsWith('/formations-ia') ? 0.9 : 0.7,
  }))

  const formationRoutes = formationsIA.map((f) => ({
    url: `${BASE_URL}/formations-ia/${f.slug}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.9,
  }))

  // Fiches des formations « Boostez votre métier », une par secteur.
  const metierRoutes = SECTEURS.map((s) => ({
    url: `${BASE_URL}/entreprise/secteur/${s.slug}`,
    lastModified: new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }))

  const outilRoutes = aiServices.map((s) => ({
    url: `${BASE_URL}/outils/${s.slug}`,
    lastModified: new Date(),
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }))

  return [
    ...staticRoutes,
    ...formationRoutes,
    ...metierRoutes,
    ...(await formationsEnLigneRoutes()),
    ...outilRoutes,
    ...(await concoursRoutes()),
  ]
}
