// Rappels automatiques anti-no-show (simulés).
//  - Rappel de la veille : envoyé la veille à 18 h (réglable dans la table businesses)
//  - Rappel du jour même : envoyé le matin à 8 h (réglable aussi)
// Un rappel n'est jamais envoyé deux fois (règle dans la base de données).
import { DateTime } from "luxon";
import { db, check } from "./supabase";
import { getCatalog } from "./business";
import { loadAppointments } from "./planning";
import { addDays, dayStart, now, todayISO, toLocal } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import type { AppointmentFull, Business, Message } from "./types";

export type ReminderKind = "reminder_day_before" | "reminder_same_day";

export type PlannedReminder = {
  appointment: AppointmentFull;
  kind: ReminderKind;
  scheduledFor: DateTime;
  status: "sent" | "due" | "scheduled" | "too_late";
  body: string;
  sentAt: string | null;
};

// Heure d'envoi prévue d'un rappel
function scheduledFor(business: Business, appt: AppointmentFull, kind: ReminderKind): DateTime {
  const apptDay = toLocal(appt.starts_at, business.timezone).toISODate()!;
  if (kind === "reminder_day_before") {
    return dayStart(addDays(apptDay, -1), business.timezone).set({ hour: business.reminder_day_before_hour });
  }
  return dayStart(apptDay, business.timezone).set({ hour: business.reminder_same_day_hour });
}

async function buildBody(business: Business, appt: AppointmentFull, kind: ReminderKind) {
  const catalog = await getCatalog(business.id);
  const ctx = {
    business,
    startsAt: appt.starts_at,
    serviceName: catalog.services.find((s) => s.id === appt.service_id)?.name ?? "Prestation",
    staffName: catalog.staff.find((s) => s.id === appt.staff_id)?.name ?? "",
    token: appt.public_token,
  };
  return kind === "reminder_day_before"
    ? smsTemplates.reminderDayBefore(ctx)
    : smsTemplates.reminderSameDay(ctx);
}

// Tous les rappels qui concernent les RDV d'aujourd'hui et de demain
export async function listPlannedReminders(business: Business): Promise<PlannedReminder[]> {
  const today = todayISO(business.timezone);
  const appts = (await loadAppointments(business, today, addDays(today, 2))).filter(
    (a) => a.status === "confirmed",
  );
  if (appts.length === 0) return [];

  const sent = check(
    await db()
      .from("messages")
      .select("appointment_id, kind, for_starts_at, sent_at")
      .in(
        "appointment_id",
        appts.map((a) => a.id),
      )
      .in("kind", ["reminder_day_before", "reminder_same_day"]),
    "messages",
  ) as Pick<Message, "appointment_id" | "kind" | "for_starts_at" | "sent_at">[];

  const nowMs = Date.now();
  const list: PlannedReminder[] = [];
  for (const appt of appts) {
    for (const kind of ["reminder_day_before", "reminder_same_day"] as ReminderKind[]) {
      const when = scheduledFor(business, appt, kind);
      const msg = sent.find(
        (m) =>
          m.appointment_id === appt.id &&
          m.kind === kind &&
          m.for_starts_at !== null &&
          Date.parse(m.for_starts_at) === Date.parse(appt.starts_at),
      );
      let status: PlannedReminder["status"];
      if (msg) status = "sent";
      else if (Date.parse(appt.starts_at) <= nowMs) status = "too_late";
      else if (when.toMillis() <= nowMs) status = "due";
      else status = "scheduled";

      list.push({
        appointment: appt,
        kind,
        scheduledFor: when,
        status,
        body: await buildBody(business, appt, kind),
        sentAt: msg?.sent_at ?? null,
      });
    }
  }
  return list.sort((a, b) => a.scheduledFor.toMillis() - b.scheduledFor.toMillis());
}

async function sendOne(business: Business, appt: AppointmentFull, kind: ReminderKind) {
  const result = await sendSms({
    businessId: business.id,
    to: appt.customer.phone,
    toName: appt.customer.name,
    kind,
    appointmentId: appt.id,
    forStartsAt: appt.starts_at,
    body: await buildBody(business, appt, kind),
  });
  return result.sent;
}

// Envoi des rappels.
//  "veille" : rappels pour tous les RDV de DEMAIN (tâche planifiée du soir)
//  "jour"   : rappels pour les RDV d'AUJOURD'HUI pas encore commencés (tâche du matin)
//  "dus"    : uniquement les rappels dont l'heure d'envoi est passée
export async function sendReminders(
  business: Business,
  mode: "veille" | "jour" | "dus",
): Promise<{ sent: number }> {
  let sent = 0;
  const today = todayISO(business.timezone);

  if (mode === "dus") {
    for (const r of await listPlannedReminders(business)) {
      if (r.status === "due" && (await sendOne(business, r.appointment, r.kind))) sent++;
    }
    return { sent };
  }

  const day = mode === "veille" ? addDays(today, 1) : today;
  const kind: ReminderKind = mode === "veille" ? "reminder_day_before" : "reminder_same_day";
  const appts = (await loadAppointments(business, day, addDays(day, 1))).filter(
    (a) => a.status === "confirmed" && Date.parse(a.starts_at) > now(business.timezone).toMillis(),
  );
  for (const appt of appts) {
    if (await sendOne(business, appt, kind)) sent++;
  }
  return { sent };
}
