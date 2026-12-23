'use server'

// ============================================
// Dépôt de formations — gestes de l'admin
// ============================================
// Chaque action commence par requireAdmin().

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require-admin'
import { creerGeneration } from '@/lib/formations/generation-creation'
import type { SourceInput } from '@/lib/formations/source-extract'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import {
  changerStatutDepot,
  lienSuivi,
  lireDepot,
  lireDocuments,
  lireVentes,
  noterEvenement,
  signerDocuments,
  type Depot,
} from './depots'
import { champsFormationDuDepot, lireEtatFormation, rattacherFormation, slugFormation } from './depots-formation'
import {
  blocageMiseEnVente,
  blocageRelecture,
  ADRESSE_STUDIA,
  extensionDe,
  lireDateEntretien,
  lireDateSignature,
  texteParts,
  TYPES_DOCUMENTS,
  validerAccord,
  validerConditions,
  type SaisieAccord,
  type SaisieConditions,
} from './depots-regles'
import { notifierCollaborateur } from './notifications'
import { notificationRemuneration } from './notifications-regles'
import { INDISPONIBLE } from './remuneration'
import { formatFcfa, MONTANT_MAX } from './remuneration-regles'
import { aujourdhuiLibreville } from './sessions'

type Echec = { ok: false; error: string }
type Resultat = { ok: true; message?: string } | Echec
type Admin = ReturnType<typeof createAdminClient>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const INTROUVABLE: Echec = { ok: false, error: 'Dossier introuvable.' }

function revalider(depot?: Pick<Depot, 'id' | 'jeton'>) {
  revalidatePath('/admin/formateurs', 'layout')
  if (depot) revalidatePath(`/formateurs/suivi/${depot.jeton}`)
}

async function ouvrir(id: string): Promise<{ admin: Admin; depot: Depot; userId: string } | Echec> {
  const { userId } = await requireAdmin()
  if (!UUID.test(id)) return INTROUVABLE
  const admin = createAdminClient()
  const { depot, erreur } = await lireDepot(admin, { id })
  if (erreur) return { ok: false, error: erreur }
  return depot ? { admin, depot, userId } : INTROUVABLE
}

/** Écrit au formateur avec son lien de suivi ; dit à l'admin si le message est parti. */
async function prevenirFormateur(depot: Depot, texte: string): Promise<string> {
  const prenom = depot.nom.split(/\s+/)[0]
  const envoye = await sendWhatsApp(depot.telephone, `Bonjour ${prenom},\n${texte}\n${lienSuivi(depot.jeton)}`).catch(() => false)
  return envoye ? 'Le formateur est prévenu sur WhatsApp.' : 'Le WhatsApp n’est pas parti : envoyez-lui son lien de suivi vous-même.'
}

/** Conditions par défaut, reprises dans chaque nouvel accord. */
export async function enregistrerConditions(saisie: SaisieConditions): Promise<Resultat> {
  await requireAdmin()
  const lu = validerConditions(saisie)
  if (!lu.ok) return lu
  const { error } = await createAdminClient()
    .from('formateur_conditions')
    .upsert({ id: true, ...lu.valeur, updated_at: new Date().toISOString() })
  if (error) return { ok: false, error: INDISPONIBLE }
  revalider()
  revalidatePath('/formateurs')
  return { ok: true, message: 'Conditions enregistrées.' }
}

/** Prend un dossier en étude, ou rouvre un dossier refusé. */
export async function mettreEnEtude(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const r = await changerStatutDepot(o.admin, o.depot, 'etude', 'admin', { motif_refus: null })
  if (!r.ok) return r
  revalider(o.depot)
  return { ok: true, message: 'Dossier en étude.' }
}

/** Date et heure d'un entretien, telles qu'on les écrit au formateur. */
const dateEntretien = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })

