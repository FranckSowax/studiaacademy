export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Check, FileText } from 'lucide-react'
import { AjoutDocuments, ReponseFormateur } from '@/components/formateur/SuiviActions'
import { DetailAccord } from '@/components/formateur/DetailAccord'
import { lireDepot, lireDocuments } from '@/lib/formateur/depots'
import { ADRESSE_STUDIA, estJeton, ETAPES_FORMATEUR, etapeDuStatut, GARANTIE_DROITS, LIBELLES_FORMULE, LIBELLES_MODALITE, SUPPORTS_OUVERTS, type StatutDepot } from '@/lib/formateur/depots-regles'
import { afficherNumeroWhatsApp, WHATSAPP_NUMBER } from '@/lib/formations-ia'
import { consumeRateLimit, currentClientIp, type RateLimitRule } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { cn } from '@/lib/utils'

// Dossier personnel, ouvert par lien secret : jamais indexé, jamais transmis en référent.
export const metadata: Metadata = {
  title: 'Votre dossier formateur — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const LECTURES_PAR_IP: RateLimitRule = { limit: 300, windowSeconds: 3600 }

const SITUATIONS: Record<StatutDepot, string> = {
  recu: 'Nous avons bien reçu la description de votre formation. Nous vous écrivons sur WhatsApp pour fixer un entretien.',
  etude: 'L’équipe étudie votre demande et vous répond sur WhatsApp.',
  entretien: 'Nous vous attendons dans nos locaux pour parler de votre formation.',
  accord_propose: 'Votre protocole d’accord est prêt. Lisez ses conditions : nous le signons ensemble, dans nos locaux.',
  accord_accepte: 'Votre protocole d’accord est signé. Vous pouvez transmettre vos supports.',
  preparation: 'Nous préparons votre formation. Vous la relirez avant sa mise en ligne.',
  relecture: 'Votre formation est prête à relire. Demandez vos corrections, ou validez sa mise en ligne.',
  valide: 'Vous avez validé la mise en ligne. Nous mettons votre formation en vente.',
  en_ligne: 'Votre formation est en vente. Donnez vos cours avec Studia Live et suivez vos ventes dans votre espace formateur.',
  refuse: 'Nous ne pouvons pas donner suite à cette formation.',
  retire: 'Cette formation n’est plus en vente. Vos participants gardent leur accès.',
}

function Message({ titre, detail }: { titre: string; detail: string }) {
  return (
    <div className="mx-auto max-w-md px-6 pb-24 pt-36 text-center">
      <h1 className="font-heading text-xl font-bold text-gray-900">{titre}</h1>
      <p className="mt-2 text-gray-600">{detail}</p>
    </div>
  )
}

/** /formateurs/suivi/<jeton> — le formateur suit son dossier, ajoute ses supports et répond à l'accord. */
export default async function SuiviDepotPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  if (!estJeton(jeton)) notFound()
  if (!(await consumeRateLimit(`depot-suivi:ip:${await currentClientIp()}`, LECTURES_PAR_IP))) {
    return <Message titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const admin = createAdminClient()
  const { depot, erreur } = await lireDepot(admin, { jeton })
  if (erreur) return <Message titre="Dossier momentanément indisponible" detail="Réessayez dans un instant." />
  if (!depot) notFound()
  const { documents } = await lireDocuments(admin, depot.id)

  const etape = etapeDuStatut(depot.statut)
  const supportsOuverts = SUPPORTS_OUVERTS.includes(depot.statut)
  const rencontre = depot.entretien_le && ['entretien', 'accord_propose'].includes(depot.statut) ? depot.entretien_le : null

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6">
      <h1 className="font-heading text-3xl font-extrabold text-gray-900">{depot.titre}</h1>
      <p className="mt-1 text-sm text-gray-500">
        {depot.nom} · {LIBELLES_FORMULE[depot.formule].titre} · {depot.modalites.map((m) => LIBELLES_MODALITE[m]).join(' et ')}
      </p>
      <p className="mt-5 max-w-2xl text-lg text-gray-700">{SITUATIONS[depot.statut]}</p>
      {depot.statut === 'refuse' && depot.motif_refus && (
        <p className="mt-3 max-w-2xl whitespace-pre-line rounded-xl bg-[#fbf8f3] p-4 text-gray-700">{depot.motif_refus}</p>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-10">
          {rencontre && (
            <section aria-labelledby="entretien" className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
              <h2 id="entretien" className="font-heading text-xl font-bold text-gray-900">Notre rendez-vous</h2>
              <p className="mt-3 text-lg font-semibold text-gray-900 first-letter:uppercase">
                <time dateTime={rencontre}>
                  {new Date(rencontre).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })}
                </time>
              </p>
              <p className="mt-1 text-gray-700">Studia Academy, {ADRESSE_STUDIA}</p>
              <p className="mt-3 text-sm text-gray-600">Cet entretien ne vous engage à rien.</p>
              {depot.statut === 'entretien' && <ReponseFormateur jeton={jeton} type="changement" />}
            </section>
          )}

          {depot.statut === 'relecture' && (
            <section aria-labelledby="relecture" className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
              <h2 id="relecture" className="font-heading text-xl font-bold text-gray-900">Votre version à relire</h2>
              <p className="mt-2 text-gray-700">Rien n’est en ligne sans votre accord.</p>
              {depot.relecture_lien ? (
                <a href={depot.relecture_lien} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex rounded-xl border border-gray-900 px-5 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50">
                  Ouvrir la formation
                </a>
              ) : (
                <Link href={`/formateurs/suivi/${jeton}/relecture`} className="mt-4 inline-flex rounded-xl border border-gray-900 px-5 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50">
                  Ouvrir la formation
                </Link>
              )}
              <ReponseFormateur jeton={jeton} type="corrections" />
            </section>
          )}

          {depot.accord_propose_le && depot.statut !== 'etude' && depot.statut !== 'entretien' && depot.statut !== 'refuse' && (
            <section aria-labelledby="accord" className="rounded-2xl border border-[#f0ebe3] bg-white p-6">
              <h2 id="accord" className="font-heading text-xl font-bold text-gray-900">
                {depot.accord_accepte_le
                  ? `Votre protocole, signé le ${new Date(depot.accord_accepte_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Libreville' })}`
                  : 'Votre protocole d’accord, à signer ensemble'}
              </h2>
              <DetailAccord accord={depot} />
              {depot.statut === 'accord_propose' && <ReponseFormateur jeton={jeton} type="changement" />}
            </section>
          )}

          {depot.statut === 'en_ligne' && (
            <Link href="/professeur" className="inline-flex rounded-xl bg-[#a84d16] px-5 py-3 font-semibold text-white hover:bg-[#8a3d12]">
              Ouvrir mon espace formateur
            </Link>
          )}

          {['recu', 'etude', 'entretien'].includes(depot.statut) && (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <strong>{GARANTIE_DROITS}</strong> N’envoyez aucun fichier pour le moment : vos supports se transmettent après la signature.
            </p>
          )}

          {(supportsOuverts || documents.length > 0) && (
          <section aria-labelledby="supports">
            <h2 id="supports" className="font-heading text-xl font-bold text-gray-900">Vos supports</h2>
            {documents.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 text-sm text-gray-700">
                    <FileText className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                    <span className="min-w-0 break-words">{d.nom}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-gray-600">Aucun fichier pour le moment.{depot.lien_support ? ' Nous avons bien votre lien.' : ''}</p>
            )}
            {supportsOuverts && <AjoutDocuments jeton={jeton} />}
          </section>
          )}
        </div>

        <aside className="space-y-8">
          {etape !== null && (
            <ol aria-label="Avancement" className="space-y-4">
              {ETAPES_FORMATEUR.map((e, i) => {
                const faite = i < etape
                const encours = i === etape
                return (
                  <li key={e.titre} aria-current={encours ? 'step' : undefined} className="flex items-start gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                        faite ? 'bg-emerald-700 text-white' : encours ? 'bg-[#a84d16] text-white' : 'bg-gray-100 text-gray-500',
                      )}
                    >
                      {faite ? <Check className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className={cn('text-sm', encours ? 'font-semibold text-gray-900' : 'text-gray-600')}>
                      {e.titre}
                      {faite && <span className="sr-only"> (fait)</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
          <p className="text-sm text-gray-600">
            Une question ? Écrivez-nous sur WhatsApp au{' '}
            <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#a84d16] hover:underline">
              {afficherNumeroWhatsApp(WHATSAPP_NUMBER)}
            </a>
            .
          </p>
          <p className="text-xs text-gray-500">Ce lien est personnel : gardez-le pour vous.</p>
        </aside>
      </div>
    </div>
  )
}
