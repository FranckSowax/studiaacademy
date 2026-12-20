import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage, type LegalSection } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
  title: "Conditions d'utilisation | Studia Academy",
  description:
    "Les règles d'utilisation du site Studia Academy : compte, formations, paiements, certificats, outils IA, contenus et responsabilités.",
}

const CONTACT_EMAIL = 'contact@studia.academy'
const CONTACT_WHATSAPP = '+241 077 67 01 58'

const sections: LegalSection[] = [
  {
    id: 'objet',
    titre: 'Objet',
    contenu: (
      <>
        <p>
          Ces conditions encadrent l&apos;utilisation du site <strong>www.studia.academy</strong> et des services de{' '}
          <strong>Studia Academy</strong> (Sowax Group, Libreville, Gabon) : formations en ligne, événements et
          formations en présentiel, Studia Live, outils IA, diagnostic pour les entreprises et échanges par WhatsApp.
        </p>
        <p>
          En créant un compte ou en utilisant le site, vous acceptez ces conditions et notre{' '}
          <Link href="/privacy">politique de confidentialité</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'compte',
    titre: 'Votre compte',
    contenu: (
      <ul>
        <li>Les informations que vous donnez à l&apos;inscription doivent être exactes.</li>
        <li>
          Votre compte est personnel : ne partagez pas vos identifiants. Vous êtes responsable de ce qui est fait avec
          votre compte.
        </li>
        <li>Prévenez-nous sans attendre si vous pensez que quelqu&apos;un d&apos;autre l&apos;utilise.</li>
        <li>Un mineur doit utiliser le site avec l&apos;accord de ses parents ou de son représentant légal.</li>
      </ul>
    ),
  },
  {
    id: 'formations',
    titre: 'Formations et événements',
    contenu: (
      <>
        <p>
          Chaque formation précise sur sa page son contenu, sa durée, son format (en ligne ou en salle) et son prix.
          Les formations gratuites sont accessibles après la création d&apos;un compte.
        </p>
        <p>
          Les formations en ligne restent accessibles depuis votre compte tant que celui-ci existe, sauf mention
          contraire sur la page de la formation. Les événements en présentiel ont lieu aux dates et lieux annoncés,
          dans la limite des places disponibles ; si nous devons déplacer ou annuler une session, nous vous prévenons
          et vous proposons une autre date ou le remboursement de votre inscription.
        </p>
      </>
    ),
  },
  {
    id: 'paiements',
    titre: 'Prix et paiements',
    contenu: (
      <>
        <p>
          Les prix sont indiqués en francs CFA (FCFA). Le paiement se fait par Mobile Money (Airtel Money, Moov
          Money), ou en espèces à Studia Academy à Libreville quand cette option est proposée. L&apos;accès à une
          formation payante est ouvert une fois le paiement confirmé.
        </p>
        <p>
          Les conditions de remboursement sont précisées sur la page de l&apos;offre. Pour toute difficulté de
          paiement ou demande de remboursement, contactez-nous avec la référence de votre paiement.
        </p>
      </>
    ),
  },
  {
    id: 'certificats',
    titre: 'Certificats et attestations',
    contenu: (
      <p>
        Une formation réussie (quiz final validé) donne droit à un certificat ou une attestation Studia Academy. Il
        atteste du suivi de la formation et des acquis vérifiés par le quiz ; ce n&apos;est pas un diplôme
        d&apos;État. Toute falsification entraîne l&apos;annulation du certificat et la fermeture du compte.
      </p>
    ),
  },
  {
    id: 'outils-ia',
    titre: 'Outils IA',
    contenu: (
      <ul>
        <li>
          Les outils IA produisent des propositions (textes, corrections, fiches, CV, courriers). Ils peuvent se
          tromper : relisez et vérifiez chaque résultat avant de l&apos;utiliser.
        </li>
        <li>
          Vous restez responsable de l&apos;usage que vous faites des résultats, notamment dans un cadre scolaire ou
          professionnel.
        </li>
        <li>N&apos;envoyez pas aux outils de données sensibles sur d&apos;autres personnes sans leur accord.</li>
        <li>Certains outils utilisent des crédits ; leur nombre est indiqué avant chaque utilisation.</li>
      </ul>
    ),
  },
  {
    id: 'usage',
    titre: 'Règles d’usage',
    contenu: (
      <>
        <p>Il est interdit :</p>
        <ul>
          <li>de copier, revendre ou diffuser les contenus des formations sans notre accord écrit ;</li>
          <li>de partager un accès payant avec d&apos;autres personnes ;</li>
          <li>de publier ou d&apos;envoyer des contenus illégaux, injurieux ou portant atteinte aux droits d&apos;autrui ;</li>
          <li>de tenter d&apos;accéder sans autorisation aux comptes, aux données ou aux systèmes du site.</li>
        </ul>
        <p>
          En cas de manquement, nous pouvons suspendre ou fermer le compte concerné, après vous avoir prévenu sauf
          urgence.
        </p>
      </>
    ),
  },
  {
    id: 'propriete',
    titre: 'Propriété intellectuelle',
    contenu: (
      <p>
        Les formations, vidéos, textes, exercices, visuels et la marque Studia Academy appartiennent à Studia Academy
        ou à ses partenaires. Votre accès vous donne un droit d&apos;usage personnel, non transférable. Vous gardez les
        droits sur les documents que vous nous envoyez ; vous nous autorisez seulement à les traiter pour vous rendre
        le service demandé.
      </p>
    ),
  },
  {
    id: 'responsabilite',
    titre: 'Disponibilité et responsabilité',
    contenu: (
      <p>
        Nous faisons notre possible pour que le site fonctionne en continu, mais des interruptions peuvent survenir
        (maintenance, panne d&apos;un prestataire, réseau). Les formations transmettent des méthodes et des
        connaissances : nous ne garantissons pas un résultat précis, comme une embauche, une promotion ou la réussite
        d&apos;un concours.
      </p>
    ),
  },
  {
    id: 'modifications',
    titre: 'Modifications',
    contenu: (
      <p>
        Nous pouvons faire évoluer ces conditions. La date en haut de page indique la version en vigueur ; en cas de
        changement important, nous vous prévenons par e-mail ou sur le site.
      </p>
    ),
  },
  {
    id: 'droit',
    titre: 'Droit applicable et contact',
    contenu: (
      <>
        <p>
          Ces conditions sont soumises au droit gabonais. En cas de désaccord, nous cherchons d&apos;abord une solution
          amiable ; à défaut, les tribunaux de Libreville sont compétents.
        </p>
        <p>
          Contact : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> ou WhatsApp {CONTACT_WHATSAPP}.
        </p>
      </>
    ),
  },
]

export default function TermsPage() {
  return (
    <LegalPage
      titre="Conditions d'utilisation"
      miseAJour="12 décembre 2026"
      intro={
        <p>
          Ces conditions expliquent les règles d&apos;utilisation de Studia Academy : ce que nous vous apportons, ce
          que nous attendons de vous, et comment se passent les inscriptions et les paiements.
        </p>
      }
      sections={sections}
    />
  )
}
