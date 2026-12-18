// Connexion à la base Supabase, utilisée UNIQUEMENT côté serveur.
// La clé secrète ne doit jamais arriver dans le navigateur : ce fichier
// n'est importé que par du code serveur (pages, "actions", lib/).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

// Codes d'erreur PostgreSQL utiles
export const PG_OVERLAP = "23P01"; // deux rendez-vous qui se chevauchent
export const PG_UNIQUE = "23505"; // doublon (ex. même rappel envoyé deux fois)

// Lance une erreur lisible si Supabase a répondu avec une erreur
export function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) {
    throw new Error(`Erreur base de données (${what}) : ${result.error.message}`);
  }
  return result.data;
}
