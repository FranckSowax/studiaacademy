'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { sendWhatsApp } from '@/lib/whatsapp'
import { LIVE_CODE_FORMAT } from '@/lib/studia-live/lancement'
import { resoudreVideoIntro } from '@/lib/formations/intro-video'
import { estSecteurValide } from '@/lib/formations/secteur-link'
import { canDecide, cleanMessage } from '@/lib/formations/enrollment-payment'
import { createAdminClient } from '@/lib/supabase/admin'
import { releverFichiersDuPresentiel, retirerFichiersDuPresentielSupprime } from '@/lib/entreprise/ressources-acces'
import { getStaffContext } from '@/lib/auth/staff'
import { canAccessAdmin } from '@/lib/collaborators/roles'
import {
  motifInscription,
  peutInscrire,
  peutRetirer,
  validerInscriptionManuelle,
  type ModeHorsLigne,
  type MotifInscription,
} from '@/lib/formations/acces-regles'
import {
  estErreurComplet,
  etatPlaces,
  lirePlacesMax,
  MESSAGE_COMPLET,
  STATUTS_AVEC_PLACE,
} from '@/lib/formations/places'
import type { LessonType } from '@/types/formation'
import { estTypeFormation } from '@/lib/formations/type-formation'
import { estFormule } from '@/lib/concours/preparation'

async function assertAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, supabase, user: null }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  const ok = profile?.role === 'admin' || profile?.role === 'super_admin'
  return { ok, supabase, user }
}

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60)
}

// ── Formations CRUD ─────────────────────────

export async function saveFormation(input: {
  id?: string
  titre: string
  sous_titre?: string
  description?: string
  cover_image?: string
  categorie?: string
  niveau?: string
  duree_estimee?: string
  prix_fcfa?: number
  objectifs?: string[]
  prerequis?: string[]
  formateur_nom?: string
  formateur_bio?: string
  is_published?: boolean
}): Promise<{ success: boolean; error?: string; id?: string }> {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }

  const payload = {
    titre: input.titre,
    slug: slugify(input.titre) + '-' + Math.random().toString(36).slice(2, 6),
    sous_titre: input.sous_titre ?? null,
    description: input.description ?? null,
    cover_image: input.cover_image ?? null,
    categorie: input.categorie ?? null,
    niveau: input.niveau ?? 'Tous niveaux',
    duree_estimee: input.duree_estimee ?? null,
    prix_fcfa: input.prix_fcfa ?? 0,
    objectifs: input.objectifs ?? [],
    prerequis: input.prerequis ?? [],
    formateur_nom: input.formateur_nom ?? null,
    formateur_bio: input.formateur_bio ?? null,
    is_published: input.is_published ?? false,
  }

  if (input.id) {
    const { slug, ...updatable } = payload
    void slug
    const { error } = await supabase.from('formations').update(updatable).eq('id', input.id)
    if (error) return { success: false, error: error.message }
    revalidatePath('/admin/formations')
    return { success: true, id: input.id }
  }

  const { data, error } = await supabase.from('formations').insert(payload).select('id').single()
  if (error) return { success: false, error: error.message }
  revalidatePath('/admin/formations')
  return { success: true, id: data.id }
}

/**
 * Modifie une formation existante (écran d'administration). Seuls les
 * champs fournis changent ; le slug et l'état de publication ne sont
 * jamais touchés ici.
 */
