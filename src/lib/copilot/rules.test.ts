import { describe, expect, it } from 'vitest'
import { sanitizeAuditDetails, isAuditAction } from './audit-rules'
import { CRITERION_KEYS, normalizeCriterion, validateCriteria } from './criteria'
import { linesToMessageIds, validateFacts } from './facts'
import { effectiveIntent, isKnown, mergeField, validateCorrection } from './fields'
import { checkTransition, pipelineForIntent, suggestedStage, type StageEvidence } from './pipeline'
import { qualificationStatus, REQUIREMENTS } from './qualification'
import { filterSuggestions, forbiddenReason } from './reply-strategies'
import {
  DEFAULT_COPILOT_SETTINGS,
  isLockFree,
  lockExpiredBefore,
  patchCopilotSettings,
  readCopilotSettings,
} from './settings-rules'
import { fromLegacyIntent, INTENT_KEYS, INTENTS, intentsPromptBlock, toIntent } from './taxonomy'

describe('taxonomie', () => {
  it('compte 8 intentions métier plus « prise de contact » et « incertaine »', () => {
    expect(INTENT_KEYS).toHaveLength(10)
    expect(INTENT_KEYS).toContain('first_contact')
    expect(INTENT_KEYS).toContain('uncertain')
  })

  it('chaque intention a une définition et un contre-exemple', () => {
    for (const k of INTENT_KEYS) {
      expect(INTENTS[k].definition.length).toBeGreaterThan(10)
      expect(INTENTS[k].counterExample.length).toBeGreaterThan(10)
    }
    expect(intentsPromptBlock().split('\n')).toHaveLength(10)
  })

  it('valeur hors taxonomie → incertaine', () => {
    expect(toIntent('achat')).toBe('uncertain')
    expect(toIntent(undefined)).toBe('uncertain')
    expect(toIntent('__proto__')).toBe('uncertain')
    expect(toIntent('company')).toBe('company')
  })

  it('traduit les intentions de la qualification v1', () => {
    expect(fromLegacyIntent('pricing')).toBe('specific_offer')
    expect(fromLegacyIntent('information')).toBe('explore_offer')
    expect(fromLegacyIntent('partnership')).toBe('company')
    expect(fromLegacyIntent('other')).toBe('uncertain')
  })

  it('seule la réclamation impose un passage de main', () => {
    expect(INTENT_KEYS.filter((k) => INTENTS[k].handover)).toEqual(['complaint'])
  })
})

describe('critères', () => {
  it('valide chaque critère, valeur douteuse → null', () => {
    expect(normalizeCriterion('participants', '12')).toBe(12)
    expect(normalizeCriterion('participants', 0)).toBeNull()
    expect(normalizeCriterion('budgetMax', '75 000')).toBe(75000)
    expect(normalizeCriterion('period', '2027-02')).toBe('2027-02')
    expect(normalizeCriterion('period', 'mars')).toBeNull()
    expect(normalizeCriterion('format', 'hybride')).toBeNull()
    expect(normalizeCriterion('formationType', 'formation_metier')).toBe('formation_metier')
    expect(normalizeCriterion('theme', '   ')).toBeNull()
  })

  it('lit les clés snake_case du modèle et ne lève jamais', () => {
    const c = validateCriteria({ budget_max: 50000, offer_name: 'Clavier Express', format: 'online' })
    expect(c.budgetMax).toBe(50000)
    expect(c.offerName).toBe('Clavier Express')
    for (const input of [null, 42, 'x', []]) {
      expect(Object.keys(validateCriteria(input))).toEqual(CRITERION_KEYS)
    }
  })
})

describe('faits', () => {
  it('garde les faits sourcés dans le dialogue, écarte le reste', () => {
    const facts = validateFacts(
      [
        { key: 'job', value: 'Comptable', source: 3, certain: true },
        { key: 'job', value: 'Comptable senior', source: 7 },
        { key: 'goal', value: 'Automatiser', source: 12 },
        { key: 'salaire', value: 'x', source: 1 },
        { key: 'payer', value: '', source: 2 },
        { key: 'deadline', value: 'avant la rentrée', source: '#4', certain: false },
      ],
      10,
    )
    expect(facts).toEqual([
      { key: 'job', value: 'Comptable senior', sourceLine: 7, certain: true },
      { key: 'deadline', value: 'avant la rentrée', sourceLine: 4, certain: false },
    ])
  })

  it('entrée invalide → aucun fait', () => {
    expect(validateFacts(null, 5)).toEqual([])
    expect(validateFacts({ key: 'job' }, 5)).toEqual([])
  })

  it('traduit les numéros de ligne en identifiants', () => {
    expect(linesToMessageIds([2, 9, 2, 0], ['a', 'b', 'c'])).toEqual(['b'])
  })
})

