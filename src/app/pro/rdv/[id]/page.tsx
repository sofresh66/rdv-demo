// Fiche d'un rendez-vous côté pro : détails, SMS envoyés, déplacer, annuler, pointer.
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog, staffForService } from "@/lib/business";
import { getAppointmentById } from "@/lib/booking";
import { getAvailability } from "@/lib/planning";
import { db, check } from "@/lib/supabase";
import { capitalize, fmtDayLongYear, fmtTime, hasStarted, isDayISO, todayISO, toLocal } from "@/lib/dates";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { Card, Flash, StatusBadge, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proCancel, proMove, proSetStatus } from "../../actions";
import type { Message } from "@/lib/types";

const SOURCES: Record<string, string> = {
  online: "Réservation en ligne",
  pro: "Pris par le salon",
  waitlist: "Liste d'attente",
  demo: "Démo",
};
const KINDS: Record<string, string> = {
  confirmation: "Confirmation",
  reminder_day_before: "Rappel veille",
  reminder_same_day: "Rappel jour J",
  rescheduled: "Déplacement",
  cancelled: "Annulation",
};

export default async function RdvProPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const { id } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const appt = await getAppointmentById(business, id);
  if (!appt) notFound();

  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  const staff = catalog.staff.find((s) => s.id === appt.staff_id);
  const start = toLocal(appt.starts_at, zone);
  const isFuture = !hasStarted(appt.starts_at);
  const canMove = appt.status === "confirmed" && isFuture;

  const messages = check(
    await db().from("messages").select("*").eq("appointment_id", appt.id).order("sent_at"),
    "messages",
  ) as Message[];

  // Déplacement : créneaux libres du jour choisi
  const moveDate = param(sp.date);
  const moveStaff = param(sp.staff) ?? appt.staff_id;
  const possibleStaff = service ? staffForService(catalog, service.id) : [];
  const moveSlots =
    canMove && isDayISO(moveDate)
      ? ((
          await getAvailability({
            business,
            serviceId: appt.service_id,
            fromISO: moveDate,
            days: 1,
            staffId: moveStaff,
            excludeAppointmentId: appt.id,
            ignoreNotice: true,
          })
        ).days[0]?.slots ?? [])
      : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/pro/agenda?date=${start.toISODate()}`} className="text-sm text-stone-500 hover:text-stone-800">
        ← Agenda du {start.toFormat("d LLLL")}
      </Link>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">
            {capitalize(fmtDayLongYear(start))} à {fmtTime(start)}
          </h1>
          <StatusBadge status={appt.status} />
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Item label="Client">{appt.customer.name}</Item>
          <Item label="Téléphone">
            <a href={`tel:${appt.customer.phone}`} className="text-brand-600 hover:underline">
              {fmtPhone(appt.customer.phone)}
            </a>
          </Item>
          <Item label="Prestation">
            {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)})
          </Item>
          <Item label="Avec">{staff?.name}</Item>
          <Item label="Prix">{fmtPrice(appt.price_cents)}</Item>
          <Item label="Origine">{SOURCES[appt.source] ?? appt.source}</Item>
          <Item label="Réservé le">{toLocal(appt.created_at, zone).toFormat("dd/LL/yyyy 'à' HH'h'mm")}</Item>
          <Item label="Présence confirmée par le client">
            {appt.client_confirmed_at ? `Oui (${toLocal(appt.client_confirmed_at, zone).toFormat("dd/LL HH'h'mm")})` : "Non"}
          </Item>
          {appt.cancelled_at && (
            <Item label="Annulé">
              le {toLocal(appt.cancelled_at, zone).toFormat("dd/LL 'à' HH'h'mm")} par {appt.cancelled_by === "client" ? "le client" : "le salon"}
            </Item>
          )}
        </dl>
      </Card>

      {/* Pointage : venu / absent */}
      {appt.status !== "cancelled" && !isFuture && (
        <Card>
          <h2 className="mb-2 font-semibold">Pointage</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["completed", "Le client est venu", "bg-emerald-600 text-white hover:bg-emerald-700"],
                ["no_show", "Absent (no-show)", "bg-red-600 text-white hover:bg-red-700"],
                ["confirmed", "Remettre à « confirmé »", "border border-stone-300 bg-white hover:bg-stone-100"],
              ] as const
            )
              .filter(([st]) => st !== appt.status)
              .map(([st, label, cls]) => (
                <form key={st} action={proSetStatus}>
                  <input type="hidden" name="id" value={appt.id} />
                  <input type="hidden" name="status" value={st} />
                  <SubmitButton className={cls}>{label}</SubmitButton>
                </form>
              ))}
          </div>
        </Card>
      )}

      {/* Déplacer */}
      {canMove && (
        <Card>
          <h2 className="mb-2 font-semibold">Déplacer le rendez-vous</h2>
          <form className="flex flex-wrap items-end gap-2 text-sm">
            <label>
              Nouveau jour
              <input
                type="date"
                name="date"
                required
                min={todayISO(zone)}
                defaultValue={moveDate ?? start.toISODate()!}
                className="mt-1 block rounded-lg border border-stone-300 px-2 py-1.5"
              />
            </label>
            <label>
              Avec
              <select name="staff" defaultValue={moveStaff} className="mt-1 block rounded-lg border border-stone-300 px-2 py-1.5">
                {possibleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">Voir les horaires libres</button>
          </form>

          {moveSlots && (
            <div className="mt-4">
              {moveSlots.length === 0 ? (
                <p className="text-sm text-stone-500">Aucun horaire libre ce jour-là pour cette prestation.</p>
              ) : (
                <>
                  <p className="mb-2 text-sm text-stone-600">Cliquez sur le nouvel horaire (le client sera prévenu par SMS) :</p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {moveSlots.map((s) => (
                      <form key={s.time} action={proMove}>
                        <input type="hidden" name="id" value={appt.id} />
                        <input type="hidden" name="date" value={moveDate} />
                        <input type="hidden" name="time" value={s.time} />
                        <input type="hidden" name="staffId" value={moveStaff} />
                        <SubmitButton className="w-full border border-stone-300 bg-white px-1 hover:border-brand-500">
                          {s.time.replace(":", "h")}
                        </SubmitButton>
                      </form>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Annuler */}
      {canMove && (
        <Card>
          <h2 className="mb-1 font-semibold">Annuler le rendez-vous</h2>
          <p className="mb-3 text-sm text-stone-500">
            Le client reçoit un SMS d&apos;annulation, et les personnes en liste d&apos;attente ce jour-là sont prévenues.
          </p>
          <form action={proCancel}>
            <input type="hidden" name="id" value={appt.id} />
            <SubmitButton className="bg-red-600 text-white hover:bg-red-700" confirm="Annuler ce rendez-vous ?">
              Annuler le rendez-vous
            </SubmitButton>
          </form>
        </Card>
      )}

      {/* SMS */}
      <Card>
        <h2 className="mb-2 font-semibold">SMS envoyés à ce client pour ce RDV (simulés)</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-stone-500">Aucun.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {messages.map((m) => (
              <li key={m.id} className="rounded-lg bg-stone-50 p-2">
                <p className="text-xs text-stone-500">
                  {KINDS[m.kind] ?? m.kind} · {toLocal(m.sent_at, zone).toFormat("dd/LL 'à' HH'h'mm")}
                </p>
                <p>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
