// Adresse appelée automatiquement par une tâche planifiée (Vercel Cron)
// pour envoyer les rappels. Protégée par CRON_SECRET.
//   /api/cron/rappels?type=veille  -> rappels pour les RDV de demain
//   /api/cron/rappels?type=jour    -> rappels pour les RDV d'aujourd'hui
import { NextResponse, type NextRequest } from "next/server";
import { getBusiness } from "@/lib/business";
import { sendReminders } from "@/lib/reminders";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  const secret = env.cronSecret;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const type = request.nextUrl.searchParams.get("type");
  const mode = type === "veille" || type === "jour" ? type : "dus";
  const result = await sendReminders(await getBusiness(), mode);
  return NextResponse.json({ ok: true, mode, ...result });
}
