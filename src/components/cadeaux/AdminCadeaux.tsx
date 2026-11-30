'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Pencil, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn, formatNumber } from '@/lib/utils'
import { corrigerBeneficiaire, renvoyerLien, type ResultatCadeauAdmin } from '@/lib/cadeaux/admin-actions'
import type { BeneficiaireAdmin, CadeauAdmin } from '@/lib/cadeaux/admin'
import type { StatutCadeau } from '@/lib/cadeaux/regles'

const STATUT_CADEAU: Record<StatutCadeau, { label: string; style: string }> = {
  en_attente_paiement: { label: 'En attente de paiement', style: 'bg-amber-50 text-amber-700' },
  paye: { label: 'Payé', style: 'bg-green-50 text-green-700' },
  annule: { label: 'Annulé', style: 'bg-gray-100 text-gray-600' },
}

const fcfa = (n: number) => `${formatNumber(n)} FCFA`
const date = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Libreville' })
    : '—'

/** État d'un bénéficiaire, en toutes lettres (jamais la couleur seule). */
function etat(b: BeneficiaireAdmin): string {
  if (b.statut === 'active') return `Activé le ${date(b.activeLe)}`
  if (b.statut === 'envoye') return 'Lien envoyé'
  if (b.statut === 'annule') return 'Annulé'
  return 'En attente du paiement'
}

/** Résultat d'un canal : « parti », « non parti » ou « — » (pas tenté / pas de coordonnée). */
const canal = (nom: string, resultat: boolean | null) =>
  `${nom} : ${resultat === true ? 'parti' : resultat === false ? 'non parti' : '—'}`

interface Edition {
  id: string
  prenom: string
  nom: string
  email: string
  phone: string
}

/**
 * Liste des cadeaux et de leurs bénéficiaires, avec renvoi des messages et
 * correction des coordonnées.
 *
 * @example
 * <AdminCadeaux cadeaux={await lireCadeaux()} />
 */
export function AdminCadeaux({ cadeaux }: { cadeaux: CadeauAdmin[] }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [edition, setEdition] = useState<Edition | null>(null)
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null)

  const lancer = (action: () => Promise<ResultatCadeauAdmin>, apres?: () => void) => {
    setRetour(null)
    demarrer(async () => {
      const r = await action()
      setRetour({ ok: r.ok, texte: r.ok ? r.message : r.error })
      if (r.ok) {
        apres?.()
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cadeaux</h1>
        <p className="text-sm text-gray-500">Formations et événements offerts, et l’état de chaque bénéficiaire.</p>
      </div>

      {retour && (
        <p
          role="status"
          className={cn(
            'rounded-xl border px-4 py-2.5 text-sm',
            retour.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700',
          )}
        >
          {retour.texte}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-white">
        {cadeaux.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">Aucun cadeau pour le moment.</p>
        ) : (
          <ul className="divide-y">
            {cadeaux.map((c) => {
              const deplie = ouvert === c.id
              const statut = STATUT_CADEAU[c.statut]
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-expanded={deplie}
                    disabled={enCours}
                    onClick={() => {
                      setOuvert(deplie ? null : c.id)
                      setEdition(null)
                    }}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 sm:grid-cols-[1.2fr_1.4fr_auto_auto]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">{c.acheteurNom}</span>
                      <span className="block truncate text-xs text-gray-500">{date(c.creeLe)}</span>
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className="block truncate text-sm text-gray-700">{c.titre}</span>
                      <span className="block text-xs text-gray-500">
                        {c.nbBeneficiaires} bénéficiaire{c.nbBeneficiaires > 1 ? 's' : ''}
                      </span>
                    </span>
                    <span className="text-right text-sm font-semibold text-gray-900">{fcfa(c.montant)}</span>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', statut.style)}>{statut.label}</span>
                  </button>

                  {deplie && (
                    <div className="space-y-3 border-t bg-gray-50 px-4 py-4 text-sm">
                      <p className="text-xs text-gray-600">
                        {c.titre} — {c.nbBeneficiaires} bénéficiaire{c.nbBeneficiaires > 1 ? 's' : ''} — acheteur :{' '}
                        {[c.acheteurPhone, c.acheteurEmail].filter(Boolean).join(' · ')}
                      </p>
                      <ul className="space-y-2">
                        {c.beneficiaires.map((b) => {
                          const modifiable = c.statut === 'paye' && (b.statut === 'en_attente' || b.statut === 'envoye')
                          const enEdition = edition?.id === b.id
                          return (
                            <li key={b.id} className="space-y-2 rounded-xl border bg-white p-3">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-semibold text-gray-900">
                                    {b.prenom} {b.nom}
                                  </p>
                                  <p className="break-all text-xs text-gray-600">
                                    {[b.email, b.phone].filter(Boolean).join(' · ') || 'Aucune coordonnée'}
                                  </p>
                                </div>
                                <p className="text-sm font-medium text-gray-800">{etat(b)}</p>
                              </div>
                              <p className="text-xs text-gray-600">
                                {canal('E-mail', b.emailEnvoye)} · {canal('WhatsApp', b.whatsappEnvoye)}
                                {b.envoyeLe ? ` · envoyé le ${date(b.envoyeLe)}` : ''}
                              </p>

                              {enEdition && edition ? (
                                <form
                                  className="grid gap-2 sm:grid-cols-2"
                                  onSubmit={(e) => {
                                    e.preventDefault()
                                    lancer(
                                      () =>
                                        corrigerBeneficiaire(edition.id, {
                                          prenom: edition.prenom,
                                          nom: edition.nom,
                                          email: edition.email,
                                          phone: edition.phone,
                                        }),
                                      () => setEdition(null),
                                    )
                                  }}
                                >
                                  {(
                                    [
                                      ['prenom', 'Prénom'],
                                      ['nom', 'Nom'],
                                      ['email', 'E-mail'],
                                      ['phone', 'Numéro WhatsApp'],
                                    ] as const
                                  ).map(([champ, libelle]) => (
                                    <label key={champ} className="text-xs text-gray-600">
                                      {libelle}
                                      <Input
                                        value={edition[champ]}
                                        disabled={enCours}
                                        onChange={(e) => setEdition({ ...edition, [champ]: e.target.value })}
                                        className="mt-1"
                                      />
                                    </label>
                                  ))}
                                  <div className="flex gap-2 sm:col-span-2">
                                    <Button type="submit" size="sm" disabled={enCours}>
                                      {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Enregistrer'}
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" disabled={enCours} onClick={() => setEdition(null)}>
                                      Annuler
                                    </Button>
                                  </div>
                                </form>
                              ) : (
                                modifiable && (
                                  <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant="outline" disabled={enCours} onClick={() => lancer(() => renvoyerLien(b.id))}>
                                      {enCours ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                                      Renvoyer
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={enCours}
                                      onClick={() =>
                                        setEdition({ id: b.id, prenom: b.prenom, nom: b.nom, email: b.email ?? '', phone: b.phone ?? '' })
                                      }
                                    >
                                      <Pencil className="mr-1 h-4 w-4" />
                                      Corriger
                                    </Button>
                                  </div>
                                )
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
