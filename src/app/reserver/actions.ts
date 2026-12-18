"use server";
// Actions exécutées sur le serveur quand le client utilise la page de réservation.
// Le navigateur ne parle jamais directement à la base : il passe par ici.
import { z } from "zod";
import { getBusiness } from "@/lib/business";
import { getAvailability } from "@/lib/planning";
import { createBooking } from "@/lib/booking";
import { joinWaitlist } from "@/lib/waitlist";
import { normalizePhone } from "@/lib/format";
import { isDayISO, isTimeHHMM, todayISO } from "@/lib/dates";
import type { DaySlots } from "@/lib/types";

const id = z.string().uuid();
const person = {
  name: z.string().trim().min(2, "Indiquez votre nom.").max(80, "Nom trop long."),
  phone: z.string().trim().min(6, "Indiquez votre téléphone.").max(30),
};

// Créneaux libres des prochains jours pour une prestation
export async function fetchAvailability(serviceId: string, staffId: string | null): Promise<DaySlots[]> {
  if (!id.safeParse(serviceId).success) return [];
  if (staffId !== null && !id.safeParse(staffId).success) return [];
  const business = await getBusiness();
  const { days } = await getAvailability({
    business,
    serviceId,
    staffId,
    fromISO: todayISO(business.timezone),
    days: business.max_days_ahead + 1,
  });
  return days;
}

const bookingSchema = z.object({
  serviceId: id,
  staffId: id.nullable(),
  date: z.string().refine(isDayISO, "Date invalide."),
  time: z.string().refine(isTimeHHMM, "Heure invalide."),
  ...person,
});

export async function bookAction(
  input: z.infer<typeof bookingSchema>,
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Ce numéro de téléphone ne semble pas valide." };

  const result = await createBooking({
    business: await getBusiness(),
    serviceId: parsed.data.serviceId,
    staffId: parsed.data.staffId,
    dateISO: parsed.data.date,
    time: parsed.data.time,
    name: parsed.data.name,
    phone,
    source: "online",
  });
  return result.ok ? { ok: true, token: result.token } : result;
}

const waitlistSchema = z.object({
  serviceId: id,
  staffId: id.nullable(),
  date: z.string().refine(isDayISO, "Date invalide."),
  ...person,
});

export async function joinWaitlistAction(
  input: z.infer<typeof waitlistSchema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = waitlistSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Ce numéro de téléphone ne semble pas valide." };

  return joinWaitlist({
    business: await getBusiness(),
    serviceId: parsed.data.serviceId,
    staffId: parsed.data.staffId,
    dateISO: parsed.data.date,
    name: parsed.data.name,
    phone,
  });
}
