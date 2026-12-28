export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Check, Download, ExternalLink } from 'lucide-react'
import { ArretMessages, ChoixInscription, ConditionsForm, DeclarationInscription, PieceCandidat } from '@/components/concours/SuiviCandidat'
import { aujourdhuiLibreville, dateLongue, joursAvant } from '@/lib/concours/regles'
import { lireDossier, type Dossier } from '@/lib/concours/suivi'
import { dateHeure, datesDossier, estJetonDossier, ETAPES, etapeDossier, JOURS_CONSERVATION, LIBELLES_ETAPES, piecesManquantes, type EtapeDossier } from '@/lib/concours/suivi-regles'
import { ADRESSE_STUDIA } from '@/lib/formateur/depots-regles'
import { afficherNumeroWhatsApp, WHATSAPP_NUMBER } from '@/lib/formations-ia'
import { consumeRateLimit, currentClientIp } from '@/lib/security/rate-limit'
import { createAdminClient } from '@/lib/supabase/admin'
import { cn } from '@/lib/utils'

// Dossier personnel, ouvert par lien secret : jamais indexé, jamais transmis en référent.
export const metadata: Metadata = {
  title: 'Votre dossier de concours — Studia Academy',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
}

const TITRE = 'font-heading text-xl font-bold text-gray-900'

function Message({ titre, detail }: { titre: string; detail: string }) {
  return (
    <div className="mx-auto max-w-md px-6 pb-24 pt-36 text-center">
      <h1 className="font-heading text-xl font-bold text-gray-900">{titre}</h1>
      <p className="mt-2 text-gray-600">{detail}</p>
    </div>
  )
}

/** Ce que le candidat doit faire maintenant, en une phrase. */
function situation(d: Dossier, etape: EtapeDossier): string {
  if (d.resultat === 'admis') return 'Félicitations, vous êtes admis(e) !'
  if (etape === 'termine') return 'Votre dossier est terminé. Écrivez-nous pour préparer la prochaine session.'
  if (etape === 'resultats') return 'Vous avez passé l’épreuve. Nous vous prévenons dès que les résultats sont annoncés.'
  if (etape === 'epreuve') return 'Votre inscription est faite. Nous vous rappelons les dates importantes sur WhatsApp.'
  if (etape === 'inscription') return 'Votre dossier est complet. Il reste à faire votre inscription.'
  if (d.conditions_avis === 'non_remplies') return 'Un point est à voir avec vous sur les conditions, avant de continuer.'
  const n = piecesManquantes(d.pieces).length
  if (!d.conditions_lues_le) return 'Commencez par vérifier que vous remplissez les conditions.'
  return n ? `Il vous reste ${n} pièce${n > 1 ? 's' : ''} à envoyer.` : 'Vous avez tout envoyé. Nous vérifions votre dossier.'
}

/** /concours/suivi/<jeton> — le candidat complète son dossier, s'inscrit avec le guide ou prend rendez-vous. */
export default async function SuiviConcoursPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params
  if (!estJetonDossier(jeton)) notFound()
  if (!(await consumeRateLimit(`dossier-concours:ip:${await currentClientIp()}`, { limit: 300, windowSeconds: 3600 }))) {
    return <Message titre="Trop de demandes" detail="Réessayez dans quelques minutes." />
  }
  const { dossier, erreur } = await lireDossier(createAdminClient(), { jeton })
  if (erreur) return <Message titre="Dossier momentanément indisponible" detail="Réessayez dans un instant." />
  if (!dossier || dossier.arrete) notFound()
  return <DossierCandidat d={dossier} aujourdHui={aujourdhuiLibreville()} />
}

