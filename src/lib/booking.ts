// Création, annulation, déplacement et pointage des rendez-vous.
// Tout passe par ici, que l'action vienne du client ou du professionnel.
import { DateTime } from "luxon";
import { db, check, PG_OVERLAP } from "./supabase";
import { getCatalog } from "./business";
import { getAvailability } from "./planning";
import { addDays, now, todayISO, toLocal } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import { notifyWaitlist } from "./waitlist";
import type { AppointmentFull, AppointmentStatus, Business } from "./types";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const SLOT_TAKEN = "Désolé, ce créneau vient d'être pris. Choisissez-en un autre.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------
// Lecture d'un rendez-vous
// ---------------------------------------------------------------------
async function getAppointmentBy(business: Business, column: "id" | "public_token", value: string) {
  if (!UUID.test(value)) return null;
  const row = check(
    await db()
      .from("appointments")
      .select("*, customer:customers(id, name, phone)")
      .eq("business_id", business.id)
      .eq(column, value)
      .maybeSingle(),
    "rendez-vous",
  );
  return (row as AppointmentFull | null) ?? null;
}

export const getAppointmentById = (b: Business, id: string) => getAppointmentBy(b, "id", id);
export const getAppointmentByToken = (b: Business, t: string) => getAppointmentBy(b, "public_token", t);

// Contexte pour les SMS (nom de la prestation, de l'employé...)
async function smsContext(business: Business, appt: AppointmentFull) {
  const catalog = await getCatalog(business.id);
  return {
    business,
    startsAt: appt.starts_at,
    serviceName: catalog.services.find((s) => s.id === appt.service_id)?.name ?? "Prestation",
    staffName: catalog.staff.find((s) => s.id === appt.staff_id)?.name ?? "",
    token: appt.public_token,
  };
}

// ---------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------
export async function createBooking(input: {
  business: Business;
  serviceId: string;
  dateISO: string;
  time: string; // "14:30"
  staffId?: string | null;
  name: string;
  phone: string; // déjà vérifié, format international
  source: "online" | "pro" | "waitlist";
  ignoreNotice?: boolean;
}): Promise<Result<{ token: string; appointmentId: string }>> {
  const { business } = input;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === input.serviceId && s.active);
  if (!service) return { ok: false, error: "Cette prestation n'existe pas ou plus." };

  // Dates autorisées : d'aujourd'hui à aujourd'hui + max_days_ahead
  const today = todayISO(business.timezone);
  if (input.dateISO < today || input.dateISO > addDays(today, business.max_days_ahead)) {
    return { ok: false, error: "Cette date n'est pas réservable." };
  }

  // On recalcule les créneaux libres au moment de valider (sécurité)
  const { days, appointments } = await getAvailability({
    business,
    serviceId: service.id,
    fromISO: input.dateISO,
    days: 1,
    staffId: input.staffId || null,
    ignoreNotice: input.ignoreNotice,
  });
  const slot = days[0]?.slots.find((s) => s.time === input.time);
  if (!slot) return { ok: false, error: SLOT_TAKEN };

  // Si le client n'a pas de préférence : l'employé le moins chargé ce jour-là
  const load = (staffId: string) =>
    appointments.filter((a) => a.staff_id === staffId && a.status !== "cancelled").length;
  const staffId = [...slot.staffIds].sort((a, b) => load(a) - load(b))[0];

  // Client : créé, ou mis à jour s'il existe déjà (même téléphone)
  const customer = check(
    await db()
      .from("customers")
      .upsert(
        { business_id: business.id, name: input.name, phone: input.phone },
        { onConflict: "business_id,phone" },
      )
      .select("id, name, phone")
      .single(),
    "client",
  ) as { id: string; name: string; phone: string };

  const start = DateTime.fromISO(slot.start);
  const { data, error } = await db()
    .from("appointments")
    .insert({
      business_id: business.id,
      staff_id: staffId,
      service_id: service.id,
      customer_id: customer.id,
      starts_at: start.toUTC().toISO(),
      ends_at: start.plus({ minutes: service.duration_minutes }).toUTC().toISO(),
      price_cents: service.price_cents,
      source: input.source,
    })
    .select("*, customer:customers(id, name, phone)")
    .single();

  if (error) {
    // La base a refusé : quelqu'un a réservé ce créneau à la même seconde
    if (error.code === PG_OVERLAP) return { ok: false, error: SLOT_TAKEN };
    throw new Error(`Erreur lors de l'enregistrement : ${error.message}`);
  }

  const appt = data as AppointmentFull;
  await sendSms({
    businessId: business.id,
    to: customer.phone,
    toName: customer.name,
    kind: "confirmation",
    appointmentId: appt.id,
    body: smsTemplates.confirmation(await smsContext(business, appt)),
  });

  return { ok: true, token: appt.public_token, appointmentId: appt.id };
}

