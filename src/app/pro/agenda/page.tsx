// Agenda du professionnel : vue jour (une colonne par employé) et vue semaine.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog, type Catalog } from "@/lib/business";
import { loadAppointments, loadTimeOff } from "@/lib/planning";
import { openIntervals, workIntervals } from "@/lib/availability";
import { addDays, capitalize, dayStart, fmtDayLong, fmtTime, isDayISO, todayISO, toLocal, weekStart } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Flash, param } from "@/components/ui";
import type { AppointmentFull, Business, TimeOff } from "@/lib/types";

const PX_PER_MIN = 1.3; // hauteur d'une minute dans la vue jour

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const today = todayISO(business.timezone);
  const date = isDayISO(param(sp.date)) ? param(sp.date)! : today;
  const view = param(sp.vue) === "semaine" ? "semaine" : "jour";

  const from = view === "semaine" ? weekStart(date) : date;
  const days = view === "semaine" ? 7 : 1;
  const to = addDays(from, days);
  const [appointments, timeOff] = await Promise.all([
    loadAppointments(business, from, to),
    loadTimeOff(business, from, to),
  ]);

  const step = view === "semaine" ? 7 : 1;
  const link = (d: string, v = view) => `/pro/agenda?date=${d}&vue=${v}`;
  const title =
    view === "semaine"
      ? `Semaine du ${dayStart(from, business.timezone).toFormat("d LLLL")} au ${dayStart(addDays(from, 6), business.timezone).toFormat("d LLLL yyyy")}`
      : capitalize(fmtDayLong(dayStart(date, business.timezone))) + dayStart(date, business.timezone).toFormat(" yyyy");

  return (
    <div className="space-y-4">
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={link(addDays(date, -step))} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            ←
          </Link>
          <Link href={link(today)} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            Aujourd&apos;hui
          </Link>
          <Link href={link(addDays(date, step))} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            →
          </Link>
          <form action="/pro/agenda" className="flex gap-1">
            <input type="hidden" name="vue" value={view} />
            <input type="date" name="date" defaultValue={date} className="rounded-lg border border-stone-300 px-2 py-1" />
            <button className="rounded-lg border border-stone-300 bg-white px-2 py-1 hover:bg-stone-100">Aller</button>
          </form>
          <div className="flex rounded-lg bg-stone-200 p-1">
            {(["jour", "semaine"] as const).map((v) => (
              <Link key={v} href={link(date, v)} className={`rounded-md px-3 py-1 ${v === view ? "bg-white font-medium shadow-sm" : "text-stone-600"}`}>
                {capitalize(v)}
              </Link>
            ))}
          </div>
          <Link
            href={`/pro/indisponibilites?date=${date}`}
            className="rounded-lg bg-stone-900 px-3 py-1.5 text-white hover:bg-black"
          >
            Bloquer un créneau
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-stone-600">
        {catalog.staff
          .filter((s) => s.active)
          .map((s) => (
            <span key={s.id} className="flex items-center gap-1">
              <span className="h-3 w-3 rounded" style={{ background: s.color }} /> {s.name}
            </span>
          ))}
        <span className="flex items-center gap-1">
          <span className="h-3 w-3 rounded bg-stone-300" /> Fermé / bloqué
        </span>
      </div>

      {view === "jour" ? (
        <DayView business={business} catalog={catalog} date={date} appointments={appointments} timeOff={timeOff} />
      ) : (
        <WeekView business={business} catalog={catalog} from={from} appointments={appointments} timeOff={timeOff} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Vue jour : une colonne par employé, les RDV placés selon l'heure
// ------------------------------------------------------------------
function DayView({
  business, catalog, date, appointments, timeOff,
}: { business: Business; catalog: Catalog; date: string; appointments: AppointmentFull[]; timeOff: TimeOff[] }) {
  const zone = business.timezone;
  const staff = catalog.staff.filter((s) => s.active);
  const midnight = dayStart(date, zone);

  // Plage horaire affichée : des premiers horaires d'ouverture aux derniers
  const allWork = staff.flatMap((s) => workIntervals(catalog.hours, s.id, date, zone));
  const minutesOf = (ms: number) => (ms - midnight.toMillis()) / 60000;
  const startMin = allWork.length ? Math.floor(Math.min(...allWork.map((w) => minutesOf(w.start))) / 60) * 60 : 9 * 60;
  const endMin = allWork.length ? Math.ceil(Math.max(...allWork.map((w) => minutesOf(w.end))) / 60) * 60 : 19 * 60;
  const height = (endMin - startMin) * PX_PER_MIN;
  const top = (ms: number) => (minutesOf(ms) - startMin) * PX_PER_MIN;
  const hours = Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => startMin / 60 + i);

  const active = appointments.filter((a) => a.status !== "cancelled");
  const cancelled = appointments.filter((a) => a.status === "cancelled");
  const salonOff = timeOff.filter((t) => t.staff_id === null);

  if (allWork.length === 0) {
    return <p className="rounded-xl border border-stone-200 bg-white p-8 text-center text-stone-500">Personne ne travaille ce jour-là (salon fermé).</p>;
  }

  return (
    <div className="space-y-4">
      {salonOff.length > 0 && (
        <p className="rounded-lg bg-stone-200 px-3 py-2 text-sm text-stone-700">
          Fermeture : {salonOff.map((t) => t.reason || "sans motif").join(", ")}
        </p>
      )}
      <div className="flex overflow-x-auto rounded-xl border border-stone-200 bg-white">
        {/* Colonne des heures */}
        <div className="relative w-14 shrink-0 border-r border-stone-200" style={{ height: height + 44 }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-stone-400" style={{ top: 32 + (h * 60 - startMin) * PX_PER_MIN }}>
              {h}h
            </span>
          ))}
        </div>

        {staff.map((s) => {
          const open = openIntervals({ staffId: s.id, dateISO: date, zone, hours: catalog.hours, timeOff });
          const offs = timeOff.filter((t) => t.staff_id === s.id);
          const mine = active.filter((a) => a.staff_id === s.id);
          return (
            <div key={s.id} className="min-w-48 flex-1 border-r border-stone-100 last:border-r-0">
              <div className="flex h-8 items-center justify-center gap-1 border-b border-stone-200 text-sm font-medium">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.name}
                <span className="text-xs font-normal text-stone-400">({mine.length})</span>
              </div>
              <div className="relative mb-3 bg-stone-200" style={{ height }}>
                {/* Heures d'ouverture en blanc (le gris = fermé) */}
                {open.map((o) => (
                  <div key={o.start} className="absolute inset-x-0 bg-white" style={{ top: top(o.start), height: (o.end - o.start) / 60000 * PX_PER_MIN }} />
                ))}
                {/* Lignes des heures */}
                {hours.map((h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-stone-100" style={{ top: (h * 60 - startMin) * PX_PER_MIN }} />
                ))}
                {/* Créneaux bloqués de cet employé */}
                {offs.map((t) => (
                  <div
                    key={t.id}
                    className="absolute inset-x-1 overflow-hidden rounded bg-stone-300/80 px-2 py-1 text-xs text-stone-700"
                    style={{
                      top: Math.max(0, top(Date.parse(t.starts_at))),
                      height: Math.max(16, Math.min(height, top(Date.parse(t.ends_at))) - Math.max(0, top(Date.parse(t.starts_at)))),
                    }}
                  >
                    Bloqué{t.reason ? ` · ${t.reason}` : ""}
                  </div>
                ))}
                {/* Rendez-vous */}
                {mine.map((a) => {
                  const service = catalog.services.find((x) => x.id === a.service_id);
                  const start = Date.parse(a.starts_at);
                  const h = ((Date.parse(a.ends_at) - start) / 60000) * PX_PER_MIN;
                  return (
                    <Link
                      key={a.id}
                      href={`/pro/rdv/${a.id}`}
                      className={`absolute inset-x-1 overflow-hidden rounded-md border-l-4 px-2 py-0.5 text-xs leading-tight shadow-sm hover:z-10 hover:shadow-md ${
                        a.status === "no_show" ? "bg-red-50 line-through" : a.status === "completed" ? "bg-emerald-50" : "bg-sky-50"
                      }`}
                      style={{ top: top(start), height: h - 2, borderColor: s.color }}
                      title={`${a.customer.name} · ${service?.name} · ${fmtPhone(a.customer.phone)}`}
                    >
                      <span className="font-semibold">{fmtTime(toLocal(a.starts_at, zone))}</span> {a.customer.name}
                      {h > 30 && <span className="block text-stone-500">{service?.name}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {cancelled.length > 0 && (
        <div className="text-sm text-stone-500">
          <p className="mb-1 font-medium">Annulés ce jour-là :</p>
          <ul className="space-y-0.5">
            {cancelled.map((a) => (
              <li key={a.id}>
                <Link href={`/pro/rdv/${a.id}`} className="hover:underline">
                  {fmtTime(toLocal(a.starts_at, zone))} · {a.customer.name} ({a.cancelled_by === "client" ? "par le client" : "par le salon"})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Vue semaine : 7 colonnes, les RDV listés par heure
// ------------------------------------------------------------------
function WeekView({
  business, catalog, from, appointments, timeOff,
}: { business: Business; catalog: Catalog; from: string; appointments: AppointmentFull[]; timeOff: TimeOff[] }) {
  const zone = business.timezone;
  const staff = catalog.staff.filter((s) => s.active);
  const today = todayISO(zone);

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
        const dayStartMs = dayStart(day, zone).toMillis();
        const dayEndMs = dayStart(addDays(day, 1), zone).toMillis();
        const openMinutes = staff.reduce(
          (sum, s) => sum + openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff }).reduce((x, o) => x + o.end - o.start, 0),
          0,
        );
        const list = appointments.filter(
          (a) => a.status !== "cancelled" && Date.parse(a.starts_at) >= dayStartMs && Date.parse(a.starts_at) < dayEndMs,
        );
        const offs = timeOff.filter((t) => Date.parse(t.starts_at) < dayEndMs && Date.parse(t.ends_at) > dayStartMs);
        return (
          <div key={day} className={`rounded-xl border bg-white ${day === today ? "border-brand-500" : "border-stone-200"}`}>
            <Link href={`/pro/agenda?date=${day}&vue=jour`} className="block border-b border-stone-100 px-2 py-2 text-center hover:bg-stone-50">
              <p className="text-xs capitalize text-stone-500">{dayStart(day, zone).toFormat("cccc")}</p>
              <p className="font-semibold">{dayStart(day, zone).toFormat("d LLL")}</p>
              <p className="text-xs text-stone-400">{openMinutes === 0 ? "Fermé" : `${list.length} RDV`}</p>
            </Link>
            <div className="space-y-1 p-1.5">
              {offs.map((t) => (
                <div key={t.id} className="rounded bg-stone-200 px-1.5 py-1 text-[11px] text-stone-700">
                  {t.staff_id ? `${catalog.staff.find((s) => s.id === t.staff_id)?.name} : ` : "Salon : "}
                  {t.reason || "bloqué"}
                </div>
              ))}
              {list.map((a) => {
                const s = catalog.staff.find((x) => x.id === a.staff_id);
                const service = catalog.services.find((x) => x.id === a.service_id);
                return (
                  <Link
                    key={a.id}
                    href={`/pro/rdv/${a.id}`}
                    className={`block rounded border-l-4 px-1.5 py-1 text-[11px] leading-tight hover:shadow ${
                      a.status === "no_show" ? "bg-red-50" : a.status === "completed" ? "bg-emerald-50" : "bg-sky-50"
                    }`}
                    style={{ borderColor: s?.color }}
                  >
                    <span className="font-semibold">{fmtTime(toLocal(a.starts_at, zone))}</span> {a.customer.name}
                    <span className="block truncate text-stone-500">{service?.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