/** Fixe ou déplace l'entretien dans les locaux de Studia, et prévient le formateur. */
export async function planifierEntretien(id: string, quand: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  const le = lireDateEntretien(quand, new Date())
  if (!le) return { ok: false, error: 'Indiquez une date et une heure à venir.' }
  // Un protocole déjà préparé reste prêt à signer quand on déplace la rencontre.
  const vers = depot.statut === 'accord_propose' ? 'accord_propose' : 'entretien'
  const r = await changerStatutDepot(admin, depot, vers, 'admin', { entretien_le: le, retour_formateur: null }, `entretien le ${dateEntretien(le)}`)
  if (!r.ok) return r
  revalider(depot)
  return {
    ok: true,
    message: await prevenirFormateur(depot, `Rencontrons-nous pour parler de votre formation « ${depot.titre} » : ${dateEntretien(le)}, dans nos locaux, ${ADRESSE_STUDIA}. Pour changer de date :`),
  }
}

/** Le protocole a été signé sur place : le formateur peut transmettre ses supports. */
export async function enregistrerSignature(id: string, jour: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  const le = lireDateSignature(jour, aujourdhuiLibreville())
  if (!le) return { ok: false, error: 'Indiquez la date de signature, aujourd’hui au plus tard.' }
  const r = await changerStatutDepot(admin, depot, 'accord_accepte', 'admin', { accord_accepte_le: le, retour_formateur: null }, texteParts(depot))
  if (!r.ok) return r
  revalider(depot)
  return { ok: true, message: await prevenirFormateur(depot, `Le protocole d’accord de votre formation « ${depot.titre} » est signé. Vous pouvez transmettre vos supports ici :`) }
}

/** Envoie la version préparée au formateur, pour corrections ou validation. */
export async function envoyerEnRelecture(id: string, lienSaisi: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  const lien = lienSaisi.trim() || null
  if (lien && (lien.length > 500 || !/^https?:\/\/\S+$/.test(lien))) return { ok: false, error: 'Le lien doit commencer par https://' }
  if (!depot.formation_id) return { ok: false, error: 'Créez d’abord la fiche de la formation.' }
  const { etat, erreur } = await lireEtatFormation(admin, depot.formation_id)
  if (erreur || !etat) return { ok: false, error: erreur ?? 'La fiche de la formation est introuvable.' }
  const blocage = blocageRelecture({ modalites: depot.modalites, formationId: depot.formation_id, lecons: etat.lecons, liveCode: etat.liveCode, lien })
  if (blocage) return { ok: false, error: blocage }
  const r = await changerStatutDepot(admin, depot, 'relecture', 'admin', { relecture_lien: lien, retour_formateur: null, validation_le: null })
  if (!r.ok) return r
  revalider(depot)
  return { ok: true, message: await prevenirFormateur(depot, `Votre formation « ${depot.titre} » est prête à relire. Demandez vos corrections, ou validez la mise en ligne :`) }
}

/** Prépare le protocole : ses conditions sont lues par le formateur avant la signature sur place. */
export async function proposerAccord(id: string, saisie: SaisieAccord): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const lu = validerAccord(saisie, o.depot.modalites)
  if (!lu.ok) return lu
  const { depot } = o
  const change = (cle: 'part_en_ligne_pct' | 'part_presentiel_pct') => depot[cle] !== null && depot[cle] !== lu.valeur[cle]
  if (change('part_en_ligne_pct') || change('part_presentiel_pct')) {
    // WHY: la part due se calcule sur toutes les ventes du dossier ; la changer
    // après des ventes réécrirait ce qui est déjà dû.
    const { ventes, erreur } = await lireVentes(o.admin, o.depot)
    if (erreur) return { ok: false, error: erreur }
    const fige = (canal: string, pct: number | null) => ({ ok: false as const, error: `Des ventes ${canal} ont déjà eu lieu avec une part de ${pct} % : elle ne peut plus changer sur ce dossier.` })
    if (change('part_en_ligne_pct') && ventes.enLigne.total > 0) return fige('en ligne', depot.part_en_ligne_pct)
    if (change('part_presentiel_pct') && ventes.presentiel.total > 0) return fige('en présentiel', depot.part_presentiel_pct)
  }
  const r = await changerStatutDepot(
    o.admin,
    o.depot,
    'accord_propose',
    'admin',
    { ...lu.valeur, accord_propose_le: new Date().toISOString(), accord_accepte_le: null, retour_formateur: null },
    `${formatFcfa(lu.valeur.prix_vente_fcfa)}, ${texteParts(lu.valeur)}`,
  )
  if (!r.ok) return r
  revalider(o.depot)
  return {
    ok: true,
    message: await prevenirFormateur(o.depot, `Le protocole d’accord de votre formation « ${o.depot.titre} » est prêt. Lisez ses conditions avant la signature dans nos locaux :`),
  }
}

