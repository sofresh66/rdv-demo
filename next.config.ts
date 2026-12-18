import type { NextConfig } from "next";

// Choix : on désactive le "cache avancé" de Next.js (cacheComponents).
// Toutes les pages sont recalculées à chaque visite : un agenda doit
// toujours afficher des données fraîches, et c'est plus simple à comprendre.
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
