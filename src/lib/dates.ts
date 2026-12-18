// Tout ce qui touche aux dates et heures, dans le fuseau du commerce
// (Europe/Paris). La bibliothèque Luxon gère l'heure d'été / d'hiver.
import { DateTime } from "luxon";

export const LOCALE = "fr";

export function now(zone: string): DateTime {
  return DateTime.now().setZone(zone).setLocale(LOCALE);
}

export function todayISO(zone: string): string {
  return now(zone).toISODate()!;
}

// "2026-12-22" est-il une date valide ?
export function isDayISO(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    DateTime.fromISO(value).isValid
  );
}

// "14:30" est-il une heure valide ?
export function isTimeHHMM(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Début de journée locale
export function dayStart(dateISO: string, zone: string): DateTime {
  return DateTime.fromISO(dateISO, { zone }).setLocale(LOCALE).startOf("day");
}

// Date + heure locale -> instant précis
export function atLocalTime(dateISO: string, hhmm: string, zone: string): DateTime {
  return DateTime.fromISO(`${dateISO}T${hhmm.slice(0, 5)}`, { zone }).setLocale(LOCALE);
}

// Date-heure venant de la base (UTC) -> heure locale du commerce
export function toLocal(iso: string, zone: string): DateTime {
  return DateTime.fromISO(iso, { setZone: true }).setZone(zone).setLocale(LOCALE);
}

// Ajoute n jours à une date "AAAA-MM-JJ"
export function addDays(dateISO: string, n: number): string {
  return DateTime.fromISO(dateISO).plus({ days: n }).toISODate()!;
}

// Lundi de la semaine contenant cette date
export function weekStart(dateISO: string): string {
  return DateTime.fromISO(dateISO).startOf("week").toISODate()!;
}

// Bornes [début, fin[ en UTC d'une période de jours locaux (fin exclue)
export function rangeUtc(fromISO: string, toISOExclusive: string, zone: string) {
  return {
    start: dayStart(fromISO, zone).toUTC().toISO()!,
    end: dayStart(toISOExclusive, zone).toUTC().toISO()!,
  };
}

// ---------- Affichage en français ----------

// "14h30"
export function fmtTime(dt: DateTime): string {
  return dt.toFormat("H'h'mm");
}

// "mardi 22 décembre"
export function fmtDayLong(dt: DateTime): string {
  return dt.toFormat("cccc d LLLL");
}

// "mardi 22 décembre 2026"
export function fmtDayLongYear(dt: DateTime): string {
  return dt.toFormat("cccc d LLLL yyyy");
}

// "mar. 22/12"
export function fmtDayShort(dt: DateTime): string {
  return dt.toFormat("ccc dd/LL");
}

// Première lettre en majuscule
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Le rendez-vous (ou l'instant) donné a-t-il déjà commencé ?
export function hasStarted(iso: string): boolean {
  return Date.parse(iso) <= Date.now();
}