/** Refuse le dossier ; le motif est affiché sur la page de suivi. */
export async function refuserDepot(id: string, motif: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const texte = motif.trim().slice(0, 1000)
  if (!texte) return { ok: false, error: 'Indiquez le motif : le formateur le lira.' }
  const r = await changerStatutDepot(o.admin, o.depot, 'refuse', 'admin', { motif_refus: texte }, texte)
  if (!r.ok) return r
  revalider(o.depot)
  return { ok: true, message: await prevenirFormateur(o.depot, `Nous avons étudié votre formation « ${o.depot.titre} ». Notre réponse est ici :`) }
}

export async function ajouterNote(id: string, texte: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const note = texte.trim().slice(0, 2000)
  if (!note) return { ok: false, error: 'Écrivez une note.' }
  if (!(await noterEvenement(o.admin, o.depot.id, { auteur: 'admin', type: 'note', texte: note }))) return { ok: false, error: INDISPONIBLE }
  revalider(o.depot)
  return { ok: true, message: 'Note ajoutée.' }
}

/**
 * Relie le dossier à la fiche formateur de même numéro ou même e-mail, ou la
 * crée : le formateur peut alors se connecter à son espace.
 */
export async function ouvrirEspaceFormateur(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot, userId } = o
  if (depot.collaborator_id) return { ok: false, error: 'Ce dossier est déjà relié à une fiche formateur.' }
  if (!depot.accord_accepte_le) return { ok: false, error: 'Attendez la signature du protocole d’accord.' }

  const colonnes = 'id, role, is_active'
  const [parTelephone, parEmail] = await Promise.all([
    admin.from('collaborators').select(colonnes).eq('whatsapp_phone', depot.telephone).maybeSingle(),
    depot.email ? admin.from('collaborators').select(colonnes).eq('email', depot.email).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  if (parTelephone.error || parEmail.error) return { ok: false, error: INDISPONIBLE }
  if (parTelephone.data && parEmail.data && parTelephone.data.id !== parEmail.data.id) {
    return { ok: false, error: 'Le numéro et l’e-mail appartiennent à deux fiches différentes. Corrigez-les dans Collaborateurs.' }
  }
  const existante = parTelephone.data ?? parEmail.data
  // WHY: une fiche admin ou messagerie ne change jamais de rôle ici.
  if (existante && existante.role !== 'formateur') return { ok: false, error: 'Cette personne a déjà une fiche dans Collaborateurs, avec un autre rôle.' }
  if (existante && existante.is_active !== true) return { ok: false, error: 'La fiche de ce formateur est désactivée. Réactivez-la dans Collaborateurs.' }

  let collaboratorId = existante?.id as string | undefined
  if (!collaboratorId) {
    const { data, error } = await admin
      .from('collaborators')
      .insert({ full_name: depot.nom, email: depot.email, whatsapp_phone: depot.telephone, role: 'formateur', invited_by: userId })
      .select('id')
      .single()
    if (error || !data) return { ok: false, error: 'Création de la fiche impossible. Réessayez.' }
    collaboratorId = data.id as string
  }
  const { error } = await admin.from('formateur_depots').update({ collaborator_id: collaboratorId }).eq('id', depot.id)
  if (error) return { ok: false, error: INDISPONIBLE }
  revalider(depot)
  revalidatePath('/admin/collaborateurs')
  return { ok: true, message: existante ? 'Dossier relié à la fiche existante.' : 'Fiche formateur créée.' }
}

/** Fait passer un protocole signé en préparation (sans effet si c'est déjà fait). */
async function commencerPreparation(admin: Admin, depot: Depot): Promise<Resultat> {
  if (depot.statut === 'preparation') return { ok: true }
  if (depot.statut !== 'accord_accepte') return { ok: false, error: 'Le protocole d’accord doit d’abord être signé.' }
  return changerStatutDepot(admin, depot, 'preparation', 'admin')
}

/** Formule « telle quelle » : crée la fiche de vente en brouillon, au prix de l'accord. */
export async function creerFicheFormation(id: string): Promise<{ ok: true; formationId: string } | Echec> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  if (depot.formation_id) return { ok: true, formationId: depot.formation_id }
  const pret = await commencerPreparation(admin, depot)
  if (!pret.ok) return pret
  const { data, error } = await admin
    .from('formations')
    .insert({
      slug: slugFormation(depot.titre, randomBytes(3).toString('hex')),
      titre: depot.titre,
      description: depot.description,
      categorie: depot.domaine,
      niveau: 'Tous niveaux',
      ...champsFormationDuDepot(depot),
    })
    .select('id')
    .single()
  if (error || !data) return { ok: false, error: 'Création de la fiche impossible. Réessayez.' }
  const formationId = data.id as string
  if (!(await rattacherFormation(admin, depot.id, formationId))) {
    await admin.from('formations').delete().eq('id', formationId)
    return { ok: false, error: 'La fiche n’a pas pu être rattachée au dossier. Réessayez.' }
  }
  revalider(depot)
  revalidatePath('/admin/formations')
  return { ok: true, formationId }
}