export async function updateFormation(
  id: string,
  input: {
    titre?: string
    sous_titre?: string
    description?: string
    cover_image?: string
    categorie?: string
    niveau?: string
    duree_estimee?: string
    prix_fcfa?: number
    objectifs?: string[]
    prerequis?: string[]
    formateur_nom?: string
    formateur_bio?: string
    /** Vidéo de présentation (YouTube, Vimeo, .mp4/.webm) ; chaîne vide pour la retirer. */
    intro_video_url?: string
    /** Secteur dont c'est la formation métier ; chaîne vide pour la détacher. */
    secteur_slug?: string
    /** Nombre maximal d'inscriptions ; null pour retirer la limite. */
    places_max?: number | null
    /** Catégorie affichée (badge, lignes de l'accueil et du catalogue). */
    type_formation?: string
    /**
     * Fiche concours dont c'est la préparation (id) et formule ; concours_id null
     * pour la détacher. La fiche /concours/<slug> devient alors sa seule page publique.
     */
    concours?: { concours_id: string | null; formule: string }
  }
): Promise<{ success: boolean; error?: string }> {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }

  const texte = (v: string, max: number) => v.trim().slice(0, max) || null
  const liste = (v: string[]) => v.map((s) => s.trim().slice(0, 300)).filter(Boolean).slice(0, 30)
  const maj: Record<string, unknown> = {}

  if (input.titre !== undefined) {
    const titre = input.titre.trim().slice(0, 160)
    if (!titre) return { success: false, error: 'Le titre est obligatoire.' }
    maj.titre = titre
  }
  if (input.prix_fcfa !== undefined) {
    if (!Number.isInteger(input.prix_fcfa) || input.prix_fcfa < 0 || input.prix_fcfa > 100_000_000) {
      return { success: false, error: 'Prix invalide : nombre entier positif attendu.' }
    }
    maj.prix_fcfa = input.prix_fcfa
  }
  if (input.cover_image !== undefined) {
    const url = input.cover_image.trim()
    if (url && !/^https:\/\/\S{1,1000}$/.test(url)) {
      return { success: false, error: "Adresse d'image invalide : elle doit commencer par https://" }
    }
    maj.cover_image = url || null
  }
  if (input.intro_video_url !== undefined) {
    const url = input.intro_video_url.trim()
    if (url && !resoudreVideoIntro(url)) {
      return {
        success: false,
        error: 'Vidéo non prise en charge : collez un lien YouTube, Vimeo, ou un fichier .mp4 / .webm en https://',
      }
    }
    maj.intro_video_url = url || null
  }
  if (input.secteur_slug !== undefined) {
    const secteur = input.secteur_slug.trim()
    if (secteur && !estSecteurValide(secteur)) return { success: false, error: 'Secteur inconnu.' }
    if (secteur) {
      // WHY: une seule formation par secteur (index unique) — l'ancienne est détachée d'abord.
      const { error: detachError } = await supabase
        .from('formations')
        .update({ secteur_slug: null })
        .eq('secteur_slug', secteur)
        .neq('id', id)
      if (detachError) {
        return {
          success: false,
          error: 'Rattachement au secteur impossible : la migration « formations_secteur » doit être appliquée.',
        }
      }
    }
    maj.secteur_slug = secteur || null
  }
  if (input.places_max !== undefined) {
    const places = lirePlacesMax(input.places_max)
    if (places === undefined) {
      return { success: false, error: 'Nombre de places invalide : entier supérieur à 0, ou vide pour ne pas limiter.' }
    }
    maj.places_max = places
  }
  if (input.type_formation !== undefined) {
    if (!estTypeFormation(input.type_formation)) return { success: false, error: 'Catégorie inconnue.' }
    maj.type_formation = input.type_formation
  }
  if (input.concours !== undefined) {
    const { concours_id, formule } = input.concours
    if (concours_id === null) {
      maj.concours_id = null
      maj.formule_concours = null
    } else {
      if (!/^[0-9a-f-]{36}$/i.test(concours_id)) return { success: false, error: 'Fiche concours inconnue.' }
      if (!estFormule(formule)) return { success: false, error: 'Formule inconnue : standard, intensif ou commando.' }
      // Clé service : la table concours n'est lisible que côté serveur.
      const { data: fiche } = await createAdminClient().from('concours').select('id').eq('id', concours_id).maybeSingle()
      if (!fiche) return { success: false, error: 'Fiche concours introuvable.' }
      maj.concours_id = concours_id
      maj.formule_concours = formule
    }
  }
  if (input.sous_titre !== undefined) maj.sous_titre = texte(input.sous_titre, 240)
  if (input.description !== undefined) maj.description = texte(input.description, 10_000)
  if (input.categorie !== undefined) maj.categorie = texte(input.categorie, 80)
  if (input.niveau !== undefined) maj.niveau = texte(input.niveau, 60) ?? 'Tous niveaux'
  if (input.duree_estimee !== undefined) maj.duree_estimee = texte(input.duree_estimee, 60)
  if (input.formateur_nom !== undefined) maj.formateur_nom = texte(input.formateur_nom, 120)
  if (input.formateur_bio !== undefined) maj.formateur_bio = texte(input.formateur_bio, 1000)
  if (input.objectifs !== undefined) maj.objectifs = liste(input.objectifs)
  if (input.prerequis !== undefined) maj.prerequis = liste(input.prerequis)

  if (Object.keys(maj).length === 0) return { success: true }

  const { data, error } = await supabase.from('formations').update(maj).eq('id', id).select('slug').maybeSingle()
  if (error) {
    return {
      success: false,
      error: /places_max/.test(error.message)
        ? 'Limite de places impossible à enregistrer : la migration « formations_places_limitees » doit être appliquée.'
        : /type_formation/.test(error.message)
          ? 'Catégorie impossible à enregistrer : la migration « formations_type » doit être appliquée.'
          : /formations_concours_formule_uidx/.test(error.message)
            ? 'Cette fiche concours a déjà une formation pour cette formule : détachez-la d’abord.'
            : /concours_id|formule_concours/.test(error.message)
              ? 'Rattachement impossible : la migration « formations_concours » doit être appliquée.'
              : error.message,
    }
  }
  if (!data) return { success: false, error: 'Formation introuvable' }

  revalidatePath('/admin/formations')
  revalidatePath(`/admin/formations/${id}`)
  revalidatePath('/formations/en-ligne')
  revalidatePath(`/formations/en-ligne/${data.slug}`)
  revalidatePath('/')
  if (input.concours !== undefined) revalidatePath('/concours/[slug]', 'page')
  return { success: true }
}

