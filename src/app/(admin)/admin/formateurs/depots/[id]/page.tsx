export const dynamic = 'force-dynamic'
// La lecture des supports et le sommaire durent une à deux minutes.
export const maxDuration = 300

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react'
import { AccordForm, BoutonCopier, BoutonDepot, EntretienForm, NoteForm, PreparerFormation, RefusForm, RelectureForm, SignatureForm } from '@/components/admin/DepotActions'
import { BadgeStatutDepot } from '@/components/formateur/BadgeStatutDepot'
import { DetailAccord } from '@/components/formateur/DetailAccord'
import { requireAdmin } from '@/lib/auth/require-admin'
import { formatPhone } from '@/lib/inbox/list'
import { lienSuivi, lireConditions, lireDepot, lireDocuments, lireEvenements, lireVentes, type Depot } from '@/lib/formateur/depots'
import { lireEtatFormation } from '@/lib/formateur/depots-formation'
import {
  blocageMiseEnVente,
  blocageRelecture,
  LIBELLES_FORMULE,
  LIBELLES_MODALITE,
  transitionDepotPermise,
  type ConditionsFormateur,
  type SaisieAccord,
} from '@/lib/formateur/depots-regles'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'
import { aujourdhuiLibreville } from '@/lib/formateur/sessions'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Formation proposée | Admin Studia' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const H2 = 'font-heading text-lg font-bold text-gray-900'
const BLOC = 'space-y-4 rounded-2xl border bg-white p-5'
const LIEN = 'text-[#a84d16] hover:underline'

const moment = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Libreville' })
/** Valeur d'un champ « date et heure », à l'heure de Libreville (UTC+1 toute l'année). */
const champDate = (iso: string) => new Date(new Date(iso).getTime() + 3_600_000).toISOString().slice(0, 16)
const AUTEURS = { formateur: 'Formateur', admin: 'Studia', agent: 'Agent' } as const

/** Accord pré-rempli : la dernière proposition, sinon les souhaits du formateur et les conditions par défaut. */
function accordInitial(d: Depot, c: ConditionsFormateur): SaisieAccord {
  const t = (n: number | null) => (n === null ? '' : String(n))
  if (d.accord_propose_le) {
    return { prix: t(d.prix_vente_fcfa), partEnLigne: t(d.part_en_ligne_pct), partPresentiel: t(d.part_presentiel_pct), locauxMode: d.locaux_mode ?? '', locauxTarif: t(d.locaux_tarif_fcfa), precisions: d.accord_precisions ?? '' }
  }
  const enSalle = d.modalites.includes('presentiel')
  return {
    prix: t(d.prix_souhaite_fcfa),
    partEnLigne: d.modalites.includes('en_ligne') ? t(c.part_en_ligne_pct) : '',
    partPresentiel: enSalle ? t(c.part_presentiel_pct) : '',
    locauxMode: enSalle ? (c.locaux_mode ?? '') : 'sans_objet',
    locauxTarif: enSalle ? t(c.locaux_tarif_fcfa) : '',
    precisions: [enSalle && c.locaux_precision ? `Locaux : ${c.locaux_precision}` : null, c.versement ? `Versement : ${c.versement}` : null].filter(Boolean).join('\n'),
  }
}

function Info({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-gray-500">{titre}</dt>
      <dd className="break-words text-gray-900">{children}</dd>
    </div>
  )
}

