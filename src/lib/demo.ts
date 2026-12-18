// Générateur de données de démo : remplit l'agenda avec des clients et
// rendez-vous fictifs (3 semaines passées + 2 semaines à venir) pour que le
// tableau de bord et l'agenda soient parlants pendant une présentation.
// Il utilise le même moteur de créneaux que la vraie réservation : aucun
// rendez-vous ne tombe sur une fermeture ou un autre rendez-vous.
import { DateTime } from "luxon";
import { db, check } from "./supabase";
import { getCatalog } from "./business";
import { freeIntervals, openIntervals, slotStarts, totalMinutes } from "./availability";
import { loadTimeOff } from "./planning";
import { addDays, dayStart, todayISO } from "./dates";
import { smsTemplates } from "./sms-templates";
import type { Appointment, Business, MessageKind } from "./types";

const FIRST_NAMES = [
  "Léa", "Hugo", "Chloé", "Lucas", "Manon", "Nathan", "Inès", "Louis", "Jade", "Gabriel",
  "Sarah", "Arthur", "Emma", "Jules", "Camille", "Adam", "Lina", "Raphaël", "Zoé", "Tom",
  "Alice", "Noah", "Louise", "Ethan", "Rose", "Théo", "Anna", "Sacha", "Mila", "Paul",
];
const LAST_NAMES = [
  "Martin", "Bernard", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent", "Michel", "Garcia",
  "Roux", "Fournier", "Girard", "Bonnet", "Dupont", "Lambert", "Fontaine", "Rousseau", "Vincent", "Muller",
];

