'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Target } from 'lucide-react'
import { lireMesSuivis } from '@/lib/entreprise/suivi-actions'
import type { ApercuSuivi } from '@/lib/entreprise/suivi-acces'

function consigne(s: ApercuSuivi): string {
  if (s.taches === 0) return 'Retrouvez votre formation, vos ressources et vos conseils, puis choisissez les tâches à mesurer.'
  if (s.echeance && s.faits < s.taches) return `C’est le moment de votre point ${s.echeance} : est-ce que l’IA vous fait gagner du temps ?`
  return 'Vos tâches sont enregistrées. Retrouvez vos ressources, vos conseils et vos progrès.'
}

/** En tête du tableau de bord : le suivi de chaque formation entreprise de l'apprenant. Rien s'il n'en a pas. */
export function CarteSuivi() {
  const [suivis, setSuivis] = useState<ApercuSuivi[]>([])
  useEffect(() => {
    let actif = true
    lireMesSuivis()
      .then((s) => actif && setSuivis(s))
      .catch(() => {})
    return () => {
      actif = false
    }
  }, [])
  return suivis.map((s) => (
    <section key={s.espaceId} aria-label={`Suivi de ${s.titre}`} className="flex flex-col gap-4 rounded-2xl border border-[#f3c9ab] bg-[#fff7ed] p-4 sm:flex-row sm:items-center sm:rounded-3xl sm:p-6">
      <Target className="hidden h-8 w-8 flex-shrink-0 text-[#e97e42] sm:block" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold text-gray-900">La suite de votre formation : {s.titre}</h2>
        <p className="mt-1 text-sm text-gray-700">{consigne(s)}</p>
      </div>
      <Link href={`/dashboard/suivi/${s.espaceId}`} className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#e97e42] px-5 text-sm font-semibold text-white hover:bg-[#d56a2e]">
        Ouvrir mon suivi
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  ))
}