export async function togglePublishFormation(id: string, publish: boolean) {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false }
  await supabase.from('formations').update({ is_published: publish }).eq('id', id)
  revalidatePath('/admin/formations')
  revalidatePath('/formations/en-ligne')
  return { success: true }
}

/**
 * Relie (ou délie, code vide) une formation à son parcours Studia Live.
 * Avec un code, les élèves la suivent sur Studia Live ; sans, sur le
 * lecteur Academy.
 */
export async function setFormationLiveCode(
  id: string,
  liveCode: string
): Promise<{ success: boolean; error?: string }> {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }
  const code = liveCode.trim().toLowerCase()
  if (code && !LIVE_CODE_FORMAT.test(code)) {
    return { success: false, error: 'Code invalide : 2 à 60 caractères, minuscules, chiffres et tirets.' }
  }
  const { error } = await supabase.from('formations').update({ live_code: code || null }).eq('id', id)
  if (error) return { success: false, error: error.message }
  revalidatePath('/admin/formations')
  revalidatePath(`/admin/formations/${id}`)
  return { success: true }
}

export async function deleteFormation(id: string) {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false }
  await supabase.from('formations').delete().eq('id', id)
  revalidatePath('/admin/formations')
  return { success: true }
}

// ── Leçons CRUD ─────────────────────────────

export async function saveLesson(input: {
  id?: string
  formation_id: string
  ordre: number
  titre: string
  type: LessonType
  video_url?: string
  contenu?: string
  document_url?: string
  duree_minutes?: number
  is_preview?: boolean
}): Promise<{ success: boolean; error?: string }> {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }

  const payload = {
    formation_id: input.formation_id,
    ordre: input.ordre,
    titre: input.titre,
    type: input.type,
    video_url: input.video_url ?? null,
    contenu: input.contenu ?? null,
    document_url: input.document_url ?? null,
    duree_minutes: input.duree_minutes ?? 0,
    is_preview: input.is_preview ?? false,
  }

  const { error } = input.id
    ? await supabase.from('formation_lessons').update(payload).eq('id', input.id)
    : await supabase.from('formation_lessons').insert(payload)
  if (error) return { success: false, error: error.message }

  revalidatePath(`/admin/formations/${input.formation_id}`)
  return { success: true }
}

export async function deleteLesson(id: string, formationId: string) {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false }
  await supabase.from('formation_lessons').delete().eq('id', id)
  revalidatePath(`/admin/formations/${formationId}`)
  return { success: true }
}

