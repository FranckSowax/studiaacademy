// ============================================
// Offrir une formation — commande (serveur uniquement)
// ============================================
// Client service_role (createAdminClient) : les tables de cadeaux n'ont aucune
// règle d'accès client. Le prix est relu en base, jamais pris de la requête.

import { createAdminClient } from '@/lib/supabase/admin'
import { cheminPortail } from '@/lib/ebilling/client'
import { startTargetPayment } from '@/lib/ebilling/paiement-cible'
import { totalCadeau, verifierCommande, type CommandeCadeau } from './regles'

type Admin = ReturnType<typeof createAdminClient>

export type ResultatCommande = { ok: true; redirection: string } | { ok: false; status: number; error: string }

const refus = (status: number, error: string): ResultatCommande => ({ ok: false, status, error })

/** Rend `nb` places d'un événement (une par appel, la base n'en rend pas plus d'une à la fois). */
async function rendrePlaces(admin: Admin, sessionId: string, nb: number): Promise<void> {
  for (let i = 0; i < nb; i++) {
    const { error } = await admin.rpc('release_presentiel_seat', { p_session_id: sessionId })
    if (error) console.error(`[cadeaux] place non rendue: ${error.code ?? ''}`)
  }
}

/** Annule un cadeau impayé (rend aussi ses places) ; une seconde tentative si la première échoue. */
async function annulerCadeau(admin: Admin, cadeauId: string): Promise<void> {
  for (let essai = 0; essai < 2; essai++) {
    const { error } = await admin.rpc('annuler_cadeau', { p_cadeau_id: cadeauId })
    if (!error) return
    console.error(`[cadeaux] annulation impossible: ${error.code ?? ''}`)
  }
}

/**
 * Commande un cadeau : relit le prix en base, retient les places d'un
 * événement, enregistre le cadeau et ses bénéficiaires, puis ouvre le
 * paiement Mobile Money du total. Aucun message n'est envoyé ici : il part
 * après la confirmation du paiement.
 *
 * Échec : aucune place ne reste retenue pour un cadeau inexistant ou annulé.
 *
 * @example
 * const r = await commanderCadeau(CommandeCadeauSchema.parse(corps))
 * if (r.ok) redirect(r.redirection)
 */
export async function commanderCadeau(commande: CommandeCadeau): Promise<ResultatCommande> {
  const verifiee = verifierCommande(commande)
  if (!verifiee.ok) return refus(400, verifiee.error)
  const { acheteur, beneficiaires } = verifiee
  const nb = beneficiaires.length

  const admin = createAdminClient()
  const { type, id } = commande.cible

  // Cible lue en base : titre et prix viennent d'ici, jamais du navigateur.
  let titre: string
  let prix: number
  if (type === 'formation') {
    const { data } = await admin.from('formations').select('id, titre, slug, prix_fcfa, is_published').eq('id', id).maybeSingle()
    if (!data || data.is_published !== true) return refus(404, 'Formation introuvable.')
    titre = data.titre as string
    prix = Number(data.prix_fcfa ?? 0)
  } else {
    const { data } = await admin
      .from('presentiel_sessions')
      .select('id, titre, date_debut, prix_fcfa, is_published')
      .eq('id', id)
      .maybeSingle()
    if (!data || data.is_published !== true) return refus(404, 'Événement introuvable.')
    // Même règle que la réservation ordinaire : terminé depuis plus de 24 h.
    if (new Date(data.date_debut as string).getTime() < Date.now() - 24 * 3600 * 1000) {
      return refus(410, 'Cet événement est terminé.')
    }
    titre = data.titre as string
    prix = Number(data.prix_fcfa ?? 0)
  }
  if (!(prix > 0)) return refus(400, 'Cette formation est gratuite : inutile de l’offrir, partagez simplement son lien.')

  const total = totalCadeau(prix, nb)
  if (!total.ok) return refus(400, total.error)

  // WHY: les places d'un événement sont retenues AVANT d'insérer le cadeau —
  // si elles manquent, rien n'est écrit ; ensuite chaque échec les rend une
  // seule fois (insertion : à la main ; paiement : par `annuler_cadeau`, qui
  // rend aussi les places), pour ne jamais laisser de places retenues pour un
  // cadeau qui n'existe pas ou qui est annulé.
  if (type === 'evenement') {
    const { data: retenues, error } = await admin.rpc('retenir_places_cadeau', { p_session_id: id, p_nb: nb })
    if (error) return refus(500, 'Réservation indisponible pour le moment.')
    if (retenues !== true) return refus(409, 'Il ne reste pas assez de places pour cet événement.')
  }

  let cadeauId: string | null = null
  try {
    const { data: cadeau, error } = await admin
      .from('cadeaux')
      .insert({
        cible_type: type,
        formation_id: type === 'formation' ? id : null,
        session_id: type === 'evenement' ? id : null,
        acheteur_nom: acheteur.nom,
        acheteur_phone: acheteur.phone,
        acheteur_email: acheteur.email,
        message: commande.message?.trim() || null,
        prix_unitaire: prix,
        nb_beneficiaires: nb,
        montant: total.montant,
      })
      .select('id')
      .single()
    if (error || !cadeau) {
      console.error(`[cadeaux] commande: ${error?.code ?? ''}`)
      if (type === 'evenement') await rendrePlaces(admin, id, nb)
      return refus(500, 'Commande impossible pour le moment.')
    }
    cadeauId = cadeau.id as string

    const { error: erreurLignes } = await admin.from('cadeaux_beneficiaires').insert(
      beneficiaires.map((b) => ({ cadeau_id: cadeauId, prenom: b.prenom, nom: b.nom, email: b.email, phone: b.phone })),
    )
    if (erreurLignes) {
      console.error(`[cadeaux] bénéficiaires: ${erreurLignes.code ?? ''}`)
      // Cadeau supprimé (ses bénéficiaires partent avec lui), puis places rendues une fois.
      const { error: erreurSuppression } = await admin.from('cadeaux').delete().eq('id', cadeauId)
      if (erreurSuppression) await admin.from('cadeaux').update({ statut: 'annule' }).eq('id', cadeauId)
      cadeauId = null
      if (type === 'evenement') await rendrePlaces(admin, id, nb)
      return refus(500, 'Commande impossible pour le moment.')
    }

    const paiement = await startTargetPayment({
      cibleType: 'cadeau',
      cibleId: cadeauId,
      montant: total.montant,
      description: `Cadeau — ${titre}`,
      payerPhone: acheteur.phone,
      payerName: acheteur.nom,
      payerEmail: acheteur.email,
    })
    if (!paiement.ok) {
      const aAnnuler = cadeauId
      cadeauId = null
      await annulerCadeau(admin, aAnnuler)
      return refus(paiement.motif === 'montant' ? 400 : 502, paiement.error)
    }
    return { ok: true, redirection: cheminPortail(paiement.reference) }
  } catch {
    // Exception imprévue : le cadeau (s'il existe) est annulé et rend ses places ;
    // sans cadeau, les places sont rendues directement.
    console.error('[cadeaux] commande interrompue')
    if (cadeauId) await annulerCadeau(admin, cadeauId)
    else if (type === 'evenement') await rendrePlaces(admin, id, nb)
    return refus(500, 'Commande impossible pour le moment.')
  }
}
