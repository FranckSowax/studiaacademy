import type { Depot } from './depots'

/**
 * Ce que l'agent formateurs voit d'un dossier.
 * WHY: ni téléphone, ni e-mail, ni lien de suivi (il permet d'accepter
 * l'accord à la place du formateur) ; l'agent n'écrit à personne.
 */
export function depotPourAgent(d: Depot) {
  return {
    id: d.id,
    statut: d.statut,
    src: d.src,
    formateur: d.nom,
    ville: d.ville,
    presentation: d.presentation,
    titre: d.titre,
    domaine: d.domaine,
    description: d.description,
    public_vise: d.public_vise,
    duree: d.duree,
    prix_souhaite_fcfa: d.prix_souhaite_fcfa,
    formule: d.formule,
    modalites: d.modalites,
    retour_formateur: d.retour_formateur,
    etude: d.etude,
    depose_le: d.created_at,
    modifie_le: d.updated_at,
  }
}
