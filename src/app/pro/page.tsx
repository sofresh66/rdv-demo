// Tableau de bord du professionnel.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { countWaiting, getStats, type Period } from "@/lib/stats";
import { loadAppointments } from "@/lib/planning";
import { addDays, capitalize, dayStart, fmtDayLong, fmtTime, hasStarted, todayISO, toLocal } from "@/lib/dates";
import { fmtPrice } from "@/lib/format";
import { Card, Flash, StatusBadge, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proSetStatus } from "./actions";

const PERIODS: { key: Period; label: string }[] = [
  { key: "semaine", label: "Cette semaine" },
  { key: "mois", label: "Ce mois-ci" },
  { key: "30j", label: "30 derniers jours" },
];
const pct = (x: number) => `${Math.round(x * 100)} %`;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const period = (PERIODS.find((p) => p.key === param(sp.periode))?.key ?? "semaine") as Period;
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const today = todayISO(business.timezone);

  const [stats, waiting, todayAppts] = await Promise.all([
    getStats(business, period),
    countWaiting(business),
    loadAppointments(business, today, addDays(today, 1)),
  ]);
  const todayList = todayAppts.filter((a) => a.status !== "cancelled");

  return (
    <div className="space-y-6">
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tableau de bord</h1>
          <p className="text-sm text-stone-500">{capitalize(fmtDayLong(dayStart(today, business.timezone)))}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-stone-200 p-1 text-sm">
          {PERIODS.map((p) => (
            <Link
              key={p.key}
              href={`/pro?periode=${p.key}`}
              className={`rounded-md px-3 py-1 ${p.key === period ? "bg-white font-medium shadow-sm" : "text-stone-600"}`}
            >
              {p.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ---------- Chiffres clés ---------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Rendez-vous" value={String(stats.appointments)} hint={stats.label} />
        <Tile label="Taux de remplissage" value={pct(stats.fillRate)} hint="temps réservé / temps d'ouverture" />
        <Tile
          label="No-shows"
          value={String(stats.noShows)}
          hint={`${pct(stats.noShowRate)} des RDV passés · ${fmtPrice(stats.revenueLostNoShow)} perdus`}
        />
        <Tile
          label="CA estimé (réservé)"
          value={fmtPrice(stats.revenueBooked)}
          hint={`dont ${fmtPrice(stats.revenueDone)} déjà réalisé`}
        />
        <Tile label="Rappels SMS envoyés" value={String(stats.remindersSent)} hint="veille + jour même (simulés)" />
        <Tile
          label="Places libérées à temps"
          value={String(stats.clientCancellations)}
          hint="annulations par le client via le lien SMS"
        />
        <Tile label="Places réattribuées" value={String(stats.waitlistRebooked)} hint="grâce à la liste d'attente" />
        <Tile label="En liste d'attente" value={String(waiting)} hint="personnes à prévenir" href="/pro/attente" />
      </div>

      {/* ---------- Remplissage par jour ---------- */}
      <Card>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-semibold">Remplissage par jour</h2>
          <span className="text-xs text-stone-500">{stats.label} · survolez une barre pour le détail</span>
        </div>
        <div className="flex h-40 items-end gap-[2px] border-b border-stone-300">
          {stats.perDay.map((d) => {
            const rate = d.open > 0 ? d.booked / d.open : 0;
            const label = capitalize(fmtDayLong(dayStart(d.date, business.timezone)));
            return (
              <div key={d.date} className="group relative flex h-full flex-1 items-end justify-center">
                {d.open > 0 ? (
                  <div
                    className="w-full max-w-8 rounded-t bg-brand-500/90 group-hover:bg-brand-700"
                    style={{ height: `${Math.max(2, Math.min(100, rate * 100))}%` }}
                  />
                ) : (
                  <div className="h-0.5 w-full max-w-8 bg-stone-200" />
                )}
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-xs text-white group-hover:block">
                  {label} : {d.open > 0 ? `${d.count} RDV · ${pct(rate)} rempli` : "fermé"}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex gap-[2px] text-[10px] text-stone-500">
          {stats.perDay.map((d) => (
            <span key={d.date} className="flex-1 text-center">
              {stats.perDay.length <= 7 ? capitalize(dayStart(d.date, business.timezone).toFormat("ccc d")) : d.date.slice(8)}
            </span>
          ))}
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-stone-500">Voir le tableau détaillé</summary>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-stone-500">
              <tr>
                <th className="py-1">Jour</th>
                <th>RDV</th>
                <th>Heures réservées</th>
                <th>Heures d&apos;ouverture</th>
                <th>Remplissage</th>
              </tr>
            </thead>
            <tbody>
              {stats.perDay.map((d) => (
                <tr key={d.date} className="border-t border-stone-100">
                  <td className="py-1">{capitalize(fmtDayLong(dayStart(d.date, business.timezone)))}</td>
                  <td>{d.count}</td>
                  <td>{(d.booked / 60).toFixed(1)} h</td>
                  <td>{(d.open / 60).toFixed(1)} h</td>
                  <td>{d.open > 0 ? pct(d.booked / d.open) : "fermé"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>

      {/* ---------- Rendez-vous du jour ---------- */}
      <Card>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-semibold">Rendez-vous du jour ({todayList.length})</h2>
          <Link href={`/pro/agenda?date=${today}`} className="text-sm text-brand-600 hover:underline">
            Ouvrir l&apos;agenda →
          </Link>
        </div>
        {stats.toCheck > 0 && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {stats.toCheck} rendez-vous passé(s) sur la période à pointer (venu ou absent) pour des statistiques justes.
          </p>
        )}
        {todayList.length === 0 ? (
          <p className="text-sm text-stone-500">Aucun rendez-vous aujourd&apos;hui.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {todayList.map((a) => {
              const service = catalog.services.find((s) => s.id === a.service_id);
              const staff = catalog.staff.find((s) => s.id === a.staff_id);
              const started = hasStarted(a.starts_at);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-14 font-semibold">{fmtTime(toLocal(a.starts_at, business.timezone))}</span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: staff?.color }} title={staff?.name} />
                  <Link href={`/pro/rdv/${a.id}`} className="flex-1 hover:underline">
                    <span className="font-medium">{a.customer.name}</span>
                    <span className="text-stone-500"> · {service?.name} · {staff?.name}</span>
                  </Link>
                  <StatusBadge status={a.status} />
                  {started && a.status === "confirmed" && (
                    <span className="flex gap-1">
                      {(["completed", "no_show"] as const).map((st) => (
                        <form key={st} action={proSetStatus}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="status" value={st} />
                          <input type="hidden" name="back" value={`/pro?periode=${period}`} />
                          <SubmitButton
                            className={`px-2 py-1 text-xs ${st === "completed" ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-red-600 text-white hover:bg-red-700"}`}
                          >
                            {st === "completed" ? "Venu" : "Absent"}
                          </SubmitButton>
                        </form>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Tile({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const content = (
    <div className="h-full rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}
