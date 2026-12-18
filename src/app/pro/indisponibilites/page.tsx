// Fermetures, congés et créneaux bloqués.
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { db, check } from "@/lib/supabase";
import { isDayISO, todayISO, toLocal } from "@/lib/dates";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { addTimeOff, deleteTimeOff } from "../actions";
import type { TimeOff } from "@/lib/types";

export default async function IndisponibilitesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const date = isDayISO(param(sp.date)) ? param(sp.date)! : todayISO(zone);

  const list = check(
    await db()
      .from("time_off")
      .select("id, staff_id, starts_at, ends_at, reason")
      .eq("business_id", business.id)
      .gt("ends_at", new Date().toISOString())
      .order("starts_at"),
    "indisponibilités",
  ) as TimeOff[];

  // Affichage lisible d'une période ("ven. 25/12 (journée)" ou "mar. 22/12 14h00 → 15h30")
  const describe = (t: TimeOff) => {
    const s = toLocal(t.starts_at, zone);
    const e = toLocal(t.ends_at, zone);
    const wholeDays = s.hour === 0 && s.minute === 0 && e.hour === 0 && e.minute === 0;
    if (wholeDays) {
      const last = e.minus({ days: 1 });
      return last.hasSame(s, "day")
        ? `${s.toFormat("cccc dd/LL/yyyy")} (journée entière)`
        : `du ${s.toFormat("ccc dd/LL/yyyy")} au ${last.toFormat("ccc dd/LL/yyyy")} inclus`;
    }
    return s.hasSame(e, "day")
      ? `${s.toFormat("cccc dd/LL/yyyy")}, ${s.toFormat("HH'h'mm")} → ${e.toFormat("HH'h'mm")}`
      : `du ${s.toFormat("ccc dd/LL HH'h'mm")} au ${e.toFormat("ccc dd/LL HH'h'mm")}`;
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Fermetures, congés et créneaux bloqués</h1>
      <p className="text-sm text-stone-600">
        Pendant ces périodes, aucun créneau n&apos;est proposé aux clients. Les horaires habituels se règlent dans le fichier
        <code className="mx-1 rounded bg-stone-200 px-1">supabase/02_salon_demo.sql</code>.
      </p>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <Card>
        <h2 className="mb-3 font-semibold">Ajouter une indisponibilité</h2>
        <form action={addTimeOff} className="grid gap-3 text-sm sm:grid-cols-2">
          <label>
            Qui ?
            <select name="staffId" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5">
              <option value="all">Tout le salon (fermeture)</option>
              {catalog.staff
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Motif (facultatif)
            <input name="reason" placeholder="Congés, formation, pause…" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            Du (jour)
            <input type="date" name="startDate" required defaultValue={date} className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            Au (jour, facultatif)
            <input type="date" name="endDate" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" name="allDay" /> Journée(s) entière(s) (pour des congés ou un jour férié)
          </label>
          <label>
            De (heure)
            <input type="time" name="startTime" defaultValue="12:00" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            À (heure)
            <input type="time" name="endTime" defaultValue="14:00" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <div className="sm:col-span-2">
            <SubmitButton>Enregistrer</SubmitButton>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">À venir ({list.length})</h2>
        {list.length === 0 ? (
          <p className="text-sm text-stone-500">Aucune indisponibilité prévue.</p>
        ) : (
          <ul className="divide-y divide-stone-100 text-sm">
            {list.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-medium first-letter:uppercase">{describe(t)}</p>
                  <p className="text-stone-500">
                    {t.staff_id ? catalog.staff.find((s) => s.id === t.staff_id)?.name : "Tout le salon"}
                    {t.reason && ` · ${t.reason}`}
                  </p>
                </div>
                <form action={deleteTimeOff}>
                  <input type="hidden" name="id" value={t.id} />
                  <SubmitButton className="border border-stone-300 bg-white text-stone-700 hover:bg-stone-100" confirm="Supprimer cette indisponibilité ?">
                    Supprimer
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
