'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, GraduationCap } from 'lucide-react'
import { situationEspaceFormateur } from '@/lib/formateur/acces-actions'
import type { SituationAcces } from '@/lib/formateur/acces-regles'

const TEXTES: Record<Exclude<SituationAcces, 'refuse'>, { titre: string; detail: string }> = {
  formateur: { titre: 'Vous êtes formateur Studia Academy', detail: 'Ouvrez votre espace formateur et Studia Live.' },
  // WHY: le mode professeur n'est plus proposé à l'inscription ; sans ce lien,
  // un ancien professeur n'aurait plus de chemin vers ses corrections et ses classes.
  outils_scolaires: { titre: 'Vos outils de professeur', detail: 'Retrouvez vos corrections de copies et vos classes.' },
}

/** Bandeau du tableau de bord élève, affiché à un formateur désigné (il mène
 * à son espace) et à un ancien professeur (il mène à ses outils scolaires). */
export function LienEspaceFormateur() {
  const [situation, setSituation] = useState<SituationAcces>('refuse')

  useEffect(() => {
    let actif = true
    situationEspaceFormateur()
      .then((s) => {
        if (actif) setSituation(s)
      })
      .catch(() => undefined)
    return () => {
      actif = false
    }
  }, [])

  if (situation === 'refuse') return null
  const texte = TEXTES[situation]

  return (
    <Link
      href="/professeur"
      className="group mb-4 flex items-center gap-3 rounded-2xl border border-[#f0ebe3] bg-white px-4 py-3 shadow-sm transition-shadow hover:shadow-md sm:mb-6"
    >
      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#fff7ed]">
        <GraduationCap className="h-5 w-5 text-[#e97e42]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-gray-900">{texte.titre}</span>
        <span className="block text-xs text-gray-500">{texte.detail}</span>
      </span>
      <ArrowRight className="h-4 w-4 flex-shrink-0 text-[#e97e42] transition-transform group-hover:translate-x-1" />
    </Link>
  )
}