/** Admin — un dossier : entretien, protocole signé, préparation, relecture du formateur, vente, part due. */
export default async function AdminDepotPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const admin = createAdminClient()
  const { depot, erreur } = await lireDepot(admin, { id })
  if (erreur) return <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p>
  if (!depot) notFound()

  const [documents, evenements, { conditions }, formation, ventes] = await Promise.all([
    lireDocuments(admin, id),
    lireEvenements(admin, id),
    lireConditions(admin),
    depot.formation_id ? lireEtatFormation(admin, depot.formation_id) : Promise.resolve({ etat: null, erreur: null }),
    lireVentes(admin, depot),
  ])
  const { statut } = depot
  const etat = formation.etat
  const enPreparation = statut === 'accord_accepte' || statut === 'preparation'
  const avantVente = enPreparation || statut === 'relecture' || statut === 'valide'
  const accordModifiable = transitionDepotPermise(statut, 'accord_propose')
  const blocage = etat
    ? blocageMiseEnVente({ statut, modalites: depot.modalites, formationId: depot.formation_id, lecons: etat.lecons, liveCode: etat.liveCode, datesPubliees: etat.datesPubliees })
    : null
  const blocageAvantRelecture = etat
    ? blocageRelecture({ modalites: depot.modalites, formationId: depot.formation_id, lecons: etat.lecons, liveCode: etat.liveCode, lien: null })
    : null

  return (
    <div className="max-w-6xl space-y-6">
      <Link href="/admin/formateurs/depots" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#a84d16]">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Formations proposées
      </Link>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-2xl font-extrabold text-gray-900">{depot.titre}</h1>
          <BadgeStatutDepot statut={statut} />
        </div>
        <p className="mt-1 text-sm text-gray-600">
          {LIBELLES_FORMULE[depot.formule].titre} · {depot.modalites.map((m) => LIBELLES_MODALITE[m]).join(' · ')}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          {/* Le geste attendu à cette étape */}
          {(statut === 'recu' || statut === 'etude' || statut === 'entretien') && (
            <section className={BLOC}>
              <h2 className={H2}>{statut === 'entretien' ? 'Entretien prévu' : 'Fixer l’entretien'}</h2>
              {statut === 'etude' && depot.retour_formateur && (
                <p className="whitespace-pre-line rounded-xl bg-orange-50 p-3 text-sm text-orange-950">
                  <strong>Changement demandé :</strong> {depot.retour_formateur}
                </p>
              )}
              {depot.disponibilites && <p className="text-sm text-gray-700"><strong>Ses disponibilités :</strong> {depot.disponibilites}</p>}
              <EntretienForm key={depot.entretien_le ?? 'nouveau'} id={id} initial={depot.entretien_le ? champDate(depot.entretien_le) : ''} />
              {statut === 'recu' && <BoutonDepot id={id} geste="etude" />}
              {transitionDepotPermise(statut, 'accord_propose') && (
                <details open={statut === 'entretien' || depot.accord_propose_le !== null}>
                  <summary className="cursor-pointer text-sm font-medium text-gray-700">Préparer le protocole d’accord</summary>
                  <div className="mt-4"><AccordForm id={id} initial={accordInitial(depot, conditions)} modalites={depot.modalites} renvoi={depot.accord_propose_le !== null} /></div>
                </details>
              )}
              <RefusForm id={id} />
            </section>
          )}

          {statut === 'accord_propose' && (
            <section className={BLOC}>
              <h2 className={H2}>Protocole à signer sur place</h2>
              {depot.entretien_le && <p className="text-sm text-gray-700">Entretien le {moment(depot.entretien_le)}.</p>}
              <DetailAccord accord={depot} />
              <p><Link href={`/protocole-formateur/${id}`} target="_blank" className={`text-sm font-medium ${LIEN}`}>Ouvrir le protocole à imprimer</Link></p>
              <SignatureForm id={id} aujourdhui={aujourdhuiLibreville()} />
              <details>
                <summary className="cursor-pointer text-sm font-medium text-gray-700">Changer les conditions</summary>
                <div className="mt-4"><AccordForm id={id} initial={accordInitial(depot, conditions)} modalites={depot.modalites} renvoi /></div>
              </details>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-gray-700">{depot.entretien_le ? 'Déplacer l’entretien' : 'Fixer l’entretien'}</summary>
                <div className="mt-4"><EntretienForm key={depot.entretien_le ?? 'nouveau'} id={id} initial={depot.entretien_le ? champDate(depot.entretien_le) : ''} /></div>
              </details>
              <RefusForm id={id} />
            </section>
          )}

          {statut === 'refuse' && (
            <section className={BLOC}>
              <h2 className={H2}>Formation refusée</h2>
              <p className="whitespace-pre-line text-sm text-gray-700">{depot.motif_refus}</p>
              <BoutonDepot id={id} geste="rouvrir" />
            </section>
          )}

          {(avantVente || statut === 'en_ligne' || statut === 'retire') && (
            <section className={BLOC}>
              <h2 className={H2}>{statut === 'en_ligne' ? 'Formation en vente' : statut === 'retire' ? 'Formation retirée de la vente' : statut === 'relecture' ? 'Relecture en cours chez le formateur' : statut === 'valide' ? 'Validée par le formateur' : 'Préparer la formation'}</h2>
              {enPreparation && depot.retour_formateur && (
                <p className="whitespace-pre-line rounded-xl bg-orange-50 p-3 text-sm text-orange-950">
                  <strong>Corrections demandées :</strong> {depot.retour_formateur}
                </p>
              )}
              {enPreparation && !depot.formation_id && documents.documents.length === 0 && !depot.lien_support && (
                <p className="text-sm text-gray-700">Le formateur n’a pas encore transmis ses supports.</p>
              )}
              {statut === 'relecture' && <p className="text-sm text-gray-700">Il demande ses corrections ou valide la mise en ligne depuis son lien de suivi.</p>}
              {formation.erreur && <p role="alert" className="text-sm text-red-700">{formation.erreur}</p>}
              {!depot.formation_id && enPreparation && (
                depot.generation_id ? (
                  <div className="space-y-3 text-sm text-gray-700">
                    <p>
                      La transformation est commencée. <Link href={`/admin/formations/generer/${depot.generation_id}`} className={LIEN}>Ouvrir l’atelier</Link> pour valider le
                      sommaire, générer les leçons et créer la fiche. Elle restera en brouillon jusqu’à la mise en vente ici.
                    </p>
                    <details>
                      <summary className="cursor-pointer font-medium">La lecture des supports a échoué ?</summary>
                      <div className="mt-3"><PreparerFormation id={id} formule={depot.formule} /></div>
                    </details>
                  </div>
                ) : (
                  <PreparerFormation id={id} formule={depot.formule} />
                )
              )}
              {depot.formation_id && etat && (
                <>
                  <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <Info titre="Fiche"><Link href={`/admin/formations/${depot.formation_id}`} className={LIEN}>Modifier la fiche et les leçons</Link></Info>
                    <Info titre="Contenu en ligne">{etat.liveCode ? `Studia Live (${etat.liveCode})` : `${etat.lecons} leçon${etat.lecons > 1 ? 's' : ''}`}</Info>
                    <Info titre="Page publique">{etat.publiee ? <Link href={`/formations/en-ligne/${etat.slug}`} target="_blank" className={LIEN}>Voir la page</Link> : 'Non publiée'}</Info>
                  </dl>
                  {depot.modalites.includes('presentiel') && (
                    <div className="text-sm text-gray-700">
                      <p className="font-medium text-gray-900">Dates en présentiel</p>
                      {etat.dates.length > 0 ? (
                        <ul className="mt-1 space-y-1">
                          {etat.dates.map((d) => (
                            <li key={d.id}>{moment(d.date_debut)} · {d.places_reservees} / {d.places_total} places{d.is_published ? '' : ' · non publiée'}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1">Aucune date.</p>
                      )}
                      <p className="mt-1"><Link href="/admin/formations" className={LIEN}>Programmer une date</Link> depuis la carte de la formation.</p>
                    </div>
                  )}
                  <p className="text-sm text-gray-700">
                    Pour confier une séance Studia Live au formateur : <Link href="/admin/studia-live/attribution" className={LIEN}>attribuer une session</Link>.
                  </p>
                </>
              )}
              {statut === 'preparation' && etat && (
                <div className="border-t pt-4">
                  {blocageAvantRelecture && <p className="mb-2 text-sm text-gray-600">{blocageAvantRelecture}</p>}
                  <RelectureForm id={id} lienInitial={depot.relecture_lien ?? ''} lienRequis={blocageAvantRelecture !== null} />
                </div>
              )}
              {statut === 'valide' && etat && (
                <div className="border-t pt-4">
                  {blocage && <p className="mb-2 text-sm text-gray-600">{blocage}</p>}
                  <BoutonDepot id={id} geste="vente" principal disabled={blocage !== null} />
                </div>
              )}
              {statut === 'retire' && <BoutonDepot id={id} geste="reprendre" />}
              {statut !== 'retire' && <BoutonDepot id={id} geste="retirer" />}
            </section>
          )}

          {depot.accord_accepte_le && (
            <section className={BLOC}>
              <h2 className={H2}>Ventes et part du formateur</h2>
              {ventes.erreur ? (
                <p role="alert" className="text-sm text-red-700">{ventes.erreur}</p>
              ) : (
                <>
                  <dl className="grid gap-3 text-sm sm:grid-cols-4">
                    <Info titre={`${ventes.ventes.nombre} vente${ventes.ventes.nombre > 1 ? 's' : ''}`}><strong>{formatFcfa(ventes.ventes.total)}</strong></Info>
                    <Info titre="Sa part"><strong>{formatFcfa(ventes.ventes.part)}</strong></Info>
                    <Info titre="Déjà enregistré"><strong>{formatFcfa(ventes.ventes.enregistre)}</strong></Info>
                    <Info titre="Reste à enregistrer"><strong>{formatFcfa(ventes.ventes.reste)}</strong></Info>
                  </dl>
                  <ul className="space-y-1 text-sm text-gray-700">
                    {([['En ligne', ventes.ventes.enLigne, depot.part_en_ligne_pct], ['En présentiel', ventes.ventes.presentiel, depot.part_presentiel_pct]] as const).map(
                      ([lieu, v, pct]) =>
                        v.nombre > 0 && (
                          <li key={lieu}>
                            {lieu} : {formatFcfa(v.total)}, {pct === null ? <strong className="text-red-700">aucune part prévue dans le protocole</strong> : `part de ${pct} % : ${formatFcfa(v.part)}`}
                          </li>
                        ),
                    )}
                  </ul>
                  <p className="text-xs text-gray-500">Inscriptions en ligne ouvertes et réservations en salle confirmées. {depot.locaux_mode === 'payant' && 'Le tarif des locaux n’est pas déduit.'}</p>
                  {ventes.ventes.reste > 0 && depot.collaborator_id && <BoutonDepot id={id} geste="part" />}
                </>
              )}
              {depot.collaborator_id ? (
                <p className="text-sm"><Link href={`/admin/formateurs/${depot.collaborator_id}`} className={LIEN}>Paiements et messages du formateur</Link></p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-gray-700">Son espace lui permet de voir ses formations, ses ventes, ses séances et d’ouvrir Studia Live.</p>
                  <BoutonDepot id={id} geste="espace" />
                </div>
              )}
              <p className="text-sm"><Link href={`/protocole-formateur/${id}`} target="_blank" className={LIEN}>Voir le protocole</Link></p>
              {enPreparation && accordModifiable && (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-gray-700">Changer les conditions</summary>
                  <p className="mt-2 text-sm text-gray-600">Le protocole devra être signé de nouveau.</p>
                  <div className="mt-4"><AccordForm id={id} initial={accordInitial(depot, conditions)} modalites={depot.modalites} renvoi /></div>
                </details>
              )}
            </section>
          )}

          {depot.etude && (
            <section className={BLOC}>
              <h2 className={H2}>Fiche d’étude de l’agent</h2>
              <p className="whitespace-pre-line text-sm text-gray-800">{depot.etude.avis}</p>
              {depot.etude.points_a_completer.length > 0 && (
                <div className="text-sm text-gray-800">
                  <p className="font-medium">À compléter</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">{depot.etude.points_a_completer.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
              )}
              {depot.etude.reponse_proposee && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-gray-900">Réponse WhatsApp proposée (non envoyée)</p>
                  <p className="whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm text-gray-800">{depot.etude.reponse_proposee}</p>
                  <BoutonCopier texte={depot.etude.reponse_proposee} label="Copier la réponse" />
                </div>
              )}
            </section>
          )}

          <section className={BLOC}>
            <h2 className={H2}>La formation</h2>
            <p className="whitespace-pre-line text-sm text-gray-800">{depot.description}</p>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Info titre="Domaine">{depot.domaine ?? 'Non précisé'}</Info>
              <Info titre="Public visé">{depot.public_vise ?? 'Non précisé'}</Info>
              <Info titre="Durée">{depot.duree ?? 'Non précisée'}</Info>
              <Info titre="Prix souhaité">{depot.prix_souhaite_fcfa ? formatFcfa(depot.prix_souhaite_fcfa) : 'Non précisé'}</Info>
            </dl>
            <div>
              <h3 className="text-sm font-medium text-gray-900">Supports</h3>
              {documents.erreur && <p role="alert" className="text-sm text-red-700">{documents.erreur}</p>}
              <ul className="mt-2 space-y-2 text-sm">
                {documents.documents.map((d) => (
                  <li key={d.id}>
                    <a href={`/api/admin/formateurs/documents/${d.id}`} className={`inline-flex items-center gap-2 ${LIEN}`}>
                      <FileText className="h-4 w-4 shrink-0" aria-hidden />
                      {d.nom}
                    </a>
                  </li>
                ))}
                {depot.lien_support && (
                  <li>
                    <a href={depot.lien_support} target="_blank" rel="noopener noreferrer nofollow" className={`inline-flex items-center gap-2 break-all ${LIEN}`}>
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
                      {depot.lien_support}
                    </a>
                  </li>
                )}
                {!documents.erreur && documents.documents.length === 0 && !depot.lien_support && <li className="text-gray-600">Aucun support pour le moment.</li>}
              </ul>
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-6">
          <section className={BLOC}>
            <h2 className={H2}>{depot.nom}</h2>
            <dl className="space-y-3 text-sm">
              <Info titre="WhatsApp">{formatPhone(depot.telephone)}</Info>
              <Info titre="E-mail">{depot.email ?? 'Non donné'}</Info>
              {depot.ville && <Info titre="Ville">{depot.ville}</Info>}
              {depot.presentation && <Info titre="Parcours"><span className="whitespace-pre-line">{depot.presentation}</span></Info>}
              <Info titre="Venu de">{depot.src ?? 'Direct'}</Info>
            </dl>
            <BoutonCopier texte={lienSuivi(depot.jeton)} label="Copier son lien de suivi" />
          </section>
          <section className={BLOC}>
            <h2 className={H2}>Historique</h2>
            <NoteForm id={id} />
            <ol className="space-y-3 text-sm">
              {evenements.map((e) => (
                <li key={e.id}>
                  <p className="text-xs text-gray-500">{moment(e.created_at)} · {AUTEURS[e.auteur]}{e.type === 'note' ? ' · note' : ''}</p>
                  <p className="whitespace-pre-line break-words text-gray-800">{e.texte}</p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  )
}
