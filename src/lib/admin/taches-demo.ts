import { fenetre, type Fenetre } from './taches'

/** Tâches fictives du mode aperçu : les liens ouvrent la liste concernée, jamais une vraie fiche. */
export function fenetresExemple(): Fenetre[] {
  const prospection = '/admin/entreprise/prospection'
  return [
    fenetre('messages', [
      { id: 'm1', titre: 'Exemple Transport', etiquette: 'Email', detail: 'A. Exemple · Envoi refusé par le fournisseur.', href: prospection, urgent: true },
      { id: 'm2', titre: 'Exemple Banque', etiquette: 'LinkedIn', detail: 'B. Exemple · à envoyer à la main', href: prospection, externe: { href: 'https://www.linkedin.com/', label: 'Ouvrir LinkedIn' } },
      { id: 'm3', titre: 'Exemple Clinique', etiquette: 'LinkedIn', detail: 'C. Exemple · à envoyer à la main', href: prospection, externe: { href: 'https://www.linkedin.com/', label: 'Ouvrir LinkedIn' } },
      { id: 'm4', titre: 'Exemple Assurances', etiquette: 'Email', detail: 'D. Exemple · partira automatiquement', href: prospection },
      { id: 'm5', titre: 'Exemple Énergie', etiquette: 'Email', detail: 'E. Exemple · partira automatiquement', href: prospection },
      { id: 'm6', titre: 'Exemple Télécom', etiquette: 'Email', detail: 'F. Exemple · partira automatiquement', href: prospection },
    ]),
    fenetre('courriers', [
      { id: 'c1', titre: 'Exemple Clinique', detail: 'Libreville · lettre du jour', href: prospection },
      { id: 'c2', titre: 'Exemple Port', detail: 'Owendo · lettre du jour', href: prospection },
      { id: 'c3', titre: 'Exemple Banque', detail: 'Libreville · lettre d’hier', href: prospection },
    ]),
    fenetre('suites', [
      { id: 's1', titre: 'Exemple Hôtel', detail: 'A répondu : proposer un rendez-vous', href: prospection, urgent: true },
      { id: 's2', titre: 'Exemple Mines', etiquette: 'Diagnostic', detail: '12 réponses reçues : voir la synthèse', href: '/admin/entreprise/diagnostics' },
    ]),
    fenetre('publications', [
      { id: 'p1', titre: '3 usages de l’IA pour gagner une heure par jour', etiquette: 'À valider', detail: 'linkedin, facebook · demain, 09:15', href: '/admin' },
      { id: 'p2', titre: 'Excel : la formule que tout le monde oublie', etiquette: 'À valider', detail: 'instagram · demain, 17:15', href: '/admin' },
    ]),
    fenetre('concours', [
      { id: 'd1', titre: 'Candidat exemple', etiquette: 'Demande', detail: 'À contacter · Concours d’exemple', href: '/admin/concours', urgent: true },
      { id: 'd2', titre: 'Certification d’exemple', etiquette: 'J-6', detail: 'Date limite proche : relancer les candidats', href: '/admin/concours' },
    ]),
    fenetre('whatsapp', []),
  ]
}
