export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { FormulaireLigneLibre, SessionsARemunerer, TableauRemunerationsAdmin } from '@/components/admin/FormateurRemunerations'
import { FilMessages } from '@/components/formateur/FilMessages'
import { TuilesRemuneration } from '@/components/formateur/RemunerationFormateur'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireFil } from '@/lib/formateur/messages'
import { envoyerMessageAdmin, marquerMessagesLusAdmin } from '@/lib/formateur/messages-actions'
import { compterNonLus, FICHE_INACTIVE, regrouperParJour, SANS_COMPTE } from '@/lib/formateur/messages-regles'
import {
  compteDuFormateur,
  lireFicheFormateur,
  lireFichesFormateurs,
  lireRemunerations,
  lireSessionsARemunerer,
} from '@/lib/formateur/remuneration'
import { totauxRemuneration } from '@/lib/formateur/remuneration-regles'
import { aujourdhuiLibreville } from '@/lib/formateur/sessions'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Formateur | Admin Studia' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TITRE = 'mb-2 font-heading text-lg font-bold text-gray-900'

function LienRetour() {
  return (
    <Link href="/admin/formateurs" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#e97e42]">
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Formateurs
    </Link>
  )
}

/** Admin — fiche d'un formateur : rémunérations à saisir et à payer, et son fil de messages. */
export default async function AdminFormateurPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const admin = createAdminClient()
  const lue = await lireFicheFormateur(admin, id)
  // WHY: une panne n'est pas une fiche absente : pas de 404, le message d'indisponibilité.
  if (lue.erreur) {
    return (
      <div className="max-w-5xl space-y-8">
        <LienRetour />
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{lue.erreur}</p>
      </div>
    )
  }
  const fiche = lue.fiche
  if (!fiche) notFound()

  const fiches = await lireFichesFormateurs(admin)
  const [compte, remunerations, fil, sessions] = await Promise.all([
    compteDuFormateur(admin, fiche),
    lireRemunerations(admin, id),
    lireFil(admin, id),
    lireSessionsARemunerer(admin, id, fiches.fiches),
  ])
  const aujourdhui = aujourdhuiLibreville()
  const erreur = remunerations.erreur ?? fil.erreur ?? sessions.erreur ?? fiches.erreur

  return (
    <div className="max-w-5xl space-y-8">
      <LienRetour />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-extrabold text-gray-900">{fiche.nom}</h1>
          {!fiche.actif && <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">Inactif</span>}
        </div>
        <dl className="grid gap-x-6 gap-y-2 rounded-2xl border bg-white p-4 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-gray-500">E-mail</dt>
            <dd className="break-all text-gray-900">{fiche.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">WhatsApp</dt>
            <dd className="text-gray-900">{fiche.whatsapp ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Compte</dt>
            <dd className={compte ? 'text-gray-900' : 'text-amber-700'}>{compte ? 'Relié' : 'Pas encore de compte'}</dd>
          </div>
        </dl>
        {!remunerations.erreur && <TuilesRemuneration totaux={totauxRemuneration(remunerations.lignes, aujourdhui)} />}
      </section>

      {erreur ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p>
      ) : (
        <>
          <section>
            <h2 className={TITRE}>Sessions animées sans rémunération ({sessions.sessions.length})</h2>
            <SessionsARemunerer collaboratorId={id} sessions={sessions.sessions.map((s) => ({ id: s.id, titre: s.titre, date: s.date }))} />
          </section>

          <section className="space-y-3">
            <h2 className={TITRE}>Rémunérations</h2>
            <TableauRemunerationsAdmin lignes={remunerations.lignes} aujourdhui={aujourdhui} />
            <FormulaireLigneLibre collaboratorId={id} aujourdhui={aujourdhui} />
          </section>

          <section>
            <h2 className={TITRE}>Messages</h2>
            <FilMessages
              jours={regrouperParJour(fil.messages, 'admin', { formateur: fiche.nom, admin: 'Studia Academy' }, aujourdhui)}
              nonLus={compterNonLus(fil.messages, 'admin')}
              envoyer={envoyerMessageAdmin.bind(null, id)}
              marquerLus={marquerMessagesLusAdmin.bind(null, id)}
              envoiImpossible={!fiche.actif ? FICHE_INACTIVE : compte ? null : SANS_COMPTE}
              vide="Aucun message avec ce formateur pour le moment."
            />
          </section>
        </>
      )}
    </div>
  )
}