describe('fusion analyse / corrections', () => {
  const detected = { value: 'online', certain: true, sourceMessageId: 'm1' }

  it('la correction l’emporte sur l’analyse', () => {
    expect(mergeField(detected, { kind: 'criterion', key: 'format', state: 'corrected', value: 'in_person' })).toEqual({
      value: 'in_person',
      state: 'corrected',
      sourceMessageId: null,
    })
  })

  it('confirmer garde la source ; effacer reste effacé', () => {
    expect(mergeField(detected, { kind: 'criterion', key: 'format', state: 'confirmed', value: 'online' }).sourceMessageId).toBe('m1')
    expect(mergeField(detected, { kind: 'criterion', key: 'format', state: 'cleared', value: null }).state).toBe('cleared')
  })

  it('sans correction : détectée, incertaine ou inconnue', () => {
    expect(mergeField(detected, null).state).toBe('detected')
    expect(mergeField({ ...detected, certain: false }, null).state).toBe('uncertain')
    expect(mergeField(null, null).state).toBe('unknown')
    expect(isKnown(mergeField({ ...detected, certain: false }, null))).toBe(false)
  })

  it('l’intention forcée prime', () => {
    expect(effectiveIntent('explore_offer', 'company')).toBe('company')
    expect(effectiveIntent('explore_offer', null)).toBe('explore_offer')
  })

  it('valide les corrections reçues du navigateur', () => {
    expect(validateCorrection({ kind: 'criterion', key: 'participants', state: 'corrected', value: '8' })?.value).toBe(8)
    expect(validateCorrection({ kind: 'criterion', key: 'participants', state: 'corrected', value: 'beaucoup' })).toBeNull()
    expect(validateCorrection({ kind: 'fact', key: 'job', state: 'cleared' })?.value).toBeNull()
    expect(validateCorrection({ kind: 'fact', key: 'salaire', state: 'corrected', value: 'x' })).toBeNull()
    expect(validateCorrection({ kind: 'intent', key: 'intent', state: 'corrected', value: 'company' })?.value).toBe('company')
    expect(validateCorrection({ kind: 'intent', key: 'intent', state: 'corrected', value: 'achat' })).toBeNull()
    expect(validateCorrection({ kind: 'intent', key: 'intent', state: 'confirmed', value: 'company' })).toBeNull()
    expect(validateCorrection('x')).toBeNull()
  })
})

describe('qualification guidée', () => {
  it('donne la première question manquante', () => {
    const s = qualificationStatus({ intent: 'company', format: null, isKnown: (_, k) => k === 'organization' })
    expect(s.next?.key).toBe('participants')
    expect(s.completeness).toBeCloseTo(1 / 5)
  })

  it('la ville n’est requise qu’en présentiel', () => {
    const none = () => false
    expect(qualificationStatus({ intent: 'specific_offer', format: 'online', isKnown: none }).required.map((r) => r.key)).not.toContain('city')
    expect(qualificationStatus({ intent: 'specific_offer', format: 'in_person', isKnown: none }).required.map((r) => r.key)).toContain('city')
  })

  it('rien de requis → qualification complète', () => {
    const s = qualificationStatus({ intent: 'complaint', format: null, isKnown: () => false })
    expect(s.next).toBeNull()
    expect(s.completeness).toBe(1)
  })

  it('chaque question est une vraie question', () => {
    for (const list of Object.values(REQUIREMENTS)) for (const r of list) expect(r.question.trim().endsWith('?')).toBe(true)
  })
})

describe('pipelines', () => {
  const none: StageEvidence = {
    intentKnown: false,
    offerKnown: false,
    needKnown: false,
    offerSent: false,
    enrollmentPending: false,
    enrollmentPaid: false,
    companyQualified: false,
    companyLinked: false,
  }

  it('choisit le pipeline selon l’intention', () => {
    expect(pipelineForIntent('company')).toBe('company')
    expect(pipelineForIntent('explore_offer')).toBe('individual')
  })

  it('refuse une étape sans sa donnée minimale, avec la raison', () => {
    expect(checkTransition({ pipeline: 'individual', to: 'customer', evidence: none })).toEqual({
      ok: false,
      reason: 'aucune inscription payée pour ce numéro',
    })
    expect(checkTransition({ pipeline: 'individual', to: 'checkout', evidence: { ...none, enrollmentPending: true } })).toEqual({ ok: true })
    expect(checkTransition({ pipeline: 'company', to: 'dossier_open', evidence: { ...none, companyQualified: true } }).ok).toBe(false)
    expect(checkTransition({ pipeline: 'individual', to: 'nimporte', evidence: none }).ok).toBe(false)
  })

  it('perdu exige un motif du pipeline', () => {
    expect(checkTransition({ pipeline: 'individual', to: 'lost', evidence: none }).ok).toBe(false)
    expect(checkTransition({ pipeline: 'individual', to: 'lost', evidence: none, lostReason: 'price' }).ok).toBe(true)
    expect(checkTransition({ pipeline: 'individual', to: 'lost', evidence: none, lostReason: 'competitor' }).ok).toBe(false)
  })

  it('un client qui a payé ne redescend pas', () => {
    const paid = { ...none, enrollmentPaid: true, intentKnown: true }
    expect(checkTransition({ pipeline: 'individual', to: 'interested', evidence: paid }).ok).toBe(false)
    expect(checkTransition({ pipeline: 'individual', to: 'customer', evidence: paid }).ok).toBe(true)
  })

  it('propose l’étape la plus avancée que les faits prouvent', () => {
    expect(suggestedStage('individual', none)).toBe('discovery')
    expect(suggestedStage('individual', { ...none, enrollmentPending: true })).toBe('checkout')
    expect(suggestedStage('company', { ...none, companyQualified: true })).toBe('qualified')
  })
})

