import { prixPrepa } from '@/lib/concours/calendrier'
import { LIBELLES_FORMULES } from '@/lib/concours/preparation'
import { categorieDe, inscriptionSeule, selectionParEntretien } from '@/lib/concours/regles'
import { formatNumber } from '@/lib/utils'

/** Prix de la préparation d’une fiche, ou de l’aide à l’inscription si elle est seule, le même sur la page Concours et sur l’accueil. */
export function PrixPrepa({ c, aujourdHui }: { c: Parameters<typeof prixPrepa>[0]; aujourdHui: string }) {
  const { prix, formule, aPartirDe } = prixPrepa(c, aujourdHui)
  if (prix === null) return <>Prépa : tarif sur WhatsApp</>
  const nom = inscriptionSeule(c)
    ? 'Aide à l’inscription'
    : selectionParEntretien(categorieDe(c.famille))
      ? 'Prépa entretien'
      : formule && !aPartirDe
        ? `Prépa ${LIBELLES_FORMULES[formule]}`
        : 'Prépa'
  return (
    <>
      {nom} {aPartirDe ? 'dès' : ':'} <span className="whitespace-nowrap">{formatNumber(prix)} FCFA</span>
    </>
  )
}
