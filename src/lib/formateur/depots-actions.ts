'use server'

// ============================================
// Dépôt de formations — gestes du formateur, sans compte
// ============================================
// Le jeton du lien de suivi donne accès à UN dossier. Aucune action n'accepte
// d'identifiant de dossier du navigateur.

import { randomBytes, randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { acknowledgeSiteRequest } from '@/lib/inbox/site-request'
import { consumeRateLimit, currentClientIp, RATE_LIMITS } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { changerStatutDepot, lienSuivi, lireDepot, lireDocuments, noterEvenement, type Depot } from './depots'
import { BUCKET_DEPOTS, DepotSchema, estJeton, extensionDe, refusDocuments, SUPPORTS_OUVERTS, type SaisieDepot, type StatutDepot } from './depots-regles'

type Echec = { ok: false; error: string }
const TROP: Echec = { ok: false, error: 'Trop de demandes. Réessayez plus tard.' }
const INTROUVABLE: Echec = { ok: false, error: 'Dossier introuvable. Vérifiez votre lien de suivi.' }

function revalider(depot: Pick<Depot, 'id' | 'jeton'>) {
  revalidatePath('/admin/formateurs', 'layout')
  revalidatePath(`/formateurs/suivi/${depot.jeton}`)
}

/** Prévient l'équipe ; un WhatsApp perdu ne fait pas échouer le geste. */
async function prevenirEquipe(texte: string): Promise<void> {
  const telephone = process.env.STUDIA_TEAM_PHONE
  if (telephone) await sendWhatsApp(telephone, texte).catch(() => false)
}

/**
 * Enregistre la description d'une formation proposée sur /formateurs et renvoie
 * le jeton de suivi. Les supports ne se transmettent qu'après la signature du
 * protocole d'accord (`preparerDocuments`).
 *
 * @example
 * const r = await deposerFormation({ nom: 'Awa', telephone: '077 00 00 00', …, droits: true })
 */
export async function deposerFormation(saisie: SaisieDepot): Promise<{ ok: true; jeton: string; whatsapp: boolean } | Echec> {
  const lu = DepotSchema.safeParse(saisie)
  if (!lu.success) return { ok: false, error: lu.error.issues[0]?.message ?? 'Formulaire invalide.' }
  if (!(await consumeRateLimit(`depot-formateur:ip:${await currentClientIp()}`, RATE_LIMITS.depotFormateurPerIp))) return TROP

  const { droits, disponibilites, ...valeurs } = lu.data
  void droits // case cochée, vérifiée par le schéma ; la date est posée en base
  const admin = createAdminClient()
  const jeton = randomBytes(24).toString('base64url')
  const { data, error } = await admin.from('formateur_depots').insert({ ...valeurs, ...(disponibilites ? { disponibilites } : {}), jeton }).select('id').single()
  if (error || !data) {
    console.error(`[depots] dépôt non enregistré: ${error?.code ?? ''}`)
    return { ok: false, error: 'Dépôt impossible pour le moment. Réessayez ou écrivez-nous sur WhatsApp.' }
  }
  const id = data.id as string
  await noterEvenement(admin, id, { auteur: 'formateur', type: 'statut', texte: 'Formation décrite' })

  const accuse = await acknowledgeSiteRequest(valeurs.telephone, {
    kind: 'formateur',
    name: valeurs.nom,
    title: valeurs.titre,
    page: '/formateurs',
    lienSuivi: lienSuivi(jeton),
  })
  await prevenirEquipe(`Nouvelle formation proposée : « ${valeurs.titre} » par ${valeurs.nom}. Entretien à programmer dans l'Admin, Formateurs > Formations proposées.`)
  revalider({ id, jeton })
  return { ok: true, jeton, whatsapp: accuse.sent }
}

async function depotDuJeton(jeton: unknown): Promise<{ admin: ReturnType<typeof createAdminClient>; depot: Depot } | Echec> {
  if (!estJeton(jeton)) return INTROUVABLE
  if (!(await consumeRateLimit(`depot-formateur:jeton:${jeton}`, RATE_LIMITS.depotFormateurPerJeton))) return TROP
  const admin = createAdminClient()
  const { depot, erreur } = await lireDepot(admin, { jeton })
  if (erreur) return { ok: false, error: 'Service momentanément indisponible. Réessayez dans un instant.' }
  return depot ? { admin, depot } : INTROUVABLE
}

/**
 * Autorise l'envoi de supports : une URL d'envoi à usage unique par fichier,
 * que le navigateur utilise directement vers le stockage.
 */
export async function preparerDocuments(
  jeton: string,
  fichiers: { nom: string; taille: number }[],
): Promise<{ ok: true; envois: { chemin: string; token: string }[] } | Echec> {
  const acces = await depotDuJeton(jeton)
  if ('ok' in acces) return acces
  const { admin, depot } = acces
  if (!SUPPORTS_OUVERTS.includes(depot.statut)) return { ok: false, error: 'Les supports se transmettent après la signature du protocole d’accord.' }
  if (!Array.isArray(fichiers)) return { ok: false, error: 'Ajoutez au moins un fichier.' }
  const liste = fichiers.map((f) => ({ nom: String(f?.nom ?? '').trim().slice(-200), taille: Number(f?.taille) }))
  const recus = await lireDocuments(admin, depot.id)
  if (recus.erreur) return { ok: false, error: 'Envoi impossible pour le moment. Réessayez.' }
  const refus = refusDocuments(liste, recus.documents.length)
  if (refus) return { ok: false, error: refus }

  // Les envois interrompus ne comptent pas dans la limite.
  await admin.from('formateur_depot_documents').delete().eq('depot_id', depot.id).eq('recu', false)
  const lignes = liste.map((f) => ({ depot_id: depot.id, nom: f.nom, chemin: `${depot.id}/${randomUUID()}.${extensionDe(f.nom)}` }))
  const { error } = await admin.from('formateur_depot_documents').insert(lignes)
  if (error) return { ok: false, error: 'Envoi impossible pour le moment. Réessayez.' }

  const envois: { chemin: string; token: string }[] = []
  for (const l of lignes) {
    const { data } = await admin.storage.from(BUCKET_DEPOTS).createSignedUploadUrl(l.chemin)
    if (!data) return { ok: false, error: 'Envoi impossible pour le moment. Réessayez.' }
    envois.push({ chemin: l.chemin, token: data.token })
  }
  return { ok: true, envois }
}

/** Vérifie dans le stockage que les supports sont arrivés, et les ajoute au dossier. */
export async function confirmerDocuments(jeton: string): Promise<{ ok: true; recus: number } | Echec> {
  const acces = await depotDuJeton(jeton)
  if ('ok' in acces) return acces
  const { admin, depot } = acces
  const [attendus, presents] = await Promise.all([
    admin.from('formateur_depot_documents').select('id, chemin').eq('depot_id', depot.id).eq('recu', false),
    admin.storage.from(BUCKET_DEPOTS).list(depot.id, { limit: 100 }),
  ])
  if (attendus.error || presents.error) return { ok: false, error: 'Vérification impossible. Réessayez.' }
  const tailles = new Map((presents.data ?? []).map((o) => [`${depot.id}/${o.name}`, Number(o.metadata?.size ?? 0)]))
  let recus = 0
  for (const d of (attendus.data ?? []) as { id: string; chemin: string }[]) {
    if (!tailles.has(d.chemin)) continue
    const { error } = await admin.from('formateur_depot_documents').update({ recu: true, taille: tailles.get(d.chemin) }).eq('id', d.id)
    if (!error) recus += 1
  }
  if (recus > 0) {
    await noterEvenement(admin, depot.id, { auteur: 'formateur', type: 'note', texte: `${recus} document${recus > 1 ? 's' : ''} ajouté${recus > 1 ? 's' : ''}` })
    await prevenirEquipe(`${depot.nom} a transmis ses supports pour « ${depot.titre} ».`)
    revalider(depot)
  }
  return { ok: true, recus }
}

/** Enregistre un geste du formateur puis prévient l'équipe. */
async function repondre(
  jeton: string,
  attendus: StatutDepot[],
  vers: StatutDepot,
  valeurs: Partial<Depot>,
  detail: string,
  avis: (d: Depot) => string,
): Promise<{ ok: true } | Echec> {
  const acces = await depotDuJeton(jeton)
  if ('ok' in acces) return acces
  const { admin, depot } = acces
  if (!attendus.includes(depot.statut)) return { ok: false, error: 'Votre dossier a changé d’étape. Rechargez la page.' }
  const r = await changerStatutDepot(admin, depot, vers, 'formateur', valeurs, detail)
  if (!r.ok) return { ok: false, error: 'Enregistrement impossible. Rechargez la page et réessayez.' }
  await prevenirEquipe(avis(depot))
  revalider(depot)
  return { ok: true }
}

const lireMessage = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 1000) : '')

