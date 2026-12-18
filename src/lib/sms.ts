// Envoi des SMS.
// En mode "simulation" (le seul actif dans cette démo), AUCUN SMS ne part :
// le message est enregistré dans la table "messages" (visible dans
// Espace pro > Boîte SMS) et affiché dans le terminal.
import { db, PG_UNIQUE } from "./supabase";
import { env } from "./env";
import type { MessageKind } from "./types";

export type SmsInput = {
  businessId: string;
  to: string; // format international
  toName?: string;
  body: string;
  kind: MessageKind;
  appointmentId?: string;
  waitlistId?: string;
  forStartsAt?: string; // pour les rappels : heure du RDV visé
};

export type SmsResult = { sent: boolean; duplicate?: boolean; error?: string };

export async function sendSms(input: SmsInput): Promise<SmsResult> {
  if (env.smsMode !== "simulation") {
    // Branchement d'un vrai fournisseur (Brevo, Twilio, OVH...) : plus tard,
    // et uniquement après accord, car c'est un service payant.
    console.warn(`SMS_MODE="${env.smsMode}" n'est pas géré : SMS simulé à la place.`);
  }

  const { error } = await db().from("messages").insert({
    business_id: input.businessId,
    appointment_id: input.appointmentId ?? null,
    waitlist_id: input.waitlistId ?? null,
    kind: input.kind,
    to_phone: input.to,
    to_name: input.toName ?? null,
    body: input.body,
    status: "simulated",
    for_starts_at: input.forStartsAt ?? null,
  });

  if (error) {
    if (error.code === PG_UNIQUE) return { sent: false, duplicate: true }; // rappel déjà envoyé
    console.error("Erreur d'enregistrement du SMS :", error.message);
    return { sent: false, error: error.message };
  }

  console.log(
    `\n┌── SMS SIMULÉ (${input.kind}) ──────────────\n` +
      `│ À : ${input.toName ?? ""} ${input.to}\n` +
      `│ ${input.body}\n` +
      `└──────────────────────────────────────────\n`,
  );
  return { sent: true };
}
