// Connexion à l'espace pro.
// Choix simple pour une démo : un seul mot de passe (PRO_PASSWORD dans
// .env.local). Une fois connecté, le navigateur garde un "cookie" signé
// pendant 7 jours. Changer le mot de passe déconnecte tout le monde.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";

const COOKIE = "rdv_pro_session";

function expectedToken(): string {
  return createHmac("sha256", env.sessionSecret).update(`pro:${env.proPassword}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function isPro(): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  return !!value && safeEqual(value, expectedToken());
}

// À appeler en haut de chaque page et action réservée au pro
export async function requirePro(): Promise<void> {
  if (!(await isPro())) redirect("/connexion");
}

export async function logIn(password: string): Promise<boolean> {
  if (!safeEqual(password, env.proPassword)) return false;
  (await cookies()).set(COOKIE, expectedToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return true;
}

export async function logOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