// ---------------------------------------------------------------------
// Annulation (par le client via son lien, ou par le pro)
// ---------------------------------------------------------------------
export async function cancelAppointment(
  business: Business,
  appt: AppointmentFull,
  by: "client" | "pro",
): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Ce rendez-vous n'est plus actif." };
  if (by === "client" && Date.parse(appt.starts_at) <= Date.now()) {
    return { ok: false, error: "Ce rendez-vous est déjà passé." };
  }

  check(
    await db()
      .from("appointments")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: by })
      .eq("id", appt.id),
    "annulation",
  );

  await sendSms({
    businessId: business.id,
    to: appt.customer.phone,
    toName: appt.customer.name,
    kind: "cancelled",
    appointmentId: appt.id,
    body: smsTemplates.cancelled(await smsContext(business, appt)),
  });

  // Une place se libère : on prévient la liste d'attente
  await notifyWaitlist(business, toLocal(appt.starts_at, business.timezone).toISODate()!);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Déplacement (par le pro)
// ---------------------------------------------------------------------
export async function moveAppointment(
  business: Business,
  appt: AppointmentFull,
  dateISO: string,
  time: string,
  staffId: string,
): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Seul un RDV confirmé peut être déplacé." };

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  if (!service) return { ok: false, error: "Prestation introuvable." };

  const { days } = await getAvailability({
    business,
    serviceId: service.id,
    fromISO: dateISO,
    days: 1,
    staffId,
    excludeAppointmentId: appt.id,
    ignoreNotice: true,
  });
  const slot = days[0]?.slots.find((s) => s.time === time && s.staffIds.includes(staffId));
  if (!slot) return { ok: false, error: SLOT_TAKEN };

  const oldDate = toLocal(appt.starts_at, business.timezone).toISODate()!;
  const start = DateTime.fromISO(slot.start);
  const { data, error } = await db()
    .from("appointments")
    .update({
      staff_id: staffId,
      starts_at: start.toUTC().toISO(),
      ends_at: start.plus({ minutes: service.duration_minutes }).toUTC().toISO(),
      client_confirmed_at: null,
    })
    .eq("id", appt.id)
    .select("*, customer:customers(id, name, phone)")
    .single();

  if (error) {
    if (error.code === PG_OVERLAP) return { ok: false, error: SLOT_TAKEN };
    throw new Error(`Erreur lors du déplacement : ${error.message}`);
  }

  const moved = data as AppointmentFull;
  await sendSms({
    businessId: business.id,
    to: moved.customer.phone,
    toName: moved.customer.name,
    kind: "rescheduled",
    appointmentId: moved.id,
    body: smsTemplates.rescheduled(await smsContext(business, moved)),
  });

  // L'ancien créneau est libre : on prévient la liste d'attente
  await notifyWaitlist(business, oldDate);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Pointage : venu / absent (no-show) / remettre en "confirmé"
// ---------------------------------------------------------------------
export async function setAppointmentStatus(
  appt: AppointmentFull,
  status: Extract<AppointmentStatus, "confirmed" | "completed" | "no_show">,
): Promise<Result> {
  if (appt.status === "cancelled") return { ok: false, error: "Ce rendez-vous est annulé." };
  if (status !== "confirmed" && Date.parse(appt.starts_at) > Date.now()) {
    return { ok: false, error: "On ne peut pointer un rendez-vous qu'une fois l'heure arrivée." };
  }
  check(await db().from("appointments").update({ status }).eq("id", appt.id), "pointage");
  return { ok: true };
}

// Le client confirme sa présence depuis le lien du SMS
export async function confirmPresence(appt: AppointmentFull): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Ce rendez-vous n'est plus actif." };
  check(
    await db()
      .from("appointments")
      .update({ client_confirmed_at: new Date().toISOString() })
      .eq("id", appt.id),
    "confirmation",
  );
  return { ok: true };
}

export function isFuture(appt: { starts_at: string }) {
  return Date.parse(appt.starts_at) > now("UTC").toMillis();
}
