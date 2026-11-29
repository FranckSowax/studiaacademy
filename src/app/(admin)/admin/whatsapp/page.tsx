export const dynamic = 'force-dynamic'

import { WhatsAppConnexion } from '@/components/admin/WhatsAppConnexion'
import { requireAdmin } from '@/lib/auth/require-admin'
import { lireEtatWhatsApp } from '@/lib/whatsapp/connexion'

export const metadata = { title: 'Connexion WhatsApp — Admin Studia Academy' }

/** État du compte WhatsApp de la plateforme et liaison par QR code ou par code. */
export default async function AdminWhatsAppPage() {
  await requireAdmin()
  const etat = await lireEtatWhatsApp()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Connexion WhatsApp</h1>
        <p className="mt-1 text-gray-500">
          Le compte WhatsApp qui envoie les messages de la plateforme et alimente la messagerie.
        </p>
      </div>
      <WhatsAppConnexion initial={etat} />
    </div>
  )
}