// ── Validation des inscriptions ─────────────

/**
 * Valide ou refuse une demande d'inscription payante. La validation confirme
 * le paiement (espèces encaissées ou capture Airtel Money vérifiée) et ouvre
 * l'accès ; le refus garde un motif que l'élève voit sur la fiche.
 * `notified` indique si le message WhatsApp est bien parti.
 *
 * @example
 * await decideEnrollment(id, 'rejected', 'Montant reçu incomplet')
 */
export async function decideEnrollment(
  enrollmentId: string,
  decision: 'active' | 'rejected',
  note?: string
): Promise<{ success: boolean; error?: string; notified?: boolean }> {
  const { ok, supabase, user } = await assertAdmin()
  if (!ok || !user) return { success: false, error: 'Accès admin requis' }

  const { data: enr } = await supabase
    .from('formation_enrollments')
    .select('*, formations(titre, slug), profiles!formation_enrollments_user_id_fkey(full_name)')
    .eq('id', enrollmentId)
    .maybeSingle()
  if (!enr) return { success: false, error: 'Demande introuvable' }
  if (!canDecide(enr.status, decision)) {
    return { success: false, error: 'Cette demande a déjà été traitée. Actualisez la page.' }
  }

  const adminNote = decision === 'rejected' ? cleanMessage(note) : null
  // WHY: le filtre sur le statut lu évite une double décision si deux admins
  // cliquent en même temps (la seconde mise à jour ne touche aucune ligne).
  const { data: updated, error } = await supabase
    .from('formation_enrollments')
    .update({
      status: decision,
      granted_at: decision === 'active' ? new Date().toISOString() : null,
      granted_by: user.id,
      admin_note: adminNote,
    })
    .eq('id', enrollmentId)
    .eq('status', enr.status)
    .select('id')
  if (error) return { success: false, error: error.message }
  if (!updated?.length) {
    return { success: false, error: 'Cette demande a déjà été traitée. Actualisez la page.' }
  }

  // Notifier l'élève (l'inscription reste décidée même si WhatsApp est indisponible)
  let notified = false
  const titre = enr.formations?.titre ?? ''
  const slug = enr.formations?.slug ?? ''
  if (enr.phone) {
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
    if (decision === 'active') {
      notified = await sendWhatsApp(
        enr.phone,
        `🎉 Paiement confirmé, accès ouvert !\nVotre formation *${titre}* est disponible.\n▶️ Commencez ici : ${baseUrl}/formations/${slug}/suivre\n— Studia Academy`
      )
    } else {
      notified = await sendWhatsApp(
        enr.phone,
        `Bonjour, votre inscription à *${titre}* n'a pas pu être validée.${adminNote ? `\nMotif : ${adminNote}` : ''}\nVous pouvez refaire votre demande ici : ${baseUrl}/formations/en-ligne/${slug}\n— Studia Academy`
      )
    }
  }

  revalidatePath('/admin/formations/inscriptions')
  if (slug) revalidatePath(`/formations/en-ligne/${slug}`)
  return { success: true, notified }
}

// ── Accès ouverts ou retirés à la main ──────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Garde des actions qui écrivent avec le service_role. Retourne l'identifiant
 * de l'admin, ou null.
 * WHY: ces actions contournent la RLS ; elles s'appuient donc sur le rôle
 * effectif en base (current_staff_role), qui coupe l'accès d'un collaborateur
 * désactivé, et non sur la seule colonne profiles.role.
 */
async function adminEffectif(): Promise<string | null> {
  const contexte = await getStaffContext()
  return contexte && canAccessAdmin(contexte.role) ? contexte.userId : null
}

export interface CompteTrouve {
  id: string
  nom: string
  email: string
}

/**
 * Comptes existants dont le nom, l'e-mail ou le téléphone contient la saisie
 * (formulaire « Inscrire quelqu'un »). 8 résultats au plus.
 *
 * @example
 * await chercherComptes('awa') // [{ id, nom: 'Awa Ndong', email: 'awa@…' }]
 */
