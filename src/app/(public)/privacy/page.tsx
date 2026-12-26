import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage, type LegalSection } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
  title: 'Politique de confidentialité | Studia Academy',
  description:
    'Quelles données Studia Academy collecte, pourquoi, avec qui elles sont partagées, combien de temps elles sont gardées et comment exercer vos droits.',
}

const CONTACT_EMAIL = 'contact@studia.academy'
const CONTACT_WHATSAPP = '+241 077 67 01 58'

const sections: LegalSection[] = [
  {
    id: 'responsable',
    titre: 'Qui est responsable de vos données',
    contenu: (
      <>
        <p>
          Le site <strong>www.studia.academy</strong> et ses services (formations en ligne, événements en présentiel,
          Studia Live, outils IA, diagnostic pour les entreprises, messagerie WhatsApp) sont édités par{' '}
          <strong>Studia Academy</strong>, membre de Sowax Group, à Libreville (Gabon).
        </p>
        <p>
          Pour toute question sur vos données : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> ou WhatsApp{' '}
          {CONTACT_WHATSAPP}.
        </p>
      </>
    ),
  },
  {
    id: 'donnees',
    titre: 'Les données que nous collectons',
    contenu: (
      <>
        <p>Nous ne collectons que ce dont nos services ont besoin :</p>
        <ul>
          <li>
            <strong>Votre compte</strong> : nom, adresse e-mail, type de compte (élève ou professionnel), mot de passe
            (stocké chiffré, nous ne pouvons pas le lire). Si vous vous connectez avec Google : nom, adresse e-mail et
            photo de profil transmis par Google.
          </li>
          <li>
            <strong>Votre apprentissage</strong> : formations suivies, progression, réponses aux exercices et aux quiz,
            points, séries, certificats obtenus, participations aux sessions Studia Live.
          </li>
          <li>
            <strong>Vos paiements</strong> : montant, référence, formation concernée, numéro de téléphone Mobile Money
            et statut du paiement. Nous ne recevons jamais votre code secret Mobile Money.
          </li>
          <li>
            <strong>Vos échanges avec nous</strong> : messages WhatsApp envoyés au numéro de Studia Academy (texte,
            photos, documents), demandes de contact, de devis ou d&apos;information.
          </li>
          <li>
            <strong>Ce que vous confiez aux outils IA</strong> : textes, CV, cours ou documents que vous envoyez pour
            obtenir une correction, une fiche, une lettre ou un autre résultat, et le résultat produit.
          </li>
          <li>
            <strong>Le diagnostic entreprise</strong> : informations sur l&apos;entreprise et réponses des salariés au
            questionnaire, utilisées pour la synthèse remise à l&apos;entreprise.
          </li>
          <li>
            <strong>Les données techniques</strong> nécessaires au fonctionnement et à la sécurité du site : adresse
            IP, type de navigateur, journaux d&apos;erreurs.
          </li>
          <li>
            <strong>Les données de navigation</strong>, lorsque les outils de mesure de Google sont activés : pages
            consultées, provenance de la visite, type d&apos;appareil, actions sur le site.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'finalites',
    titre: 'Pourquoi nous les utilisons',
    contenu: (
      <ul>
        <li>créer et sécuriser votre compte, vous connecter ;</li>
        <li>vous donner accès aux formations, suivre votre progression et délivrer vos certificats ;</li>
        <li>enregistrer vos inscriptions et vos paiements, et ouvrir l&apos;accès une fois le paiement confirmé ;</li>
        <li>répondre à vos messages et vous informer de vos inscriptions (e-mail, WhatsApp) ;</li>
        <li>produire les résultats demandés aux outils IA et au diagnostic entreprise ;</li>
        <li>améliorer nos formations à partir de statistiques d&apos;usage globales ;</li>
        <li>mesurer la fréquentation du site et l&apos;efficacité de nos publicités, lorsque ces outils sont activés ;</li>
        <li>respecter nos obligations légales et comptables, et prévenir les fraudes.</li>
      </ul>
    ),
  },
  {
    id: 'partage',
    titre: 'Avec qui elles sont partagées',
    contenu: (
      <>
        <p>
          <strong>Nous ne vendons pas vos données.</strong> Elles ne sont transmises qu&apos;aux prestataires
          techniques qui nous permettent de fonctionner, et seulement pour ce service :
        </p>
        <ul>
          <li>
            <strong>Supabase</strong> : base de données, comptes et stockage des fichiers ;
          </li>
          <li>
            <strong>Railway</strong> : hébergement du site ;
          </li>
          <li>
            <strong>Resend</strong> : envoi des e-mails (confirmation de compte, inscriptions) ;
          </li>
          <li>
            <strong>Mistral AI et OpenRouter</strong> : traitement des textes et documents que vous confiez aux outils
            IA ;
          </li>
          <li>
            <strong>Notre prestataire de paiement Mobile Money</strong> et les opérateurs (Airtel Money, Moov Money)
            : traitement des paiements ;
          </li>
          <li>
            <strong>WhatsApp (Meta)</strong> : acheminement des messages que nous échangeons avec vous ;
          </li>
          <li>
            <strong>Google</strong> : connexion à votre compte, si vous choisissez de vous connecter avec Google ;
            chargement de Google Tag Manager sur toutes les pages et, lorsqu&apos;ils sont activés, mesure
            d&apos;audience (Google Analytics) et suivi de nos publicités (Google Ads). Voir{' '}
            <a href="#cookies">Cookies et stockage dans le navigateur</a>.
          </li>
        </ul>
        <p>
          Dans le cadre du diagnostic entreprise, l&apos;entreprise reçoit une synthèse ; nous ne lui transmettons pas
          les réponses individuelles nominatives. Nous pouvons enfin communiquer des données aux autorités lorsque la
          loi nous y oblige.
        </p>
      </>
    ),
  },
  {
    id: 'transferts',
    titre: 'Où sont stockées vos données',
    contenu: (
      <p>
        Nos prestataires hébergent les données sur des serveurs qui peuvent se trouver hors du Gabon, notamment en
        Europe et aux États-Unis. Nous choisissons des prestataires qui protègent les données (connexions chiffrées,
        accès restreint) et nous limitons ce qui leur est transmis à ce qui est nécessaire au service.
      </p>
    ),
  },
  {
    id: 'conservation',
    titre: 'Combien de temps nous les gardons',
    contenu: (
      <ul>
        <li>les données de votre compte et de votre apprentissage : tant que votre compte existe ;</li>
        <li>vos certificats : tant que votre compte existe, pour que vous puissiez les présenter ;</li>
        <li>les pièces de paiement : pendant la durée imposée par les obligations comptables ;</li>
        <li>les messages WhatsApp et les demandes : le temps nécessaire au suivi de votre demande ;</li>
        <li>les journaux techniques : quelques semaines.</li>
      </ul>
    ),
  },
  {
    id: 'cookies',
    titre: 'Cookies et stockage dans le navigateur',
    contenu: (
      <>
        <p>Le site utilise des cookies nécessaires à son fonctionnement :</p>
        <ul>
          <li>les cookies de session, qui vous gardent connecté à votre compte ;</li>
          <li>
            un cookie temporaire qui vous ramène sur la page d&apos;où vous veniez après la connexion ou
            l&apos;inscription.
          </li>
        </ul>
        <p>
          Le site charge aussi <strong>Google Tag Manager</strong>, un outil de Google qui sert à activer d&apos;autres
          outils. Pour le charger, votre navigateur se connecte aux serveurs de Google, qui reçoivent alors votre
          adresse IP et le type de votre navigateur. Il peut activer :
        </p>
        <ul>
          <li>
            <strong>Google Analytics</strong>, qui dépose des cookies pour mesurer la fréquentation du site (pages
            consultées, durée et provenance des visites) ;
          </li>
          <li>
            <strong>Google Ads</strong>, qui peut déposer des cookies publicitaires pour mesurer les résultats de nos
            annonces et vous en proposer d&apos;autres.
          </li>
        </ul>
        <p>
          Vous pouvez bloquer ou supprimer ces cookies dans les réglages de votre navigateur ; le site continue de
          fonctionner sans eux. Pour en savoir plus :{' '}
          <a href="https://policies.google.com/privacy?hl=fr" target="_blank" rel="noopener noreferrer">
            règles de confidentialité de Google
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'droits',
    titre: 'Vos droits',
    contenu: (
      <>
        <p>
          Conformément à la loi gabonaise relative à la protection des données à caractère personnel, vous pouvez à tout
          moment :
        </p>
        <ul>
          <li>accéder à vos données et en obtenir une copie ;</li>
          <li>les faire corriger si elles sont inexactes ;</li>
          <li>demander la suppression de votre compte et de vos données ;</li>
          <li>vous opposer à certains traitements, par exemple aux messages d&apos;information.</li>
        </ul>
        <p>
          Écrivez-nous à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> ou sur WhatsApp au {CONTACT_WHATSAPP}.
          Nous répondons dans un délai d&apos;un mois. Vous pouvez aussi saisir l&apos;Autorité pour la
          protection des données personnelles et de la vie privée (APDPVP).
        </p>
      </>
    ),
  },
  {
    id: 'securite',
    titre: 'Sécurité',
    contenu: (
      <p>
        Les échanges avec le site sont chiffrés (HTTPS), les mots de passe sont stockés chiffrés et l&apos;accès aux
        données est réservé aux membres de l&apos;équipe qui en ont besoin. Gardez votre mot de passe pour vous : nous
        ne vous le demanderons jamais, ni par e-mail, ni par WhatsApp.
      </p>
    ),
  },
  {
    id: 'mineurs',
    titre: 'Mineurs',
    contenu: (
      <p>
        Nos services s&apos;adressent aussi à des élèves. Un mineur doit utiliser le site avec l&apos;accord de ses
        parents ou de son représentant légal, qui peuvent exercer ses droits en nous écrivant.
      </p>
    ),
  },
  {
    id: 'modifications',
    titre: 'Modifications de cette politique',
    contenu: (
      <p>
        Nous pouvons mettre à jour cette politique. La date en haut de page indique la dernière version ; en cas de
        changement important, nous vous prévenons par e-mail ou sur le site. Voir aussi nos{' '}
        <Link href="/terms">conditions d&apos;utilisation</Link>.
      </p>
    ),
  },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      titre="Politique de confidentialité"
      miseAJour="26 décembre 2026"
      intro={
        <p>
          Cette page explique simplement quelles données Studia Academy collecte quand vous utilisez le site et nos
          services, pourquoi, avec qui elles sont partagées, combien de temps elles sont gardées et comment exercer vos
          droits.
        </p>
      }
      sections={sections}
    />
  )
}
