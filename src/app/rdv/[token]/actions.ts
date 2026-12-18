"use server";
// Actions du client depuis le lien reçu par SMS : annuler ou confirmer sa venue.
import { redirect } from "next/navigation";
import { getBusiness } from "@/lib/business";
import { cancelAppointment, confirmPresence, getAppointmentByToken } from "@/lib/booking";

export async function clientCancel(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) redirect("/");
  const result = await cancelAppointment(business, appt, "client");
  redirect(`/rdv/${token}?${result.ok ? "annule=1" : `erreur=${encodeURIComponent(result.error)}`}`);
}

export async function clientConfirm(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) redirect("/");
  const result = await confirmPresence(appt);
  redirect(`/rdv/${token}?${result.ok ? "confirme=1" : `erreur=${encodeURIComponent(result.error)}`}`);
}