/** Avant la signature : autre date d'entretien ou autres conditions. Le dossier revient à l'équipe. */
export async function demanderChangement(jeton: string, message: string): Promise<{ ok: true } | Echec> {
  const texte = lireMessage(message)
  if (!texte) return { ok: false, error: 'Dites-nous ce que vous souhaitez changer.' }
  return repondre(jeton, ['entretien', 'accord_propose'], 'etude', { retour_formateur: texte }, `changement demandé : ${texte}`, (d) =>
    `${d.nom} demande un changement pour « ${d.titre} » : ${texte}`)
}

/** Le formateur demande des corrections sur la version à relire. */
export async function demanderCorrections(jeton: string, message: string): Promise<{ ok: true } | Echec> {
  const texte = lireMessage(message)
  if (!texte) return { ok: false, error: 'Écrivez les corrections à faire.' }
  return repondre(jeton, ['relecture'], 'preparation', { retour_formateur: texte }, `corrections demandées : ${texte}`, (d) =>
    `${d.nom} demande des corrections sur « ${d.titre} ».`)
}

/** Le formateur valide la version relue : elle peut être mise en vente. */
export async function validerVersion(jeton: string): Promise<{ ok: true } | Echec> {
  return repondre(jeton, ['relecture'], 'valide', { validation_le: new Date().toISOString(), retour_formateur: null }, 'mise en ligne autorisée', (d) =>
    `${d.nom} a validé « ${d.titre} ». La formation peut être mise en vente.`)
}