async function sourceDuDepot(admin: Admin, depot: Depot): Promise<{ ok: true; source: SourceInput } | Echec> {
  const { documents, erreur } = await lireDocuments(admin, depot.id)
  if (erreur) return { ok: false, error: erreur }
  if (documents.length > 0) {
    const liens = await signerDocuments(admin, documents, 1800)
    const files = documents.flatMap((d, i) => {
      const url = liens[i]
      return url ? [{ url, mime: TYPES_DOCUMENTS[extensionDe(d.chemin)], name: d.chemin }] : []
    })
    if (files.length < documents.length) return { ok: false, error: 'Un des supports est illisible. Réessayez.' }
    return { ok: true, source: { type: 'pdf', files } }
  }
  if (depot.lien_support) return { ok: true, source: { type: 'url', url: depot.lien_support } }
  return { ok: false, error: 'Le formateur n’a pas encore transmis ses supports.' }
}

/**
 * Formule « interactive » : lit les supports et propose un sommaire, à valider
 * dans l'atelier de génération. Dure une à deux minutes.
 */
export async function transformerEnInteractive(id: string): Promise<{ ok: true; generationId: string } | Echec> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot, userId } = o
  if (depot.formation_id) return { ok: false, error: 'La fiche de cette formation existe déjà.' }
  if (depot.generation_id) {
    const { data } = await admin.from('formation_generations').select('error_message').eq('id', depot.generation_id).maybeSingle()
    // Une génération en échec peut être relancée ; sinon on rouvre l'existante.
    if (data && !data.error_message) return { ok: true, generationId: depot.generation_id }
  }
  const lue = await sourceDuDepot(admin, depot)
  if (!lue.ok) return lue
  const pret = await commencerPreparation(admin, depot)
  if (!pret.ok) return pret

  const r = await creerGeneration(
    admin,
    userId,
    {
      titre: depot.titre,
      niveau: 'Formation professionnelle',
      objectif: depot.public_vise ? `Public visé : ${depot.public_vise}` : undefined,
      matiere: depot.domaine ?? undefined,
      source: lue.source,
    },
    async (generationId) => {
      const { error } = await admin.from('formateur_depots').update({ generation_id: generationId }).eq('id', depot.id)
      if (error) throw new Error('Dossier non relié à la génération')
    },
  )
  revalider(depot)
  if (r.error || !r.id) return { ok: false, error: r.error ?? 'Transformation impossible. Réessayez.' }
  return { ok: true, generationId: r.id }
}

