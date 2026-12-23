export const dynamic = 'force-dynamic'

import type { Metadata } from 'next'
import { FormateursOnglets } from '@/components/admin/FormateursOnglets'
import { FormateursListe, type LigneFormateurAdmin } from '@/components/admin/FormateursListe'
import { requireAdmin } from '@/lib/auth/require-admin'
import { compterDepotsATraiter } from '@/lib/formateur/depots'
import { lireNonLusParFormateur } from '@/lib/formateur/messages'
import {
  compterSessionsAnimees,
  compteDuFormateur,
  lireAPayerParFormateur,
  lireFichesFormateurs,
  lireSessionsCloturees,
} from '@/lib/formateur/remuneration'
import { createAdminClient } from '@/lib/supabase/admin'

export const metadata: Metadata = { title: 'Formateurs | Admin Studia' }

/** Admin — les formateurs : sessions animées, montant à payer, messages non lus. */
export default async function AdminFormateursPage() {
  await requireAdmin()
  const admin = createAdminClient()

  const [fiches, sessions, aPayer, nonLus, aTraiter] = await Promise.all([
    lireFichesFormateurs(admin),
    lireSessionsCloturees(admin),
    lireAPayerParFormateur(admin),
    lireNonLusParFormateur(admin),
    compterDepotsATraiter(admin),
  ])
  // WHY: un montant ou un compteur illisible ne doit jamais s'afficher comme un zéro.
  const erreur = fiches.erreur ?? aPayer.erreur ?? nonLus.erreur ?? sessions.erreur

  let lignes: LigneFormateurAdmin[] = []
  if (!erreur) {
    const animees = compterSessionsAnimees(sessions.sessions, fiches.fiches)
    const comptes = await Promise.all(fiches.fiches.map((f) => compteDuFormateur(admin, f)))
    lignes = fiches.fiches.map((f, i) => ({
      id: f.id,
      nom: f.nom,
      actif: f.actif,
      compte: comptes[i] !== null,
      animees: animees.get(f.id) ?? 0,
      aPayer: aPayer.montants.get(f.id) ?? 0,
      nonLus: nonLus.comptes.get(f.id) ?? 0,
    }))
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Formateurs</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Rémunérations et messages des formateurs. Pour désigner un formateur, donnez-lui le rôle « Formateur » dans Collaborateurs.
        </p>
      </div>
      <FormateursOnglets actif="formateurs" aTraiter={aTraiter} />
      {erreur ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{erreur}</p>
      ) : (
        <FormateursListe formateurs={lignes} />
      )}
    </div>
  )
}
