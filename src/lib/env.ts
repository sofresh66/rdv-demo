// Lecture des variables d'environnement (fichier .env.local).
// Si une variable manque, on affiche un message clair au lieu d'une erreur obscure.

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `La variable d'environnement ${name} est manquante. ` +
        `Vérifiez votre fichier .env.local puis relancez "npm run dev".`,
    );
  }
  return value.trim();
}

export const env = {
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseSecretKey() {
    return required("SUPABASE_SECRET_KEY");
  },
  get businessSlug() {
    return required("BUSINESS_SLUG");
  },
  // Adresse du site, utilisée dans les liens des SMS.
  // Ordre : APP_URL si renseignée, sinon l'adresse fournie automatiquement
  // par Vercel une fois en ligne, sinon l'adresse locale.
  get appUrl() {
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return (
      process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")
    ).replace(/\/$/, "");
  },
  get proPassword() {
    return required("PRO_PASSWORD");
  },
  get sessionSecret() {
    const secret = required("SESSION_SECRET");
    if (secret.length < 32) {
      throw new Error("SESSION_SECRET doit contenir au moins 32 caractères.");
    }
    return secret;
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
  get smsMode() {
    return process.env.SMS_MODE || "simulation";
  },
};
