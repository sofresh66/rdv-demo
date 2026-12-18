// Petites fonctions d'affichage et de vérification (prix, téléphone, durée).
import { parsePhoneNumberFromString } from "libphonenumber-js";

// 3800 -> "38 €"   |   3850 -> "38,50 €"
export function fmtPrice(cents: number): string {
  const euros = cents / 100;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(euros) ? 0 : 2,
  }).format(euros);
}

// 90 -> "1 h 30"   |   45 -> "45 min"
export function fmtDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

// Vérifie un numéro (français par défaut) et le met au format international.
// "06 39 98 12 34" -> "+33639981234". Renvoie null si le numéro est invalide.
export function normalizePhone(input: string): string | null {
  const phone = parsePhoneNumberFromString(input.trim(), "FR");
  if (!phone || !phone.isValid()) return null;
  return phone.number; // format international
}

// "+33639981234" -> "06 39 98 12 34"
export function fmtPhone(e164: string): string {
  const phone = parsePhoneNumberFromString(e164);
  return phone ? phone.formatNational() : e164;
}
