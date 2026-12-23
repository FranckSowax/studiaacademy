export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BoutonImprimer } from '@/components/dashboard/BoutonImprimer'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireDepot } from '@/lib/formateur/depots'
import { ADRESSE_STUDIA, GARANTIE_DROITS, LIBELLES_MODALITE } from '@/lib/formateur/depots-regles'
import { formatFcfa } from '@/lib/formateur/remuneration-regles'
import { formatPhone } from '@/lib/inbox/list'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Protocole d’accord formateur | Admin Studia', robots: { index: false } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function Article({ n, titre, children }: { n: number; titre: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 print:break-inside-avoid">
      <h2 className="font-heading text-base font-bold text-gray-900">{n}. {titre}</h2>
      {children}
    </section>
  )
}

/** Ligne à remplir à la main : un point que Studia n'a pas encore fixé. */
function ALaMain({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <p>{children}</p>
      <div className="mt-6 border-b border-dotted border-gray-500" />
      <div className="mt-7 border-b border-dotted border-gray-500" />
    </div>
  )
}

/**
 * Protocole d'accord à imprimer pour la signature sur place, rempli avec les
 * conditions du dossier. Hors de la mise en page Admin, pour s'imprimer seul.
 */
export default async function ProtocoleFormateurPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const { depot, erreur } = await lireDepot(createAdminClient(), { id })
  if (erreur) return <p role="alert" className="p-8 text-red-700">{erreur}</p>
  if (!depot?.accord_propose_le || depot.prix_vente_fcfa === null) notFound()
  const enSalle = depot.modalites.includes('presentiel')

  return (
    <main className="mx-auto max-w-3xl bg-white px-6 py-10 text-sm leading-relaxed text-gray-800 print:max-w-none print:px-0 print:py-0">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/admin/formateurs/depots/${id}`} className="font-semibold text-[#a84d16] hover:underline">Revenir au dossier</Link>
        <BoutonImprimer />
      </div>
      <article className="space-y-6">
        <header>
          <h1 className="font-heading text-2xl font-extrabold text-gray-900">Protocole d’accord</h1>
          <p className="mt-1">Distribution de la formation « {depot.titre} »</p>
        </header>
        <p>
          Entre <strong>Studia Academy</strong>, {ADRESSE_STUDIA}, ci-après « Studia », représentée par ………………………………………,
          <br />
          et <strong>{depot.nom}</strong>{depot.ville ? `, ${depot.ville}` : ''}, {formatPhone(depot.telephone)}, ci-après « le formateur ».
        </p>
        <Article n={1} titre="Droits sur la formation">
          <p>
            Le formateur déclare être l’auteur de la formation, ou avoir le droit de la vendre. Il en conserve les pleins droits,
            y compris la propriété intellectuelle de ses contenus et de ses supports. {GARANTIE_DROITS.split('. ')[1]}
          </p>
        </Article>
        <Article n={2} titre="Ce que fait Studia">
          <p>
            {depot.formule === 'interactive'
              ? 'Studia crée la version interactive de la formation à partir des supports du formateur,'
              : 'Studia met la formation en ligne avec le contenu et le déroulé du formateur,'}{' '}
            la distribue sur studia.academy et l’accompagne d’un assistant IA qui aide les étudiants. Les cours se donnent
            avec Studia Live : {depot.modalites.map((m) => LIBELLES_MODALITE[m].toLowerCase().replace('studia', 'Studia')).join(' ; ')}.
          </p>
        </Article>
        <Article n={3} titre="Relecture et mise en ligne">
          <p>Le formateur transmet ses supports après la signature. Il relit la version préparée et demande ses corrections. Rien n’est mis en vente sans sa validation.</p>
        </Article>
        <Article n={4} titre="Prix et partage des ventes">
          <ul className="list-disc space-y-1 pl-5">
            <li>Prix de vente : {formatFcfa(depot.prix_vente_fcfa)}.</li>
            {depot.part_en_ligne_pct !== null && <li>Vente en ligne : {depot.part_en_ligne_pct} % pour le formateur, {100 - depot.part_en_ligne_pct} % pour Studia.</li>}
            {depot.part_presentiel_pct !== null && <li>Place en présentiel : {depot.part_presentiel_pct} % du prix payé pour le formateur, {100 - depot.part_presentiel_pct} % pour Studia.</li>}
            {enSalle && depot.locaux_mode === 'inclus' && <li>La mise à disposition des locaux de Studia est comprise dans ce partage.</li>}
            {enSalle && depot.locaux_mode === 'payant' && <li>Locaux de Studia : {formatFcfa(depot.locaux_tarif_fcfa ?? 0)}.</li>}
          </ul>
        </Article>
        {depot.accord_precisions && (
          <Article n={5} titre="Précisions"><p className="whitespace-pre-line">{depot.accord_precisions}</p></Article>
        )}
        <Article n={depot.accord_precisions ? 6 : 5} titre="À compléter ensemble avant de signer">
          <div className="space-y-5">
            <ALaMain>Propriété de la version interactive créée par Studia :</ALaMain>
            <ALaMain>Vente de la formation par d’autres canaux, et retrait de la formation :</ALaMain>
            <ALaMain>Date et moyen de versement de la part du formateur :</ALaMain>
            <ALaMain>Durée du protocole et façon d’y mettre fin :</ALaMain>
          </div>
        </Article>
        <div className="grid grid-cols-2 gap-10 pt-6 print:break-inside-avoid">
          {['Pour Studia', 'Le formateur'].map((q) => (
            <div key={q}>
              <p className="font-semibold text-gray-900">{q}</p>
              <p className="mt-1">Fait à Libreville, le ………………</p>
              <div className="mt-20 border-t border-gray-400 pt-1 text-xs text-gray-600">Nom et signature</div>
            </div>
          ))}
        </div>
      </article>
    </main>
  )
}
