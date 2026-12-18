// Chiffres du tableau de bord.
import { DateTime } from "luxon";
import { db } from "./supabase";
import { getCatalog } from "./business";
import { openIntervals, totalMinutes } from "./availability";
import { loadAppointments, loadTimeOff } from "./planning";
import { addDays, rangeUtc, todayISO, toLocal } from "./dates";
import type { Business } from "./types";

export type Period = "semaine" | "mois" | "30j";

export function periodRange(business: Business, period: Period) {
  const today = todayISO(business.timezone);
  const d = DateTime.fromISO(today);
  if (period === "mois") {
    return {
      from: d.startOf("month").toISODate()!,
      to: d.endOf("month").plus({ days: 1 }).startOf("day").toISODate()!,
      label: "Ce mois-ci",
    };
  }
  if (period === "30j") {
    return { from: addDays(today, -29), to: addDays(today, 1), label: "30 derniers jours" };
  }
  return {
    from: d.startOf("week").toISODate()!,
    to: d.startOf("week").plus({ days: 7 }).toISODate()!,
    label: "Cette semaine",
  };
}

export async function getStats(business: Business, period: Period) {
  const { from, to, label } = periodRange(business, period);
  const catalog = await getCatalog(business.id);
  const [appts, timeOff] = await Promise.all([
    loadAppointments(business, from, to),
    loadTimeOff(business, from, to),
  ]);

  const active = appts.filter((a) => a.status !== "cancelled");
  const minutes = (a: { starts_at: string; ends_at: string }) =>
    (Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60000;

  // Temps d'ouverture disponible (tous employés actifs, congés déduits)
  const perDay: { date: string; open: number; booked: number; count: number }[] = [];
  for (let day = from; day < to; day = addDays(day, 1)) {
    let open = 0;
    for (const s of catalog.staff.filter((x) => x.active)) {
      open += totalMinutes(
        openIntervals({ staffId: s.id, dateISO: day, zone: business.timezone, hours: catalog.hours, timeOff }),
      );
    }
    const ofDay = active.filter((a) => toLocal(a.starts_at, business.timezone).toISODate() === day);
    perDay.push({ date: day, open, booked: ofDay.reduce((s, a) => s + minutes(a), 0), count: ofDay.length });
  }

  const openMinutes = perDay.reduce((s, d) => s + d.open, 0);
  const bookedMinutes = perDay.reduce((s, d) => s + d.booked, 0);
  const past = active.filter((a) => Date.parse(a.starts_at) <= Date.now());
  const noShows = past.filter((a) => a.status === "no_show");
  const sum = (list: { price_cents: number }[]) => list.reduce((s, a) => s + a.price_cents, 0);

  const { start, end } = rangeUtc(from, to, business.timezone);
  const { count: remindersSent } = await db()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .in("kind", ["reminder_day_before", "reminder_same_day"])
    .gte("sent_at", start)
    .lt("sent_at", end);

  return {
    label,
    from,
    to,
    appointments: active.length,
    fillRate: openMinutes > 0 ? bookedMinutes / openMinutes : 0,
    noShows: noShows.length,
    noShowRate: past.length > 0 ? noShows.length / past.length : 0,
    toCheck: past.filter((a) => a.status === "confirmed").length,
    revenueBooked: sum(active.filter((a) => a.status !== "no_show")),
    revenueDone: sum(active.filter((a) => a.status === "completed")),
    revenueLostNoShow: sum(noShows),
    clientCancellations: appts.filter((a) => a.status === "cancelled" && a.cancelled_by === "client").length,
    waitlistRebooked: active.filter((a) => a.source === "waitlist").length,
    remindersSent: remindersSent ?? 0,
    perDay,
  };
}

// Nombre de personnes en attente à partir d'aujourd'hui
export async function countWaiting(business: Business) {
  const { count } = await db()
    .from("waitlist")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .gte("desired_date", todayISO(business.timezone))
    .in("status", ["waiting", "offered"]);
  return count ?? 0;
}

