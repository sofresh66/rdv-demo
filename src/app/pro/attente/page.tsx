// Liste d'attente côté pro.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { listWaitlist } from "@/lib/waitlist";
import { capitalize, dayStart, fmtDayLong, todayISO, toLocal } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proCancelWaitlist, proNotifyWaitlist } from "../actions";

const STATUS = {
  waiting: { label: "En attente", cls: "bg-amber-100 text-amber-800" },
  offered: { label: "Place proposée par SMS", cls: "bg-sky-100 text-sky-800" },
  booked: { label: "A réservé", cls: "bg-emerald-100 text-emerald-800" },
  cancelled: { label: "Retiré", cls: "bg-stone-200 text-stone-600" },
};

export default async function AttenteProPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const entries = await listWaitlist(business, todayISO(zone));
  const dates = [...new Set(entries.map((e) => e.desired_date))];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Liste d&apos;attente</h1>
      <p className="text-sm text-stone-600">
        Quand un rendez-vous est annulé ou déplacé, les personnes en attente pour ce jour reçoivent automatiquement un SMS
        avec un lien pour réserver. La première qui réserve obtient la place.
      </p>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      {dates.length === 0 && (
        <Card>
          <p className="text-sm text-stone-500">Personne en liste d&apos;attente pour le moment.</p>
        </Card>
      )}

      {dates.map((date) => (
        <Card key={date}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              <Link href={`/pro/agenda?date=${date}`} className="hover:underline">
                {capitalize(fmtDayLong(dayStart(date, zone)))}
              </Link>
            </h2>
            <form action={proNotifyWaitlist}>
              <input type="hidden" name="date" value={date} />
              <SubmitButton className="border border-stone-300 bg-white text-stone-700 hover:bg-stone-100">
                Vérifier les places et prévenir
              </SubmitButton>
            </form>
          </div>
          <ul className="divide-y divide-stone-100 text-sm">
            {entries
              .filter((e) => e.desired_date === date)
              .map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="flex-1">
                    <p className="font-medium">
                      {e.customer.name} <span className="font-normal text-stone-500">· {fmtPhone(e.customer.phone)}</span>
                    </p>
                    <p className="text-stone-500">
                      {catalog.services.find((s) => s.id === e.service_id)?.name}
                      {e.staff_id ? ` · avec ${catalog.staff.find((s) => s.id === e.staff_id)?.name}` : " · peu importe qui"}
                      {" · inscrit le "}
                      {toLocal(e.created_at, zone).toFormat("dd/LL HH'h'mm")}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[e.status].cls}`}>{STATUS[e.status].label}</span>
                  <Link href={`/attente/${e.public_token}`} target="_blank" className="text-xs text-brand-600 hover:underline">
                    Lien client ↗
                  </Link>
                  {(e.status === "waiting" || e.status === "offered") && (
                    <form action={proCancelWaitlist}>
                      <input type="hidden" name="id" value={e.id} />
                      <SubmitButton className="px-2 py-1 text-xs text-stone-500 hover:text-red-700">Retirer</SubmitButton>
                    </form>
                  )}
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
