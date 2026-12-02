import type { Metadata } from 'next'

const DESCRIPTION_MAX = 200

function raccourcir(texte: string): string {
  const t = texte.replace(/\s+/g, ' ').trim()
  if (t.length <= DESCRIPTION_MAX) return t
  return `${t.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…`
}

/**
 * Métadonnées d'une page partageable (aperçu WhatsApp, Facebook, LinkedIn, X…).
 *
 * WHY: Next fusionne `openGraph` de façon superficielle — une page qui le définit remplace celui
 * du layout racine. On reprend donc ici nom du site, langue et type. Les chemins relatifs (image
 * dans /public, URL de la page) sont rendus absolus par `metadataBase` du layout racine :
 * WhatsApp n'affiche une image que si son URL est absolue.
 *
 * @example
 * metadataPartage({ titre: f.titre, description: f.sous_titre ?? '', image: f.cover_image, chemin: `/formations/en-ligne/${f.slug}` })
 */
export function metadataPartage(params: {
  titre: string
  description: string
  image?: string | null
  chemin: string
}): Metadata {
  const description = raccourcir(params.description)
  const image = params.image?.trim() || null
  return {
    title: `${params.titre} | Studia Academy`,
    description,
    alternates: { canonical: params.chemin },
    openGraph: {
      title: params.titre,
      description,
      url: params.chemin,
      siteName: 'Studia Academy',
      locale: 'fr_GA',
      type: 'website',
      ...(image ? { images: [{ url: image, alt: params.titre }] } : {}),
    },
    twitter: image
      ? { card: 'summary_large_image', title: params.titre, description, images: [image] }
      : { card: 'summary', title: params.titre, description },
  }
}