function DossierCandidat({ d, aujourdHui }: { d: Dossier; aujourdHui: string }) {
  const etape = etapeDossier(d, aujourdHui)
  const rang = ETAPES.indexOf(etape)
  const c = d.concours
  const dates = datesDossier(d, aujourdHui)
  const lignes = [
    ['Ouverture des inscriptions', dates.ouverture],
    ['Date limite d’inscription', dates.limite],
    ['Épreuve', dates.epreuve],
    ['Résultats', dates.resultats],
  ] as const
  const avantInscription = !d.inscrit_le && etape !== 'termine'
  const lienGuide = `/concours/suivi/${d.jeton}/guide`

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6">
      <p className="text-sm text-gray-500">Dossier de {d.nom}</p>
      <h1 className="mt-1 font-heading text-3xl font-extrabold text-gray-900">{c.intitule}</h1>
      <p className="mt-4 max-w-2xl text-lg text-gray-700">{situation(d, etape)}</p>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-12">
          {avantInscription && (
            <section aria-labelledby="conditions">
              <h2 id="conditions" className={TITRE}>Les conditions</h2>
              {c.nationalites && <p className="mt-3 text-gray-700">{c.nationalites}</p>}
              {c.conditions && <p className="mt-2 whitespace-pre-line text-gray-700">{c.conditions}</p>}
              {d.conditions_avis === 'non_remplies' && d.conditions_note && (
                <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">{d.conditions_note}</p>
              )}
              {d.conditions_avis === 'ok' ? (
                <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <Check className="h-4 w-4" aria-hidden /> Conditions vérifiées par l’équipe
                </p>
              ) : (
                <ConditionsForm
                  jeton={d.jeton}
                  valeurs={{ date_naissance: d.date_naissance ?? '', nationalite: d.nationalite ?? '', diplome: d.diplome ?? '' }}
                  envoye={!!d.conditions_lues_le && d.conditions_avis === 'a_verifier'}
                />
              )}
            </section>
          )}

          {d.pieces.length > 0 && avantInscription && (
            <section aria-labelledby="pieces">
              <h2 id="pieces" className={TITRE}>Vos pièces</h2>
              <p className="mt-2 text-sm text-gray-600">Une photo nette suffit, ou un PDF. 10 Mo maximum par pièce.</p>
              <ul className="mt-4 divide-y divide-[#f0ebe3] border-y border-[#f0ebe3]">
                {d.pieces.map((p) => (
                  <PieceCandidat key={p.id} jeton={d.jeton} piece={{ id: p.id, intitule: p.intitule, statut: p.statut, nom_fichier: p.nom_fichier, commentaire: p.commentaire }} accordDonne={!!d.consentement_le} />
                ))}
              </ul>
              <p className="mt-3 text-sm text-gray-500">
                Seule l’équipe Studia Academy voit vos pièces. Elles sont supprimées {JOURS_CONSERVATION} jours après la fin de votre dossier.
              </p>
            </section>
          )}

          {avantInscription && (
            <section aria-labelledby="inscription">
              <h2 id="inscription" className={TITRE}>Votre inscription</h2>
              {d.mode_inscription === 'studia' ? (
                <p className="mt-3 text-gray-700">L’équipe dépose votre dossier. Nous vous confirmons ici et sur WhatsApp dès que c’est fait.</p>
              ) : (
                <>
                  <p className="mt-3 text-gray-700">
                    {dates.ouverture && joursAvant(dates.ouverture, aujourdHui) > 0 ? `Les inscriptions ouvrent le ${dateLongue(dates.ouverture)}. ` : ''}
                    Suivez le guide pas à pas, ou venez le faire avec nous. Votre compte et votre mot de passe restent à vous.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <a href={lienGuide} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-[#a84d16] px-5 py-3 text-sm font-semibold text-white hover:bg-[#8a3d12]">
                      Ouvrir mon guide <ExternalLink className="h-4 w-4" aria-hidden />
                    </a>
                    <a href={`${lienGuide}?telecharger=1`} className="inline-flex items-center gap-2 rounded-xl border border-gray-900 px-5 py-3 text-sm font-semibold text-gray-900 hover:bg-gray-50">
                      Télécharger <Download className="h-4 w-4" aria-hidden />
                    </a>
                  </div>
                  {d.rdv_le ? (
                    <div className="mt-6 rounded-xl bg-[#fbf8f3] p-4">
                      <p className="font-semibold text-gray-900 first-letter:uppercase">{dateHeure(d.rdv_le)}</p>
                      <p className="mt-1 text-gray-700">Studia Academy, {ADRESSE_STUDIA}. Apportez vos pièces originales et votre téléphone.</p>
                    </div>
                  ) : d.rdv_souhait ? (
                    <p className="mt-6 rounded-xl bg-[#fbf8f3] p-4 text-gray-700">Rendez-vous demandé : {d.rdv_souhait}. Nous vous confirmons l’heure sur WhatsApp.</p>
                  ) : null}
                  <ChoixInscription jeton={d.jeton} aRdv={!!d.rdv_le || !!d.rdv_souhait} />
                </>
              )}
              {d.mode_inscription !== 'studia' && <DeclarationInscription jeton={d.jeton} dateConnue={!!c.date_epreuve} />}
            </section>
          )}

          {d.inscrit_le && (
            <section aria-labelledby="fait">
              <h2 id="fait" className={TITRE}>Votre inscription</h2>
              <p className="mt-3 text-gray-700">
                Notée le {dateLongue(aujourdhuiLibreville(new Date(d.inscrit_le)))}
                {d.numero_dossier ? `, numéro ${d.numero_dossier}` : ''}. Une erreur ? Écrivez-nous sur WhatsApp.
              </p>
            </section>
          )}
        </div>

        <aside className="space-y-8 lg:sticky lg:top-28 lg:self-start">
          <ol className="space-y-3" aria-label="Avancement du dossier">
            {ETAPES.map((e, i) => (
              <li key={e} aria-current={i === rang ? 'step' : undefined} className={cn('flex items-center gap-3 text-sm', i === rang ? 'font-bold text-gray-900' : i < rang ? 'text-gray-700' : 'text-gray-400')}>
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs', i < rang ? 'bg-emerald-600 text-white' : i === rang ? 'bg-[#a84d16] text-white' : 'border border-gray-300')}>
                  {i < rang ? <Check className="h-3.5 w-3.5" aria-label="fait" /> : i + 1}
                </span>
                {LIBELLES_ETAPES[e]}
              </li>
            ))}
          </ol>
          <dl className="space-y-3 border-t border-[#f0ebe3] pt-6 text-sm">
            {lignes.map(([libelle, date]) => (
              <div key={libelle}>
                <dt className="text-gray-500">{libelle}</dt>
                <dd className="font-semibold text-gray-900">{date ? dateLongue(date) : 'À confirmer'}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t border-[#f0ebe3] pt-6 text-sm">
            <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#a84d16] hover:underline">
              Une question ? {afficherNumeroWhatsApp(WHATSAPP_NUMBER)}
            </a>
            {etape !== 'termine' && <ArretMessages jeton={d.jeton} arretes={d.messages_stop} />}
          </div>
        </aside>
      </div>
    </div>
  )
}