/** Met la formation en vente, au prix de l'accord. */
export async function mettreEnVente(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  if (!depot.formation_id) return { ok: false, error: 'Créez d’abord la fiche de la formation.' }
  const { etat, erreur } = await lireEtatFormation(admin, depot.formation_id)
  if (erreur || !etat) return { ok: false, error: erreur ?? 'La fiche de la formation est introuvable.' }
  const blocage = blocageMiseEnVente({
    statut: depot.statut,
    modalites: depot.modalites,
    formationId: depot.formation_id,
    lecons: etat.lecons,
    liveCode: etat.liveCode,
    datesPubliees: etat.datesPubliees,
  })
  if (blocage) return { ok: false, error: blocage }

  const enLigne = depot.modalites.includes('en_ligne')
  const { error } = await admin
    .from('formations')
    .update({ prix_fcfa: depot.prix_vente_fcfa, ...(enLigne ? { is_published: true } : {}) })
    .eq('id', depot.formation_id)
  if (error) return { ok: false, error: 'Publication impossible. Réessayez.' }
  const r = await changerStatutDepot(admin, depot, 'en_ligne', 'admin', { en_ligne_le: new Date().toISOString() })
  if (!r.ok) {
    if (enLigne && !etat.publiee) await admin.from('formations').update({ is_published: false }).eq('id', depot.formation_id)
    return r
  }
  revalider(depot)
  revalidatePath('/formations', 'layout')
  revalidatePath('/admin/formations')
  return { ok: true, message: await prevenirFormateur(depot, `Votre formation « ${depot.titre} » est en vente sur Studia Academy. Votre dossier :`) }
}

/** Retire la formation de la vente. Les inscrits gardent leur accès ; les dates en salle se gèrent dans Événements. */
export async function retirerDeLaVente(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot } = o
  if (depot.formation_id) {
    const { error } = await admin.from('formations').update({ is_published: false }).eq('id', depot.formation_id)
    if (error) return { ok: false, error: 'Retrait impossible. Réessayez.' }
  }
  const r = await changerStatutDepot(admin, depot, 'retire', 'admin')
  if (!r.ok) return r
  revalider(depot)
  revalidatePath('/formations', 'layout')
  revalidatePath('/admin/formations')
  return { ok: true, message: 'Formation retirée de la vente.' }
}

/** Remet en préparation une formation retirée. Le protocole signé reste valable ; le formateur relit et valide de nouveau. */
export async function reprendrePreparation(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const r = await changerStatutDepot(o.admin, o.depot, 'preparation', 'admin', { validation_le: null })
  if (!r.ok) return r
  revalider(o.depot)
  return { ok: true, message: 'Dossier de nouveau en préparation.' }
}

/** Enregistre la part des ventes pas encore comptée : une ligne « à payer » du formateur. */
export async function enregistrerPartDue(id: string): Promise<Resultat> {
  const o = await ouvrir(id)
  if ('ok' in o) return o
  const { admin, depot, userId } = o
  if (!depot.collaborator_id) return { ok: false, error: 'Ouvrez d’abord l’espace du formateur.' }
  if (!depot.accord_accepte_le) return { ok: false, error: 'Le protocole en cours n’est pas signé.' }
  const { ventes, erreur } = await lireVentes(admin, depot)
  if (erreur) return { ok: false, error: erreur }
  if (ventes.reste < 1) return { ok: false, error: 'Aucune part à enregistrer.' }
  const montant = Math.min(ventes.reste, MONTANT_MAX)
  const libelle = `Part des ventes — ${depot.titre}`.slice(0, 200)
  const { error } = await admin.from('formateur_remunerations').insert({
    collaborator_id: depot.collaborator_id,
    depot_id: depot.id,
    depot_cumul: ventes.enregistre + montant,
    libelle,
    date_prestation: aujourdhuiLibreville(),
    montant,
    cree_par: userId,
  })
  if (error) return { ok: false, error: error.code === '23505' ? 'Cette part vient d’être enregistrée.' : INDISPONIBLE }
  await notifierCollaborateur(admin, depot.collaborator_id, notificationRemuneration(montant, libelle)).catch(() => false)
  revalider(depot)
  revalidatePath('/professeur', 'layout')
  return { ok: true, message: `${formatFcfa(montant)} à payer, dans la fiche du formateur.` }
}