// Générateur pseudo-aléatoire reproductible
function randomGenerator(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Efface tous les clients, rendez-vous, SMS et listes d'attente du commerce
// (les prestations, horaires et fermetures sont conservés).
export async function resetDemo(business: Business) {
  for (const table of ["messages", "waitlist", "appointments", "customers"]) {
    check(await db().from(table).delete().eq("business_id", business.id), `effacement ${table}`);
  }
}

export async function generateDemo(business: Business) {
  await resetDemo(business);
  const zone = business.timezone;
  const random = randomGenerator(42);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const catalog = await getCatalog(business.id);
  const staff = catalog.staff.filter((s) => s.active);
  const services = catalog.services.filter((s) => s.active);
  const nowMs = Date.now();
  const today = todayISO(zone);

  // 1. Clients fictifs (numéros 06 39 98 xx xx réservés à la fiction)
  const customerRows = Array.from({ length: 40 }, (_, i) => ({
    business_id: business.id,
    name: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[(i * 7) % LAST_NAMES.length]}`,
    phone: `+336399800${String(10 + i).padStart(2, "0")}`,
  }));
  const customers = check(
    await db().from("customers").insert(customerRows).select("id, name, phone"),
    "clients démo",
  ) as { id: string; name: string; phone: string }[];

  // 2. Rendez-vous, jour par jour
  const from = addDays(today, -21);
  const to = addDays(today, 15);
  const timeOff = await loadTimeOff(business, from, to);
  const placed: Appointment[] = [];

  // Un jour "complet" dans quelques jours, pour montrer la liste d'attente
  let fullDay: string | null = null;
  for (let i = 2; i < 14 && !fullDay; i++) {
    const day = addDays(today, i);
    const allOpen = staff.every(
      (s) => totalMinutes(openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff })) > 0,
    );
    if (allOpen) fullDay = day;
  }

  for (let day = from; day < to; day = addDays(day, 1)) {
    const offset = DateTime.fromISO(day).diff(DateTime.fromISO(today), "days").days;
    // Taux de remplissage visé : ~80 % dans le passé, de moins en moins loin dans le futur
    const target = day === fullDay ? 1 : offset < 0 ? 0.7 + random() * 0.2 : Math.max(0.2, 0.8 - offset * 0.05);

    for (const s of staff) {
      const open = totalMinutes(openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff }));
      if (open === 0) continue;
      const doable = services.filter((sv) => s.serviceIds.includes(sv.id));
      let booked = 0;

      for (let guard = 0; guard < 60 && booked / open < target; guard++) {
        const free = freeIntervals({
          staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff, appointments: placed,
        });
        // On essaie les prestations dans un ordre aléatoire jusqu'à en trouver une qui tient
        const order = [...doable].sort(() => random() - 0.5);
        let done = false;
        for (const service of order) {
          const starts = slotStarts({
            free, dateISO: day, zone, stepMinutes: business.slot_step_minutes,
            durationMinutes: service.duration_minutes, notBefore: -Infinity,
          });
          if (starts.length === 0) continue;
          const start = day === fullDay ? starts[0] : pick(starts);
          placed.push({
            id: `tmp-${placed.length}`,
            staff_id: s.id,
            service_id: service.id,
            customer_id: pick(customers).id,
            starts_at: new Date(start).toISOString(),
            ends_at: new Date(start + service.duration_minutes * 60000).toISOString(),
            status: "confirmed",
            price_cents: service.price_cents,
          } as Appointment);
          booked += service.duration_minutes;
          done = true;
          break;
        }
        if (!done) break; // plus rien ne tient dans cette journée
      }
    }
  }

  // 3. Statuts réalistes : passé = venu / absent / annulé ; futur = confirmé
  const rows = placed.map((a) => {
    const start = Date.parse(a.starts_at);
    const isPast = start < nowMs;
    const isFullDay = DateTime.fromMillis(start).setZone(zone).toISODate() === fullDay;
    const r = random();
    let created = start - (1 + Math.floor(random() * 10)) * 86400000 - Math.floor(random() * 36000000);
    if (created > nowMs) created = nowMs - Math.floor(random() * 3 * 86400000) - 3600000;

    let status: Appointment["status"] = "confirmed";
    let cancelled_by: string | null = null;
    if (isPast) {
      if (r < 0.06) { status = "cancelled"; cancelled_by = "client"; }
      else if (r < 0.11) status = "no_show";
      else status = "completed";
    } else if (!isFullDay && r < 0.04) {
      status = "cancelled";
      cancelled_by = "client";
    }
    return {
      business_id: business.id,
      staff_id: a.staff_id,
      service_id: a.service_id,
      customer_id: a.customer_id,
      starts_at: a.starts_at,
      ends_at: a.ends_at,
      status,
      price_cents: a.price_cents,
      source: isPast && r > 0.97 ? "waitlist" : r > 0.7 ? "pro" : "online",
      cancelled_by,
      cancelled_at: cancelled_by ? new Date(Math.min(start - 86400000, nowMs)).toISOString() : null,
      client_confirmed_at: !isPast && status === "confirmed" && r > 0.5 ? new Date(created + 3600000).toISOString() : null,
      created_at: new Date(created).toISOString(),
    };
  });

  const inserted: (Appointment & { customer_id: string })[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    inserted.push(
      ...(check(
        await db().from("appointments").insert(rows.slice(i, i + 200)).select("*"),
        "rendez-vous démo",
      ) as Appointment[]),
    );
  }

  // 4. Historique des SMS simulés (confirmations + rappels déjà partis)
  const messages: Record<string, unknown>[] = [];
  for (const a of inserted) {
    const customer = customers.find((c) => c.id === a.customer_id)!;
    const ctx = {
      business,
      startsAt: a.starts_at,
      serviceName: catalog.services.find((s) => s.id === a.service_id)!.name,
      staffName: catalog.staff.find((s) => s.id === a.staff_id)!.name,
      token: a.public_token,
    };
    const add = (kind: MessageKind, body: string, at: number, forStartsAt?: string) =>
      messages.push({
        business_id: business.id, appointment_id: a.id, kind, to_phone: customer.phone,
        to_name: customer.name, body, status: "simulated", for_starts_at: forStartsAt ?? null,
        sent_at: new Date(at).toISOString(), created_at: new Date(at).toISOString(),
      });

    const created = Date.parse(a.created_at);
    add("confirmation", smsTemplates.confirmation(ctx), created);

    const day = DateTime.fromISO(a.starts_at).setZone(zone).toISODate()!;
    const reminders: [MessageKind, number, string][] = [
      ["reminder_day_before", dayStart(addDays(day, -1), zone).set({ hour: business.reminder_day_before_hour }).toMillis(), smsTemplates.reminderDayBefore(ctx)],
      ["reminder_same_day", dayStart(day, zone).set({ hour: business.reminder_same_day_hour }).toMillis(), smsTemplates.reminderSameDay(ctx)],
    ];
    const cancelledAt = a.cancelled_at ? Date.parse(a.cancelled_at) : Infinity;
    for (const [kind, at, body] of reminders) {
      if (at > created && at <= nowMs && at < cancelledAt && at < Date.parse(a.starts_at)) {
        add(kind, body, at, a.starts_at);
      }
    }
    if (a.status === "cancelled") add("cancelled", smsTemplates.cancelled(ctx), cancelledAt);
  }
  for (let i = 0; i < messages.length; i += 500) {
    check(await db().from("messages").insert(messages.slice(i, i + 500)), "SMS démo");
  }

  // 5. Deux personnes en liste d'attente pour le jour complet
  if (fullDay) {
    const forHomme = services.find((s) => s.name.toLowerCase().includes("homme")) ?? services[0];
    const forFemme = services.find((s) => s.name.toLowerCase().includes("femme")) ?? services[0];
    check(
      await db().from("waitlist").insert([
        { business_id: business.id, customer_id: customers[38].id, service_id: forHomme.id, desired_date: fullDay },
        { business_id: business.id, customer_id: customers[39].id, service_id: forFemme.id, desired_date: fullDay },
      ]),
      "liste d'attente démo",
    );
  }

  return { appointments: inserted.length, messages: messages.length, fullDay };
}
