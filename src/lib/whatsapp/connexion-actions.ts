'use server'

import { requireAdmin } from '@/lib/auth/require-admin'
import { demanderCodeLiaison, lireEtatWhatsApp, redemarrerSession, type EtatWhatsApp } from './connexion'

/** État de la session WhatsApp, pour l'écran d'administration. */
export async function etatWhatsApp(): Promise<EtatWhatsApp> {
  await requireAdmin()
  return lireEtatWhatsApp()
}

/** Redémarre la session WhatsApp. */
export async function redemarrerWhatsApp(): Promise<{ ok: boolean; erreur?: string }> {
  await requireAdmin()
  return redemarrerSession()
}

/** Code de liaison par numéro de téléphone. */
export async function codeLiaisonWhatsApp(telephone: string): Promise<{ ok: boolean; code?: string; erreur?: string }> {
  await requireAdmin()
  return demanderCodeLiaison(String(telephone ?? '').slice(0, 30))
}
