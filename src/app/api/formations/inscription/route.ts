import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isValidPhone, normalizePhone } from '@/lib/whatsapp'
import { consumeRateLimit, RATE_LIMITS } from '@/lib/security/rate-limit'
import { acknowledgeSiteRequest } from '@/lib/inbox/site-request'
import { accesFormationAutorise } from '@/lib/formations/free-access'
import {
  checkProof,
  cleanMessage,
  cleanReference,
  isPaymentMethod,
  paymentSummary,
  PROOF_BUCKET,
  PROOF_MAX_BYTES,
  proofContentType,
  proofPath,
  peutRelancerPaiement,
  submissionBlocker,
} from '@/lib/formations/enrollment-payment'
import { isEbillingConfigured } from '@/lib/ebilling/client'
import { PAYMENT_RATE_LIMITS } from '@/lib/ebilling/fia-paiement'
import { startTargetPayment } from '@/lib/ebilling/paiement-cible'
import { guessMethod, toLocalMsisdn, type MobileMoneyMethod } from '@/lib/ebilling/rules'
import { estErreurComplet, etatPlaces, MESSAGE_COMPLET, STATUTS_AVEC_PLACE } from '@/lib/formations/places'
import type { EnrollmentStatus } from '@/types/formation'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function refuse(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status })
}