export async function chercherComptes(saisie: string): Promise<CompteTrouve[]> {
  if (!(await adminEffectif())) return []
  // WHY: virgule, parenthèses et % ont un sens dans un filtre `or` PostgREST.
  const q = saisie.replace(/[,()%*\\]/g, ' ').trim().slice(0, 60)
  if (q.length < 2) return []
  const { data } = await createAdminClient()
    .from('profiles')
    .select('id, full_name, email')
    .or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
    .order('full_name')
    .limit(8)
  return (data ?? []).map((p) => ({
    id: p.id as string,
    nom: (p.full_name as string | null) || 'Sans nom',
    email: (p.email as string | null) ?? '',
  }))
}

/**
 * Ouvre l'accès d'un compte à une formation, sans passer par une demande :
 * accès offert, ou paiement reçu hors ligne. Refusé si l'accès est déjà
 * ouvert ou si la formation est complète.
 *
 * @example
 * await grantEnrollment({ userId, formationId, motif: 'hors_ligne', montant: 25000, mode: 'cash', notifier: true })
 */
export async function grantEnrollment(input: {
  userId: string
  formationId: string
  motif: MotifInscription
  montant?: number
  mode?: ModeHorsLigne
  note?: string
  notifier: boolean
}): Promise<{ success: boolean; error?: string; notified?: boolean }> {
  const adminId = await adminEffectif()
  if (!adminId) return { success: false, error: 'Accès admin requis' }
  if (!UUID_RE.test(input.userId) || !UUID_RE.test(input.formationId)) {
    return { success: false, error: 'Compte ou formation introuvable.' }
  }
  const saisie = validerInscriptionManuelle(input)
  if (!saisie.ok) return { success: false, error: saisie.error }

  // WHY: client service_role — l'admin écrit l'inscription d'un autre compte.
  const admin = createAdminClient()
  const [{ data: formation }, { data: profil }, { data: existante }] = await Promise.all([
    admin.from('formations').select('id, titre, slug, places_max').eq('id', input.formationId).maybeSingle(),
    admin.from('profiles').select('id, full_name, phone').eq('id', input.userId).maybeSingle(),
    admin
      .from('formation_enrollments')
      .select('id, status, phone')
      .eq('formation_id', input.formationId)
      .eq('user_id', input.userId)
      .maybeSingle(),
  ])
  if (!formation || !profil) return { success: false, error: 'Compte ou formation introuvable.' }
  if (!peutInscrire(existante?.status as string | undefined)) {
    return { success: false, error: 'Cette personne a déjà accès à cette formation.' }
  }

  if (typeof formation.places_max === 'number') {
    const { count } = await admin
      .from('formation_enrollments')
      .select('id', { count: 'exact', head: true })
      .eq('formation_id', input.formationId)
      .in('status', [...STATUTS_AVEC_PLACE])
      .neq('user_id', input.userId)
    if (etatPlaces(formation.places_max, count)?.complet) return { success: false, error: MESSAGE_COMPLET }
  }

  const phone = (existante?.phone as string | null) ?? (profil.phone as string | null) ?? null
  const note = cleanMessage(input.note)
  const { error } = await admin.from('formation_enrollments').upsert(
    {
      formation_id: input.formationId,
      user_id: input.userId,
      status: 'active',
      phone,
      ...saisie.paiement,
      payment_reference: null,
      admin_note: [motifInscription(input.motif), note].filter(Boolean).join(' — '),
      granted_at: new Date().toISOString(),
      granted_by: adminId,
      requested_at: new Date().toISOString(),
    },
    { onConflict: 'formation_id,user_id' },
  )
  if (error) {
    if (estErreurComplet(error.message)) return { success: false, error: MESSAGE_COMPLET }
    console.error('[inscription-manuelle] enregistrement:', error.code)
    return { success: false, error: 'Inscription impossible pour le moment. Réessayez.' }
  }

  let notified = false
  if (input.notifier && phone) {
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://www.studia.academy').replace(/\/+$/, '')
    notified = await sendWhatsApp(
      phone,
      `🎉 Votre accès est ouvert !\nVotre formation *${formation.titre}* est disponible.\n▶️ Commencez ici : ${baseUrl}/formations/${formation.slug}/suivre\n— Studia Academy`,
    )
  }

  revalidatePath('/admin/formations/inscriptions')
  revalidatePath(`/admin/users/${input.userId}`)
  if (formation.slug) revalidatePath(`/formations/en-ligne/${formation.slug}`)
  return { success: true, notified }
}

