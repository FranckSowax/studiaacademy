'use client'

import { cn } from '@/lib/utils'
import { guessMethod, toLocalMsisdn, type MobileMoneyMethod } from '@/lib/ebilling/rules'

export interface MobileMoneyValue {
  /** Numéro à débiter ; vide = le numéro WhatsApp du formulaire. */
  payerPhone: string
  operateur: MobileMoneyMethod
  /** Vrai dès que la personne a choisi l'opérateur elle-même. */
  operateurChoisi: boolean
}

export const MOBILE_MONEY_INITIAL: MobileMoneyValue = {
  payerPhone: '',
  operateur: 'airtel_money',
  operateurChoisi: false,
}

const OPERATEURS: { id: MobileMoneyMethod; label: string }[] = [
  { id: 'airtel_money', label: 'Airtel Money' },
  { id: 'moov_money', label: 'Moov Money' },
]

/**
 * Opérateur à utiliser : celui choisi, sinon celui que le préfixe du numéro
 * laisse deviner (06 = Moov, 07 = Airtel).
 */
export function operateurEffectif(value: MobileMoneyValue, fallbackPhone: string): MobileMoneyMethod {
  if (value.operateurChoisi) return value.operateur
  const local = toLocalMsisdn(value.payerPhone || fallbackPhone)
  return (local ? guessMethod(local) : null) ?? value.operateur
}

/**
 * Champs du paiement Mobile Money intégré : opérateur et numéro à débiter.
 *
 * @example
 * <ChampsMobileMoney idPrefix="enroll" value={mm} onChange={setMm} fallbackPhone={form.phone} />
 */
export function ChampsMobileMoney({
  idPrefix,
  value,
  onChange,
  fallbackPhone,
}: {
  idPrefix: string
  value: MobileMoneyValue
  onChange: (value: MobileMoneyValue) => void
  /** Numéro WhatsApp déjà saisi, utilisé si le numéro à débiter est vide. */
  fallbackPhone: string
}) {
  const actif = operateurEffectif(value, fallbackPhone)
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-1.5 text-sm text-gray-700">Opérateur</legend>
        <div className="grid grid-cols-2 gap-2">
          {OPERATEURS.map((op) => (
            <label
              key={op.id}
              className={cn(
                'cursor-pointer rounded-xl border p-2.5 text-center text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-[#e97e42]',
                actif === op.id ? 'border-[#e97e42] bg-[#fff7ed] text-gray-900' : 'border-[#e2e8f0] bg-white text-gray-600',
              )}
            >
              <input
                type="radio"
                name={`${idPrefix}-operateur`}
                value={op.id}
                checked={actif === op.id}
                onChange={() => onChange({ ...value, operateur: op.id, operateurChoisi: true })}
                className="sr-only"
              />
              {op.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-payer`} className="text-sm text-gray-700">
          Numéro Mobile Money à débiter
        </label>
        <input
          id={`${idPrefix}-payer`}
          type="tel"
          inputMode="tel"
          placeholder="Identique au WhatsApp si vide"
          value={value.payerPhone}
          onChange={(e) => onChange({ ...value, payerPhone: e.target.value })}
          className="w-full rounded-xl border border-[#e2e8f0] bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#e97e42]"
        />
      </div>
    </div>
  )
}
