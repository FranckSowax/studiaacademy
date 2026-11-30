import { describe, expect, it } from 'vitest'
import { bilanAEnvoyer, contenuBilan, type LigneBilan } from './bilan-regles'

const J = (n: number) => new Date(Date.UTC(2026, 11, 1 + n, 8)).toISOString()
const ligne = (over: Partial<LigneBilan> = {}): LigneBilan => ({
  nom: 'Awa Ndong',
  type: 'formation',
  activeLe: J(0),
  leconsFaites: 3,
  leconsTotal: 10,
  leconsDepuis: 2,
  derniereActivite: J(5),
  dernierQuiz: null,
  termineLe: null,
  ...over,
})
const cadeau = { payeLe: J(0), dernierBilanLe: null as string | null, clos: false }

describe('faut-il envoyer un bilan ?', () => {
  it('pas avant sept jours après le paiement', () => {
    expect(bilanAEnvoyer(cadeau, [ligne()], J(6))).toBe('attendre')
    expect(bilanAEnvoyer(cadeau, [ligne()], J(7))).toBe('hebdomadaire')
  })
  it('sept jours après le dernier bilan, seulement s’il y a du nouveau', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(10) })], J(13))).toBe('attendre')
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(10) })], J(14))).toBe('hebdomadaire')
    expect(bilanAEnvoyer(c, [ligne({ derniereActivite: J(5), leconsDepuis: 0 })], J(14))).toBe('attendre')
  })
  it('une activation depuis le dernier bilan compte comme du nouveau', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    expect(bilanAEnvoyer(c, [ligne({ activeLe: J(9), derniereActivite: null, leconsDepuis: 0 })], J(14))).toBe('hebdomadaire')
  })
  it('bilan final quand tous les bénéficiaires ont activé et terminé, sans attendre la semaine', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    const lignes = [ligne({ termineLe: J(9), leconsFaites: 10 }), ligne({ nom: 'Paul', termineLe: J(9), leconsFaites: 10 })]
    expect(bilanAEnvoyer(c, lignes, J(10))).toBe('final')
  })
  it('un bénéficiaire n’a pas activé : pas de bilan final, bilan hebdomadaire normal', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    const lignes = [ligne({ termineLe: J(9), leconsFaites: 10 }), ligne({ nom: 'Paul', activeLe: null, leconsFaites: 0, derniereActivite: null, leconsDepuis: 0 })]
    // Moins de sept jours depuis le dernier bilan : on attend, on ne clôt pas.
    expect(bilanAEnvoyer(c, lignes, J(10))).toBe('attendre')
    expect(bilanAEnvoyer(c, lignes, J(14))).toBe('hebdomadaire')
  })
  it('un bénéficiaire a activé sans terminer : pas de bilan final', () => {
    const c = { ...cadeau, dernierBilanLe: J(7) }
    const lignes = [ligne({ termineLe: J(9), leconsFaites: 10 }), ligne({ nom: 'Paul', termineLe: null })]
    expect(bilanAEnvoyer(c, lignes, J(10))).toBe('attendre')
  })
  it('personne n’a activé : pas de bilan final', () => {
    expect(bilanAEnvoyer(cadeau, [ligne({ activeLe: null, derniereActivite: null, leconsDepuis: 0 })], J(30))).toBe('attendre')
  })
  it('clos, ou plus de six mois après le paiement : plus rien', () => {
    expect(bilanAEnvoyer({ ...cadeau, clos: true }, [ligne()], J(14))).toBe('clore')
    expect(bilanAEnvoyer(cadeau, [ligne()], J(190))).toBe('clore')
  })
  it('événement : la confirmation de la place est un fait nouveau, puis bilan final', () => {
    const place = ligne({ type: 'evenement', leconsFaites: 0, leconsTotal: 0, leconsDepuis: 0, derniereActivite: null, termineLe: J(3) })
    expect(bilanAEnvoyer(cadeau, [place], J(4))).toBe('final')
  })
})

describe('contenu du bilan', () => {
  it('récapitule chaque bénéficiaire', () => {
    const b = contenuBilan({
      acheteur: 'Jean Client',
      titre: 'Excel pour les pros',
      final: false,
      lignes: [ligne(), ligne({ nom: 'Paul Obiang', activeLe: null, leconsFaites: 0, leconsDepuis: 0, derniereActivite: null })],
    })
    expect(b.sujet).toBe('Bilan de la semaine — Excel pour les pros')
    expect(b.texte).toContain('Awa Ndong')
    expect(b.texte).toContain('3 leçons sur 10 (30 %)')
    expect(b.texte).toContain('2 leçons terminées cette semaine')
    expect(b.texte).toContain('Paul Obiang : cadeau pas encore activé')
  })
  it('bilan final et valeurs saisies échappées dans le HTML', () => {
    const b = contenuBilan({
      acheteur: 'Jean',
      titre: 'Excel <pro>',
      final: true,
      lignes: [ligne({ nom: 'Awa <b>', termineLe: J(9), leconsFaites: 10, dernierQuiz: 80 })],
    })
    expect(b.sujet).toBe('Bilan final — Excel <pro>')
    expect(b.texte).toContain('Formation terminée')
    expect(b.texte).toContain('dernier quiz : 80 %')
    expect(b.html).toContain('Awa &lt;b&gt;')
    expect(b.html).not.toContain('<b>')
  })
})
