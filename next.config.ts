import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Le middleware (src/middleware.ts) voit passer /api/admin/... : au-delà de cette taille,
    // Next tronque le corps de la requête (10 Mo par défaut). 12 Mo laissent passer un fichier
    // de 10 Mo et son enveloppe multipart (envoi des ressources de formation, un fichier par requête).
    proxyClientMaxBodySize: "12mb",
  },
  async redirects() {
    return [
      // Programme retiré du site (30/12/2026) : les anciens liens et Google mènent aux formations.
      { source: "/modules/universites-chinoises", destination: "/formations", permanent: true },
      // Le catalogue est affiché sur /formations même (30/12/2026). Les fiches /formations/en-ligne/<slug> ne bougent pas.
      { source: "/formations/en-ligne", destination: "/formations", permanent: true },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
      },
      {
        // Supabase Storage (covers, logos formations & solutions)
        protocol: "https",
        hostname: "*.supabase.co",
      },
    ],
  },
};

export default nextConfig;