/**
 * Retire un accès ouvert. La progression est conservée ; l'élève voit le
 * motif sur la fiche de la formation et peut refaire une demande. Aucun
 * message n'est envoyé : l'admin prévient la personne lui-même.
 *
 * @example
 * await revokeEnrollment(enrollmentId, 'Paiement remboursé')
 */
export async function revokeEnrollment(
  enrollmentId: string,
  motif: string,
): Promise<{ success: boolean; error?: string }> {
  if (!(await adminEffectif())) return { success: false, error: 'Accès admin requis' }
  if (!UUID_RE.test(enrollmentId)) return { success: false, error: 'Inscription introuvable.' }
  const note = cleanMessage(motif)
  if (!note) return { success: false, error: 'Indiquez un motif.' }

  const admin = createAdminClient()
  const { data: enr } = await admin
    .from('formation_enrollments')
    .select('id, status, user_id, formations(slug)')
    .eq('id', enrollmentId)
    .maybeSingle()
  if (!enr) return { success: false, error: 'Inscription introuvable.' }
  if (!peutRetirer(enr.status as string)) {
    return { success: false, error: 'Cet accès n’est pas ouvert. Actualisez la page.' }
  }

  // WHY: le filtre sur le statut lu évite un double retrait si deux admins cliquent en même temps.
  const { data: maj, error } = await admin
    .from('formation_enrollments')
    .update({ status: 'revoked', admin_note: note })
    .eq('id', enrollmentId)
    .eq('status', enr.status)
    .select('id')
  if (error) return { success: false, error: 'Retrait impossible pour le moment. Réessayez.' }
  if (!maj?.length) return { success: false, error: 'Cet accès n’est pas ouvert. Actualisez la page.' }

  const slug = (enr.formations as unknown as { slug?: string } | null)?.slug
  revalidatePath('/admin/formations/inscriptions')
  revalidatePath(`/admin/users/${enr.user_id as string}`)
  if (slug) revalidatePath(`/formations/en-ligne/${slug}`)
  return { success: true }
}

// ── Sessions présentiel CRUD ────────────────

export async function saveSession(input: {
  id?: string
  titre: string
  description?: string
  categorie?: string
  cover_image?: string
  date_debut: string
  date_fin?: string
  lieu?: string
  ville?: string
  places_total?: number
  prix_fcfa?: number
  formateur_nom?: string
  is_published?: boolean
}): Promise<{ success: boolean; error?: string }> {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false, error: 'Accès admin requis' }

  const payload = {
    titre: input.titre,
    description: input.description ?? null,
    categorie: input.categorie ?? null,
    cover_image: input.cover_image ?? null,
    date_debut: input.date_debut,
    date_fin: input.date_fin ?? null,
    lieu: input.lieu ?? null,
    ville: input.ville ?? 'Libreville',
    places_total: input.places_total ?? 20,
    prix_fcfa: input.prix_fcfa ?? 0,
    formateur_nom: input.formateur_nom ?? null,
    is_published: input.is_published ?? false,
  }

  const { error } = input.id
    ? await supabase.from('presentiel_sessions').update(payload).eq('id', input.id)
    : await supabase.from('presentiel_sessions').insert(payload)
  if (error) return { success: false, error: error.message }

  revalidatePath('/admin/presentiel')
  revalidatePath('/formations/presentiel')
  return { success: true }
}

export async function deleteSession(id: string) {
  const { ok, supabase } = await assertAdmin()
  if (!ok) return { success: false }
  // La cascade efface le rattachement à l'entreprise, l'espace de ressources et ses lignes,
  // pas les fichiers du bucket : on relève leurs chemins avant, on les retire après.
  const service = createAdminClient()
  const fichiers = await releverFichiersDuPresentiel(service, id)
  const { error } = await supabase.from('presentiel_sessions').delete().eq('id', id)
  if (!error) await retirerFichiersDuPresentielSupprime(service, fichiers)
  revalidatePath('/admin/presentiel')
  return { success: true }
}
