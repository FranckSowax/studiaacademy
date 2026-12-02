import { redirect } from 'next/navigation'

/**
 * L'espace entreprise, c'est désormais le diagnostic IA.
 * WHY: le menu, le pied de page et l'accueil pointent vers /entreprise ; on garde l'adresse et on
 * renvoie vers le diagnostic. Redirection temporaire (307), pour ne pas figer ce choix dans le
 * cache des navigateurs. Les fiches /entreprise/secteur/[slug] restent en ligne.
 */
export default function EntreprisePage() {
  redirect('/entreprise/diagnostic')
}
