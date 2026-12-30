import type { Metadata } from "next";
import { Poppins, Inter } from "next/font/google";
import { Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { getAppConfig } from "@/lib/config/app-config";
import "./globals.css";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // WHY: rend absolues les URL relatives des métadonnées (og:image, og:url) ; sans adresse
  // absolue, WhatsApp et les autres réseaux n'affichent pas l'image de l'aperçu.
  metadataBase: new URL(getAppConfig().brand.siteUrl),
  // WHY: « ./ » se résout sur le chemin de la page en cours : chaque page reçoit une adresse
  // canonique sur le domaine public, sans paramètres d'URL. Une page peut la remplacer.
  alternates: { canonical: './' },
  title: "Studia Academy — Centre d'Excellence | Libreville, Gabon",
  description:
    "Studia Academy, centre d'excellence basé à Libreville (Gabon). Formations en ligne et en salle, préparation aux concours, tests de compétences et diagnostic IA pour les entreprises pour l'Afrique Centrale.",
  keywords: [
    "formation",
    "emploi",
    "CV",
    "entretien",
    "compétences",
    "Gabon",
    "Libreville",
    "Afrique Centrale",
    "préparation concours",
    "Sowax Group",
    "Studia Lab",
    "audit IA",
    "digitalisation",
  ],
  authors: [{ name: "Studia Academy — Sowax Group" }],
  openGraph: {
    title: "Studia Academy — Centre d'Excellence | Libreville, Gabon",
    description:
      "Centre d'excellence basé à Libreville pour la formation, les tests de compétences et l'accompagnement pédagogique en Afrique Centrale.",
    type: "website",
    locale: "fr_GA",
    siteName: "Studia Academy",
    // WHY: sans image de partage, un lien vers le site arrive sans aperçu
    // visuel sur WhatsApp et Facebook (y compris depuis la messagerie).
    images: [{ url: "/hero-studia-poster.jpg", width: 1920, height: 824, alt: "Studia Academy" }],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/hero-studia-poster.jpg"],
  },
};

const GTM_ID = "GTM-T5WQL5DM";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <head>
        {/* Google Tag Manager : code d'installation fourni par Google. Une seule balise Google par
            page : les autres outils (Analytics, Ads) s'ajoutent dans Tag Manager, pas ici. */}
        <script async src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`} />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
          }}
        />
      </head>
      <body
        className={`${poppins.variable} ${inter.variable} ${geistMono.variable} antialiased`}
      >
        <AuthProvider>{children}</AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
