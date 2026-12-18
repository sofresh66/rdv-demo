// Liste d'attente.
// Règle choisie (la plus simple et la plus juste) : quand une place se
// libère un jour donné, TOUTES les personnes en attente pour ce jour (et
// pour qui la prestation tient dans la place libérée) reçoivent un SMS.
// La première qui clique et réserve obtient la place.
import { db, check, PG_UNIQUE } from "./supabase";
import { getCatalog } from "./business";
import { getAvailability } from "./planning";
import { todayISO } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import type { Business, WaitlistEntry } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT = "*, customer:customers(id, name, phone)";

export async function joinWaitlist(input: {
  business: Business;
  serviceId: string;
  staffId: string | null;
  dateISO: string;
  name: string;
  phone: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { business } = input;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === input.serviceId && s.active);
  if (!service) return { ok: false, error: "Prestation inconnue." };
  if (input.dateISO < todayISO(business.timezone)) return { ok: false, error: "Cette date est passée." };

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

  const { data, error } = await db()
    .from("waitlist")
    .insert({
      business_id: business.id,
      customer_id: customer.id,
      service_id: service.id,
      staff_id: input.staffId,
      desired_date: input.dateISO,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === PG_UNIQUE) {
      return { ok: false, error: "Vous êtes déjà sur la liste d'attente pour ce jour et cette prestation." };
    }
    throw new Error(`Erreur liste d'attente : ${error.message}`);
  }

  await sendSms({
    businessId: business.id,
    to: customer.phone,
    toName: customer.name,
    kind: "waitlist_joined",
    waitlistId: data.id,
    body: smsTemplates.waitlistJoined({ business, dateISO: input.dateISO, serviceName: service.name }),
  });
  return { ok: true };
}

// À appeler dès qu'une place se libère ce jour-là (annulation, déplacement,
// suppression d'un blocage). Renvoie le nombre de personnes prévenues.
export async function notifyWaitlist(business: Business, dateISO: string): Promise<number> {
  if (dateISO < todayISO(business.timezone)) return 0;

  const entries = check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .eq("desired_date", dateISO)
      .in("status", ["waiting", "offered"])
      .order("created_at"),
    "liste d'attente",
  ) as WaitlistEntry[];

  const catalog = await getCatalog(business.id);
  let notified = 0;

  for (const entry of entries) {
    const service = catalog.services.find((s) => s.id === entry.service_id);
    if (!service) continue;
    const { days } = await getAvailability({
      business,
      serviceId: entry.service_id,
      fromISO: dateISO,
      days: 1,
      staffId: entry.staff_id,
    });
    if (!days[0] || days[0].slots.length === 0) continue; // la place libérée ne convient pas

    check(
      await db()
        .from("waitlist")
        .update({ status: "offered", offered_at: new Date().toISOString() })
        .eq("id", entry.id),
      "liste d'attente",
    );
    await sendSms({
      businessId: business.id,
      to: entry.customer.phone,
      toName: entry.customer.name,
      kind: "waitlist_offer",
      waitlistId: entry.id,
      body: smsTemplates.waitlistOffer({
        business,
        dateISO,
        serviceName: service.name,
        token: entry.public_token,
      }),
    });
    notified++;
  }
  return notified;
}

export async function getWaitlistByToken(business: Business, token: string) {
  if (!UUID.test(token)) return null;
  const row = check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .eq("public_token", token)
      .maybeSingle(),
    "liste d'attente",
  );
  return (row as WaitlistEntry | null) ?? null;
}

export async function listWaitlist(business: Business, fromISO: string) {
  return check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .gte("desired_date", fromISO)
      .order("desired_date")
      .order("created_at"),
    "liste d'attente",
  ) as WaitlistEntry[];
}

export async function setWaitlistStatus(
  id: string,
  status: WaitlistEntry["status"],
  appointmentId?: string,
) {
  check(
    await db()
      .from("waitlist")
      .update({ status, ...(appointmentId ? { appointment_id: appointmentId } : {}) })
      .eq("id", id),
    "liste d'attente",
  );
}
