// Lecture du planning (congés + rendez-vous) et calcul des disponibilités.
import { db, check } from "./supabase";
import { getCatalog, staffForService } from "./business";
import { computeDaySlots } from "./availability";
import { addDays, now, rangeUtc } from "./dates";
import type { Appointment, AppointmentFull, Business, DaySlots, TimeOff } from "./types";

// Fermetures/congés qui touchent la période [fromISO, toISOExclusive[
export async function loadTimeOff(business: Business, fromISO: string, toISOExclusive: string) {
  const { start, end } = rangeUtc(fromISO, toISOExclusive, business.timezone);
  return check(
    await db()
      .from("time_off")
      .select("id, staff_id, starts_at, ends_at, reason")
      .eq("business_id", business.id)
      .lt("starts_at", end)
      .gt("ends_at", start)
      .order("starts_at"),
    "indisponibilités",
  ) as TimeOff[];
}

// Rendez-vous de la période (avec le client), annulés compris
export async function loadAppointments(
  business: Business,
  fromISO: string,
  toISOExclusive: string,
): Promise<AppointmentFull[]> {
  const { start, end } = rangeUtc(fromISO, toISOExclusive, business.timezone);
  return check(
    await db()
      .from("appointments")
      .select("*, customer:customers(id, name, phone)")
      .eq("business_id", business.id)
      .lt("starts_at", end)
      .gt("ends_at", start)
      .order("starts_at"),
    "rendez-vous",
  ) as AppointmentFull[];
}

export type AvailabilityOptions = {
  business: Business;
  serviceId: string;
  fromISO: string; // premier jour
  days: number; // nombre de jours
  staffId?: string | null; // employé souhaité (null = peu importe)
  excludeAppointmentId?: string; // pour déplacer un RDV sans qu'il se bloque lui-même
  ignoreNotice?: boolean; // le pro peut réserver sans le délai de 2 h
};

export async function getAvailability(opts: AvailabilityOptions): Promise<{
  days: DaySlots[];
  appointments: Appointment[];
}> {
  const { business } = opts;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === opts.serviceId);
  if (!service) return { days: [], appointments: [] };

  let staffIds = staffForService(catalog, service.id).map((s) => s.id);
  if (opts.staffId) staffIds = staffIds.filter((id) => id === opts.staffId);

  const toISO = addDays(opts.fromISO, opts.days);
  const [timeOff, appointments] = await Promise.all([
    loadTimeOff(business, opts.fromISO, toISO),
    loadAppointments(business, opts.fromISO, toISO),
  ]);

  // Pas de créneau dans le passé, ni trop tôt (délai minimum de réservation)
  const notice = opts.ignoreNotice ? 0 : business.min_notice_minutes;
  const notBefore = now(business.timezone).plus({ minutes: notice }).toMillis();

  const days: DaySlots[] = [];
  for (let i = 0; i < opts.days; i++) {
    const dateISO = addDays(opts.fromISO, i);
    const { slots, closed } = computeDaySlots({
      dateISO,
      zone: business.timezone,
      stepMinutes: business.slot_step_minutes,
      durationMinutes: service.duration_minutes,
      notBefore,
      staffIds,
      hours: catalog.hours,
      timeOff,
      appointments,
      excludeAppointmentId: opts.excludeAppointmentId,
    });
    days.push({ date: dateISO, closed, slots });
  }
  return { days, appointments };
}
