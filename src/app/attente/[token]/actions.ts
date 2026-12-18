"use server";
// Actions de la page "une place s'est libérée" (lien reçu par SMS).
import { redirect } from "next/navigation";
import { getBusiness } from "@/lib/business";
import { createBooking } from "@/lib/booking";
import { getWaitlistByToken, setWaitlistStatus } from "@/lib/waitlist";
import { isTimeHHMM } from "@/lib/dates";

export async function bookFromWaitlist(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const time = String(formData.get("time") ?? "");
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry || !isTimeHHMM(time)) redirect("/");
  if (entry.status === "booked" || entry.status === "cancelled") redirect(`/attente/${token}`);

  const result = await createBooking({
    business,
    serviceId: entry.service_id,
    staffId: entry.staff_id,
    dateISO: entry.desired_date,
    time,
    name: entry.customer.name,
    phone: entry.customer.phone,
    source: "waitlist",
  });
  if (!result.ok) redirect(`/attente/${token}?erreur=${encodeURIComponent(result.error)}`);

  await setWaitlistStatus(entry.id, "booked", result.appointmentId);
  redirect(`/rdv/${result.token}?nouveau=1`);
}

export async function leaveWaitlist(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry) redirect("/");
  if (entry.status === "waiting" || entry.status === "offered") await setWaitlistStatus(entry.id, "cancelled");
  redirect(`/attente/${token}`);
}
