// Page reçue par SMS quand une place se libère : la personne en liste
// d'attente voit les horaires libres et réserve en un clic.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBusiness, getCatalog } from "@/lib/business";
import { getWaitlistByToken } from "@/lib/waitlist";
import { getAvailability } from "@/lib/planning";
import { capitalize, dayStart, fmtDayLong, todayISO } from "@/lib/dates";
import { fmtDuration, fmtPrice } from "@/lib/format";
import { DemoBanner, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { bookFromWaitlist, leaveWaitlist } from "./actions";

export default async function AttentePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry) notFound();

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === entry.service_id);
  const staff = catalog.staff.find((s) => s.id === entry.staff_id);
  const dayLabel = capitalize(fmtDayLong(dayStart(entry.desired_date, business.timezone)));
  const expired = entry.desired_date < todayISO(business.timezone);
  const active = !expired && (entry.status === "waiting" || entry.status === "offered");

  const slots = active
    ? (
        await getAvailability({
          business,
          serviceId: entry.service_id,
          staffId: entry.staff_id,
          fromISO: entry.desired_date,
          days: 1,
        })
      ).days[0]?.slots ?? []
    : [];

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-lg px-4 py-10">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>
        <h1 className="mb-1 mt-4 text-2xl font-bold">Liste d&apos;attente</h1>
        <p className="mb-6 text-sm text-stone-600">
          {entry.customer.name} · {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)},{" "}
          {fmtPrice(service?.price_cents ?? 0)}) · {dayLabel}
          {staff && ` · avec ${staff.name}`}
        </p>

        <Flash error={param(sp.erreur)} />

        {entry.status === "booked" && (
          <p className="rounded-lg bg-emerald-50 p-4 text-emerald-800">Vous avez réservé une place grâce à la liste d&apos;attente.</p>
        )}
        {entry.status === "cancelled" && (
          <p className="rounded-lg bg-stone-100 p-4 text-stone-700">Vous n&apos;êtes plus sur la liste d&apos;attente.</p>
        )}
        {expired && entry.status !== "booked" && entry.status !== "cancelled" && (
          <p className="rounded-lg bg-stone-100 p-4 text-stone-700">Cette date est passée.</p>
        )}

        {active && slots.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="mb-3 font-semibold text-emerald-900">Bonne nouvelle, une place est libre ! Premier arrivé, premier servi :</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((s) => (
                <form key={s.time} action={bookFromWaitlist}>
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="time" value={s.time} />
                  <SubmitButton className="w-full border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100">
                    {s.time.replace(":", "h")}
                  </SubmitButton>
                </form>
              ))}
            </div>
          </div>
        )}
        {active && slots.length === 0 && (
          <p className="rounded-lg bg-amber-50 p-4 text-amber-900">
            Pour l&apos;instant, aucune place n&apos;est libre ce jour-là. Vous restez sur la liste : nous vous enverrons un
            SMS dès qu&apos;une place se libère.
          </p>
        )}

        {active && (
          <form action={leaveWaitlist} className="mt-6 text-center">
            <input type="hidden" name="token" value={token} />
            <SubmitButton className="bg-white text-stone-500 underline hover:text-stone-800">Me retirer de la liste d&apos;attente</SubmitButton>
          </form>
        )}
      </main>
    </>
  );
}