/**
 * POST /api/formations/inscription — demande d'inscription à une formation
 * payante, avec son mode de paiement (multipart/form-data).
 *
 * Champs : formation_id, phone, method ('cash' | 'mobile_money' | 'airtel_money'),
 * message?, et selon le mode : payer_phone? et operateur? (Mobile Money
 * intégré), ou reference? et proof (ancien transfert avec capture d'écran).
 *
 * L'inscription est enregistrée « pending ». En Mobile Money intégré, une
 * demande de paiement part sur le téléphone et l'accès s'ouvre dès la
 * confirmation ; sinon seul un admin ouvre l'accès
 * (/admin/formations/inscriptions). Le montant vient de la base, jamais du
 * formulaire.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return refuse('Connectez-vous pour vous inscrire.', 401)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return refuse('Formulaire illisible. Réessayez.')
  }

  const formationId = String(form.get('formation_id') ?? '')
  const method = form.get('method')
  const phone = normalizePhone(String(form.get('phone') ?? ''))
  const reference = cleanReference(form.get('reference'))
  const message = cleanMessage(form.get('message'))
  const proof = form.get('proof')
  const payerPhone = String(form.get('payer_phone') ?? '')
  const operateurBrut = form.get('operateur')

  if (!UUID_RE.test(formationId)) return refuse('Formation introuvable.', 404)
  if (!isPaymentMethod(method)) return refuse('Choisissez un mode de paiement.')
  if (!isValidPhone(phone)) return refuse('Numéro WhatsApp invalide.')

  // Paiement intégré : numéro à débiter (par défaut le WhatsApp) et opérateur.
  let mobile: { msisdn: string; operateur: MobileMoneyMethod } | null = null
  if (method === 'mobile_money') {
    if (!isEbillingConfigured()) {
      return refuse('Le paiement Mobile Money n’est pas disponible pour le moment. Choisissez les espèces.', 503)
    }
    const msisdn = toLocalMsisdn(payerPhone.trim() || phone)
    if (!msisdn) return refuse('Numéro Mobile Money invalide.')
    const operateur =
      operateurBrut === 'airtel_money' || operateurBrut === 'moov_money' ? operateurBrut : guessMethod(msisdn)
    if (!operateur) return refuse('Choisissez votre opérateur Mobile Money.')
    mobile = { msisdn, operateur }
  }

  if (!(await consumeRateLimit(`enroll:user:${user.id}`, RATE_LIMITS.siteRequestPerIp))) {
    return refuse('Trop de demandes. Réessayez dans une heure ou écrivez-nous sur WhatsApp.', 429)
  }

  // WHY: client service_role — l'élève n'a pas le droit d'écrire lui-même le
  // paiement ni le statut (garde-fou en base) ; tout est contrôlé ici d'abord.
  const admin = createAdminClient()

  const { data: formation } = await admin
    .from('formations')
    .select('*')
    .eq('id', formationId)
    .eq('is_published', true)
    .maybeSingle()
  if (!formation) return refuse('Formation introuvable.', 404)
  const prix = Number(formation.prix_fcfa ?? 0)
  if (!(prix > 0)) return refuse('Cette formation est gratuite : accédez-y directement depuis sa fiche.')
  if (!accesFormationAutorise(formation, user.email)) {
    return refuse("Cette formation n'est pas encore ouverte aux inscriptions.", 403)
  }

  const { data: existing } = await admin
    .from('formation_enrollments')
    .select('*')
    .eq('formation_id', formationId)
    .eq('user_id', user.id)
    .maybeSingle()
  // Une demande Mobile Money restée sans paiement peut être refaite.
  const relance = peutRelancerPaiement(existing?.status, existing?.payment_method)
  const blocker = relance ? null : submissionBlocker((existing?.status ?? null) as EnrollmentStatus | null)
  if (blocker) return refuse(blocker, 409)

  // Formation à places limitées : refus avant tout envoi de fichier (la base
  // revérifie au moment de l'enregistrement, en cas d'inscriptions simultanées).
  if (typeof formation.places_max === 'number') {
    const { count } = await admin
      .from('formation_enrollments')
      .select('id', { count: 'exact', head: true })
      .eq('formation_id', formationId)
      .in('status', [...STATUTS_AVEC_PLACE])
      .neq('user_id', user.id)
    if (etatPlaces(formation.places_max, count)?.complet) return refuse(MESSAGE_COMPLET, 409)
  }

  // Capture d'écran : obligatoire pour Airtel Money, ignorée pour les espèces.
  let path: string | null = null
  if (method === 'airtel_money') {
    if (!(proof instanceof File)) return refuse('Ajoutez la capture d’écran de votre paiement Airtel Money.')
    if (proof.size > PROOF_MAX_BYTES) return refuse('La capture d’écran dépasse 5 Mo. Réduisez-la puis réessayez.')
    const bytes = new Uint8Array(await proof.arrayBuffer())
    const checked = checkProof(bytes)
    if (!checked.ok) return refuse(checked.error)

    path = proofPath(user.id, formationId, checked.ext, Date.now())
    const { error: uploadError } = await admin.storage
      .from(PROOF_BUCKET)
      .upload(path, bytes, { contentType: proofContentType(checked.ext), upsert: false })
    if (uploadError) {
      console.error('[inscription] envoi de la preuve:', uploadError.message)
      return refuse('La capture d’écran n’a pas pu être enregistrée. Réessayez.', 500)
    }
  }

  const { data: saved, error } = await admin.from('formation_enrollments').upsert(
    {
      formation_id: formationId,
      user_id: user.id,
      status: 'pending',
      phone,
      message,
      payment_method: method,
      payment_amount_fcfa: prix,
      payment_reference: method === 'airtel_money' ? reference : null,
      payment_proof_path: path,
      admin_note: null,
      granted_at: null,
      granted_by: null,
      requested_at: new Date().toISOString(),
    },
    { onConflict: 'formation_id,user_id' },
  ).select('id').single()
  if (error || !saved) {
    console.error('[inscription] enregistrement:', error?.code)
    if (path) await admin.storage.from(PROOF_BUCKET).remove([path])
    if (error && estErreurComplet(error.message)) return refuse(MESSAGE_COMPLET, 409)
    return refuse('Inscription impossible pour le moment. Écrivez-nous sur WhatsApp.', 500)
  }

  // Nouvelle demande après un refus : l'ancienne capture ne sert plus.
  const oldPath = typeof existing?.payment_proof_path === 'string' ? existing.payment_proof_path : null
  if (oldPath && oldPath !== path) await admin.storage.from(PROOF_BUCKET).remove([oldPath])

  // Accusé WhatsApp : la demande apparaît dans /messagerie avec son paiement.
  const { data: profile } = await admin.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  // Pas de second accusé quand l'élève relance simplement son paiement.
  if (!relance) {
    await acknowledgeSiteRequest(phone, {
      kind: 'formation',
      name: profile?.full_name,
      title: formation.titre,
      details: [paymentSummary(method, prix, reference), message].filter(Boolean).join('\n'),
      page: `/formations/en-ligne/${formation.slug}`,
    })
  }

  revalidatePath('/admin/formations/inscriptions')
  revalidatePath(`/formations/en-ligne/${formation.slug}`)

  if (mobile) {
    if (!(await consumeRateLimit(`ebilling:push:${mobile.msisdn}`, PAYMENT_RATE_LIMITS.pushPerMsisdn))) {
      return refuse('Trop de demandes de paiement sur ce numéro. Réessayez plus tard.', 429)
    }
    const paiement = await startTargetPayment({
      cibleType: 'formation_enrollment',
      cibleId: saved.id as string,
      montant: prix,
      description: `Formation ${formation.titre}`,
      payerMsisdn: mobile.msisdn,
      method: mobile.operateur,
      payerLastName: (profile?.full_name as string | null) || 'Client',
      payerEmail: user.email ?? null,
    })
    // L'inscription reste enregistrée : l'élève peut relancer le paiement.
    if (!paiement.ok) return refuse(paiement.error, 502)
    return NextResponse.json({ success: true, paiementId: paiement.paiementId, paye: paiement.statut === 'paye' })
  }
  return NextResponse.json({ success: true })
}
