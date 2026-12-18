// LE CŒUR DU SYSTÈME : le calcul des créneaux libres.
//
// Principe, pour chaque employé et chaque jour :
//   temps libre = horaires de travail
//               - fermetures / congés / créneaux bloqués
//               - rendez-vous déjà pris
// Puis on découpe ce temps libre en créneaux (toutes les 15 min) dans
// lesquels la prestation tient entièrement.
//
// Ce fichier ne lit pas la base : il ne fait que des calculs, ce qui le
// rend facile à tester.
import { dayStart, toLocal } from "./dates";
import type { Appointment, TimeOff, WorkingHour } from "./types";

// Un intervalle de temps [début, fin[ en millisecondes
export type Interval = { start: number; end: number };

// Retire les "trous" (cuts) d'une liste d'intervalles
export function subtractIntervals(base: Interval[], cuts: Interval[]): Interval[] {
  let result = base;
  for (const cut of cuts) {
    const next: Interval[] = [];
    for (const piece of result) {
      if (cut.end <= piece.start || cut.start >= piece.end) {
        next.push(piece); // pas de chevauchement
        continue;
      }
      if (cut.start > piece.start) next.push({ start: piece.start, end: cut.start });
      if (cut.end < piece.end) next.push({ start: cut.end, end: piece.end });
    }
    result = next;
  }
  return result;
}

export function totalMinutes(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + (i.end - i.start), 0) / 60000;
}

// Horaires de travail d'un employé pour une date donnée
export function workIntervals(
  hours: WorkingHour[],
  staffId: string,
  dateISO: string,
  zone: string,
): Interval[] {
  const day = dayStart(dateISO, zone);
  const weekday = day.weekday; // 1 = lundi ... 7 = dimanche
  return hours
    .filter((h) => h.staff_id === staffId && h.weekday === weekday)
    .map((h) => {
      const [sh, sm] = h.start_time.split(":").map(Number);
      const [eh, em] = h.end_time.split(":").map(Number);
      return {
        start: day.set({ hour: sh, minute: sm }).toMillis(),
        end: day.set({ hour: eh, minute: em }).toMillis(),
      };
    })
    .sort((a, b) => a.start - b.start);
}

// Horaires d'ouverture réels d'un employé (horaires - fermetures/congés)
export function openIntervals(params: {
  staffId: string;
  dateISO: string;
  zone: string;
  hours: WorkingHour[];
  timeOff: TimeOff[];
}): Interval[] {
  const work = workIntervals(params.hours, params.staffId, params.dateISO, params.zone);
  const offs = params.timeOff
    .filter((t) => t.staff_id === null || t.staff_id === params.staffId)
    .map((t) => ({ start: Date.parse(t.starts_at), end: Date.parse(t.ends_at) }));
  return subtractIntervals(work, offs);
}

// Temps libre d'un employé (ouverture - rendez-vous existants)
export function freeIntervals(params: {
  staffId: string;
  dateISO: string;
  zone: string;
  hours: WorkingHour[];
  timeOff: TimeOff[];
  appointments: Appointment[];
  excludeAppointmentId?: string;
}): Interval[] {
  const open = openIntervals(params);
  const busy = params.appointments
    .filter(
      (a) =>
        a.staff_id === params.staffId &&
        a.status !== "cancelled" &&
        a.id !== params.excludeAppointmentId,
    )
    .map((a) => ({ start: Date.parse(a.starts_at), end: Date.parse(a.ends_at) }));
  return subtractIntervals(open, busy);
}

// Heures de début possibles (en ms) dans le temps libre
export function slotStarts(params: {
  free: Interval[];
  dateISO: string;
  zone: string;
  stepMinutes: number;
  durationMinutes: number;
  notBefore: number; // pas de créneau avant cet instant (passé + délai minimum)
}): number[] {
  const midnight = dayStart(params.dateISO, params.zone).toMillis();
  const step = params.stepMinutes * 60000;
  const duration = params.durationMinutes * 60000;
  const starts: number[] = [];
  for (const piece of params.free) {
    // premier créneau "rond" (aligné sur le pas de 15 min) dans ce morceau
    let t = midnight + Math.ceil((piece.start - midnight) / step) * step;
    for (; t + duration <= piece.end; t += step) {
      if (t >= params.notBefore) starts.push(t);
    }
  }
  return starts;
}

// Créneaux d'une journée pour une prestation, tous employés confondus
export function computeDaySlots(params: {
  dateISO: string;
  zone: string;
  stepMinutes: number;
  durationMinutes: number;
  notBefore: number;
  staffIds: string[];
  hours: WorkingHour[];
  timeOff: TimeOff[];
  appointments: Appointment[];
  excludeAppointmentId?: string;
}) {
  const byStart = new Map<number, string[]>();
  let openMinutes = 0;

  for (const staffId of params.staffIds) {
    openMinutes += totalMinutes(openIntervals({ ...params, staffId }));
    const free = freeIntervals({ ...params, staffId });
    for (const t of slotStarts({ ...params, free })) {
      byStart.set(t, [...(byStart.get(t) ?? []), staffId]);
    }
  }

  const slots = [...byStart.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, staffIds]) => {
      const local = toLocal(new Date(t).toISOString(), params.zone);
      return { time: local.toFormat("HH:mm"), start: new Date(t).toISOString(), staffIds };
    });

  return { slots, closed: openMinutes === 0 };
}
