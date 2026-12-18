"use server";
// Toutes les actions de l'espace pro. Chacune vérifie d'abord que la
// personne est bien connectée (requirePro).
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { requirePro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { db, check } from "@/lib/supabase";
import { cancelAppointment, getAppointmentById, moveAppointment, setAppointmentStatus } from "@/lib/booking";
import { notifyWaitlist, setWaitlistStatus } from "@/lib/waitlist";
import { sendReminders } from "@/lib/reminders";
import { generateDemo, resetDemo } from "@/lib/demo";
import { addDays, atLocalTime, isDayISO, isTimeHHMM, toLocal } from "@/lib/dates";
import { loadAppointments } from "@/lib/planning";

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

// Redirige vers une page pro avec un message (?ok=... ou ?erreur=...)
function back(path: string, result: { ok: true; message: string } | { ok: false; error: string }): never {
  const safe = path.startsWith("/pro") ? path : "/pro";
  const sep = safe.includes("?") ? "&" : "?";
  redirect(
    `${safe}${sep}${result.ok ? `ok=${encodeURIComponent(result.message)}` : `erreur=${encodeURIComponent(result.error)}`}`,
  );
}

// ------------------------------------------------------------------
// Rendez-vous
// ------------------------------------------------------------------
export async function proCancel(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const appt = await getAppointmentById(business, id);
  if (!appt) back("/pro/agenda", { ok: false, error: "Rendez-vous introuvable." });
  const r = await cancelAppointment(business, appt, "pro");
  back(`/pro/rdv/${id}`, r.ok ? { ok: true, message: "Rendez-vous annulé. Le client a été prévenu par SMS (simulé)." } : r);
}

export async function proMove(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const date = text(formData, "date");
  const time = text(formData, "time");
  const staffId = text(formData, "staffId");
  const appt = await getAppointmentById(business, id);
  if (!appt) back("/pro/agenda", { ok: false, error: "Rendez-vous introuvable." });
  if (!isDayISO(date) || !isTimeHHMM(time)) back(`/pro/rdv/${id}`, { ok: false, error: "Date ou heure invalide." });
  const r = await moveAppointment(business, appt, date, time, staffId);
  back(`/pro/rdv/${id}`, r.ok ? { ok: true, message: "Rendez-vous déplacé. Le client a été prévenu par SMS (simulé)." } : r);
}

export async function proSetStatus(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const status = text(formData, "status");
  const returnTo = text(formData, "back") || `/pro/rdv/${id}`;
  if (status !== "completed" && status !== "no_show" && status !== "confirmed") {
    back(returnTo, { ok: false, error: "Statut inconnu." });
  }
  const appt = await getAppointmentById(business, id);
  if (!appt) back(returnTo, { ok: false, error: "Rendez-vous introuvable." });
  const r = await setAppointmentStatus(appt, status);
  back(returnTo, r.ok ? { ok: true, message: "Pointage enregistré." } : r);
}

// ------------------------------------------------------------------
// Fermetures, congés et créneaux bloqués
// ------------------------------------------------------------------
export async function addTimeOff(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const zone = business.timezone;
  const staffValue = text(formData, "staffId");
  const staffId = staffValue === "all" ? null : staffValue;
  const startDate = text(formData, "startDate");
  const endDate = text(formData, "endDate") || startDate;
  const allDay = formData.get("allDay") === "on";
  const reason = text(formData, "reason") || null;
  const page = "/pro/indisponibilites";

  if (!isDayISO(startDate) || !isDayISO(endDate)) back(page, { ok: false, error: "Dates invalides." });

  let start: DateTime;
  let end: DateTime;
  if (allDay) {
    start = atLocalTime(startDate, "00:00", zone);
    end = atLocalTime(addDays(endDate, 1), "00:00", zone);
  } else {
    const startTime = text(formData, "startTime");
    const endTime = text(formData, "endTime");
    if (!isTimeHHMM(startTime) || !isTimeHHMM(endTime)) {
      back(page, { ok: false, error: "Indiquez une heure de début et de fin, ou cochez « Journée entière »." });
    }
    start = atLocalTime(startDate, startTime, zone);
    end = atLocalTime(endDate, endTime, zone);
  }
  if (end <= start) back(page, { ok: false, error: "La fin doit être après le début." });

  check(
    await db().from("time_off").insert({
      business_id: business.id,
      staff_id: staffId,
      starts_at: start.toUTC().toISO(),
      ends_at: end.toUTC().toISO(),
      reason,
    }),
    "blocage",
  );

  // Rendez-vous déjà pris sur cette période : on prévient le pro
  const conflicts = (await loadAppointments(business, startDate, addDays(endDate, 1))).filter(
    (a) =>
      a.status === "confirmed" &&
      (staffId === null || a.staff_id === staffId) &&
      Date.parse(a.starts_at) < end.toMillis() &&
      Date.parse(a.ends_at) > start.toMillis(),
  );
  back(
    page,
    conflicts.length === 0
      ? { ok: true, message: "Indisponibilité enregistrée : ces créneaux ne sont plus proposés aux clients." }
      : {
          ok: true,
          message: `Indisponibilité enregistrée. Attention : ${conflicts.length} rendez-vous déjà pris sur cette période, pensez à les déplacer ou les annuler depuis l'agenda.`,
        },
  );
}

export async function deleteTimeOff(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const row = check(
    await db().from("time_off").delete().eq("id", id).eq("business_id", business.id).select("starts_at, ends_at"),
    "suppression",
  ) as { starts_at: string; ends_at: string }[];

  // Des créneaux redeviennent libres : on prévient la liste d'attente (max 31 jours)
  let notified = 0;
  if (row[0]) {
    let day = toLocal(row[0].starts_at, business.timezone).toISODate()!;
    const last = toLocal(row[0].ends_at, business.timezone).toISODate()!;
    for (let i = 0; day <= last && i < 31; i++, day = addDays(day, 1)) {
      notified += await notifyWaitlist(business, day);
    }
  }
  back("/pro/indisponibilites", {
    ok: true,
    message: `Indisponibilité supprimée.${notified ? ` ${notified} personne(s) en liste d'attente prévenue(s).` : ""}`,
  });
}

// ------------------------------------------------------------------
// Liste d'attente
// ------------------------------------------------------------------
export async function proCancelWaitlist(formData: FormData) {
  await requirePro();
  await setWaitlistStatus(text(formData, "id"), "cancelled");
  back("/pro/attente", { ok: true, message: "Inscription retirée de la liste d'attente." });
}

export async function proNotifyWaitlist(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const date = text(formData, "date");
  if (!isDayISO(date)) back("/pro/attente", { ok: false, error: "Date invalide." });
  const n = await notifyWaitlist(business, date);
  back("/pro/attente", {
    ok: true,
    message: n ? `${n} personne(s) prévenue(s) par SMS (simulé).` : "Aucune place libre ce jour-là pour les personnes en attente.",
  });
}

// ------------------------------------------------------------------
// Rappels
// ------------------------------------------------------------------
export async function proRunReminders(formData: FormData) {
  await requirePro();
  const mode = text(formData, "mode");
  if (mode !== "veille" && mode !== "jour" && mode !== "dus") back("/pro/rappels", { ok: false, error: "Mode inconnu." });
  const { sent } = await sendReminders(await getBusiness(), mode);
  back("/pro/rappels", {
    ok: true,
    message: sent ? `${sent} rappel(s) envoyé(s) (simulés, visibles dans la Boîte SMS).` : "Aucun nouveau rappel à envoyer.",
  });
}

// ------------------------------------------------------------------
// Outils de démonstration
// ------------------------------------------------------------------
export async function demoGenerate() {
  await requirePro();
  const r = await generateDemo(await getBusiness());
  back("/pro/demo", {
    ok: true,
    message: `Données de démo créées : ${r.appointments} rendez-vous et ${r.messages} SMS simulés.${
      r.fullDay ? ` Le ${r.fullDay} est complet, avec 2 personnes en liste d'attente.` : ""
    }`,
  });
}

export async function demoReset() {
  await requirePro();
  await resetDemo(await getBusiness());
  back("/pro/demo", { ok: true, message: "Tous les clients, rendez-vous, SMS et listes d'attente ont été effacés." });
}