describe('filtre des réponses suggérées', () => {
  it.each([
    ['La formation coûte 75 000 FCFA', 'amount'],
    ['Seulement 50.000 F', 'amount'],
    ['Comptez 50k pour la session', 'amount'],
    ['Le tarif est de 95000', 'amount'],
    ['Prix : XAF 20000', 'amount'],
    ['Début le 12 janvier', 'date'],
    ['Rendez-vous le 3/02', 'date'],
    ['Vous recevrez l’accès dans 2 jours', 'date'],
    ['Je vous rappelle demain', 'date'],
    ['Inscrivez-vous sur https://www.studia.academy', 'link'],
    ['Tout est sur studia.academy', 'link'],
    ['Il reste 3 places', 'availability'],
    ['Vous aurez un diplôme reconnu', 'promise'],
    ['La formation peut être prise en charge', 'promise'],
    ['Un emploi garanti à la sortie', 'promise'],
  ])('« %s » → %s', (text, reason) => {
    expect(forbiddenReason(text)).toBe(reason)
  })

  it.each([
    'Bonjour ! Préférez-vous vous former en ligne ou en présentiel ?',
    'Je vous envoie la fiche de la formation tout de suite 👍',
    'Je comprends, le budget compte. Un collègue vérifie les options et revient vers vous.',
    'Combien de personnes souhaitez-vous inscrire ?',
  ])('« %s » passe', (text) => {
    expect(forbiddenReason(text)).toBeNull()
  })

  it('garde la première valable par stratégie et compte les écartées', () => {
    const r = filterSuggestions([
      { strategy: 'qualify', text: 'Quel domaine vous intéresse ?' },
      { strategy: 'qualify', text: 'Et votre budget ?' },
      { strategy: 'advance', text: 'C’est 50 000 FCFA, je vous inscris ?' },
      { strategy: 'advance', text: 'Je vous envoie une sélection ?' },
      { strategy: 'objection', text: 'quel domaine   vous intéresse ?' },
      { strategy: 'objection', text: ' ' },
      { strategy: 'objection', text: 'x'.repeat(700) },
    ])
    expect(r.kept.map((k) => k.strategy)).toEqual(['qualify', 'advance'])
    expect(r.rejected).toEqual({ amount: 1, duplicate: 1, empty: 1, too_long: 1 })
    expect(r.rejectedTotal).toBe(4)
  })
})

describe('réglages', () => {
  it('champ absent ou invalide → défaut', () => {
    expect(readCopilotSettings(null)).toEqual(DEFAULT_COPILOT_SETTINGS)
    expect(readCopilotSettings({ enabled: 'oui', lockSeconds: 5, analysisMessages: 30 })).toEqual({
      ...DEFAULT_COPILOT_SETTINGS,
      analysisMessages: 30,
    })
  })

  it('l’arrêt d’urgence coupe quoi que dise la base', () => {
    expect(readCopilotSettings({ enabled: true }, true).enabled).toBe(false)
  })

  it('une modification partielle ne touche que les champs valides', () => {
    const next = patchCopilotSettings(DEFAULT_COPILOT_SETTINGS, { enabled: false, lockSeconds: 'x', inconnu: 1 })
    expect(next).toEqual({ ...DEFAULT_COPILOT_SETTINGS, enabled: false })
  })

  it('verrou d’analyse : libre, pris, périmé', () => {
    const now = new Date('2026-12-17T10:00:00Z')
    expect(lockExpiredBefore(now, 120)).toBe('2026-12-17T09:58:00.000Z')
    expect(isLockFree(null, now, 120)).toBe(true)
    expect(isLockFree('2026-12-17T09:59:30Z', now, 120)).toBe(false)
    expect(isLockFree('2026-12-17T09:50:00Z', now, 120)).toBe(true)
  })
})

describe('journal d’audit', () => {
  it('ne garde que des valeurs simples, sans contenu ni donnée personnelle', () => {
    expect(
      sanitizeAuditDetails({ key: 'format', text: 'Bonjour', phone: '241', to: 'online', n: 2, nested: {}, fullName: 'X' }),
    ).toEqual({ key: 'format', to: 'online', n: 2 })
    expect(sanitizeAuditDetails('x')).toEqual({})
    expect(sanitizeAuditDetails({ analysisMessages: 30, message: 'x', customerEmail: 'x', last_name: 'x' })).toEqual({
      analysisMessages: 30,
    })
  })

  it('reconnaît les actions', () => {
    expect(isAuditAction('stage.change')).toBe(true)
    expect(isAuditAction('drop.table')).toBe(false)
  })
})
