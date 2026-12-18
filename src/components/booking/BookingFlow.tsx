"use client";
// Le parcours de réservation, étape par étape, dans le navigateur du client :
// 1. prestation  2. (employé) + jour  3. créneau  4. nom + téléphone
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DateTime } from "luxon";
import { bookAction, fetchAvailability } from "@/app/reserver/actions";
import { WaitlistForm } from "./WaitlistForm";
import type { DaySlots } from "@/lib/types";

type ServiceInfo = {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_cents: number;
};
type StaffInfo = { id: string; name: string; color: string; serviceIds: string[] };

const price = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`);
const day = (iso: string, format: string) => DateTime.fromISO(iso).setLocale("fr").toFormat(format);
const hourLabel = (hhmm: string) => hhmm.replace(":", "h");

export function BookingFlow({ services, staff }: { services: ServiceInfo[]; staff: StaffInfo[] }) {
  const router = useRouter();
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [days, setDays] = useState<DaySlots[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const possibleStaff = service ? staff.filter((s) => s.serviceIds.includes(service.id)) : [];
  const selectedDay = days?.find((d) => d.date === date) ?? null;

  // Charge les créneaux libres quand la prestation ou l'employé change
  function loadSlots(keepDate = false) {
    if (!serviceId) return;
    startLoading(async () => {
      const result = await fetchAvailability(serviceId, staffId);
      setDays(result);
      setTime(null);
      if (!keepDate || !result.some((d) => d.date === date)) {
        setDate(result.find((d) => d.slots.length > 0)?.date ?? result[0]?.date ?? null);
      }
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => loadSlots(), [serviceId, staffId]);

  function book(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !date || !time) return;
    setError(null);
    startSending(async () => {
      const result = await bookAction({ serviceId, staffId, date, time, name, phone });
      if (result.ok) {
        router.push(`/rdv/${result.token}?nouveau=1`);
      } else {
        setError(result.error);
        loadSlots(true); // le créneau a peut-être été pris : on rafraîchit
      }
    });
  }

  const morning = selectedDay?.slots.filter((s) => s.time < "12:00") ?? [];
  const afternoon = selectedDay?.slots.filter((s) => s.time >= "12:00") ?? [];

  return (
    <div className="space-y-6">
      {/* ---------- 1. Prestation ---------- */}
      <section>
        <h2 className="mb-2 font-semibold">1. Choisissez une prestation</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setServiceId(s.id);
                setStaffId(null);
                setDays(null);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                s.id === serviceId ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-stone-200 bg-white hover:border-stone-400"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="font-medium">{s.name}</span>
                <span className="font-semibold">{price(s.price_cents)}</span>
              </div>
              <p className="text-xs text-stone-500">
                {duration(s.duration_minutes)}
                {s.description && ` · ${s.description}`}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- 2. Employé + jour ---------- */}
      {service && (
        <section>
          <h2 className="mb-2 font-semibold">2. Choisissez un jour</h2>
          {possibleStaff.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-stone-500">Avec :</span>
              {[{ id: null, name: "Peu importe", color: "#78716c" }, ...possibleStaff].map((s) => (
                <button
                  key={s.id ?? "any"}
                  type="button"
                  onClick={() => setStaffId(s.id)}
                  className={`rounded-full border px-3 py-1 ${
                    staffId === s.id ? "border-stone-800 bg-stone-800 text-white" : "border-stone-300 bg-white"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {loading && !days && <p className="text-sm text-stone-500">Recherche des créneaux libres…</p>}
          {days && (
            <div className={`flex gap-2 overflow-x-auto pb-2 ${loading ? "opacity-50" : ""}`}>
              {days.map((d) => {
                const full = !d.closed && d.slots.length === 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={d.closed}
                    onClick={() => {
                      setDate(d.date);
                      setTime(null);
                    }}
                    className={`min-w-[4.5rem] shrink-0 rounded-xl border px-2 py-2 text-center text-sm transition ${
                      d.date === date
                        ? "border-brand-600 bg-brand-600 text-white"
                        : d.closed
                          ? "cursor-not-allowed border-stone-100 bg-stone-100 text-stone-400"
                          : "border-stone-200 bg-white hover:border-stone-400"
                    }`}
                  >
                    <div className="text-xs capitalize">{day(d.date, "ccc")}</div>
                    <div className="text-lg font-semibold">{day(d.date, "d")}</div>
                    <div className="text-[10px] capitalize">{day(d.date, "LLL")}</div>
                    <div className="mt-0.5 text-[10px]">{d.closed ? "Fermé" : full ? "Complet" : `${d.slots.length} dispo`}</div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---------- 3. Créneau ---------- */}
      {service && selectedDay && (
        <section>
          <h2 className="mb-2 font-semibold first-letter:uppercase">
            3. Choisissez un horaire — {day(selectedDay.date, "cccc d LLLL")}
          </h2>
          {selectedDay.slots.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="mb-3 text-sm text-amber-900">
                Plus aucune place ce jour-là pour cette prestation. Inscrivez-vous sur la liste d&apos;attente : nous vous
                prévenons par SMS si une place se libère.
              </p>
              <WaitlistForm serviceId={service.id} staffId={staffId} date={selectedDay.date} />
            </div>
          ) : (
            <>
              {[
                ["Matin", morning],
                ["Après-midi", afternoon],
              ].map(([label, list]) =>
                (list as DaySlots["slots"]).length === 0 ? null : (
                  <div key={label as string} className="mb-3">
                    <p className="mb-1 text-xs uppercase tracking-wide text-stone-500">{label as string}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {(list as DaySlots["slots"]).map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          onClick={() => setTime(s.time)}
                          className={`rounded-lg border py-2 text-sm font-medium ${
                            s.time === time ? "border-brand-600 bg-brand-600 text-white" : "border-stone-200 bg-white hover:border-brand-500"
                          }`}
                        >
                          {hourLabel(s.time)}
                        </button>
                      ))}
                    </div>
                  </div>
                ),
              )}
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-stone-500 hover:text-stone-800">
                  Aucun horaire ne vous convient ? Rejoindre la liste d&apos;attente pour ce jour
                </summary>
                <div className="mt-3 rounded-xl border border-stone-200 bg-white p-4">
                  <WaitlistForm serviceId={service.id} staffId={staffId} date={selectedDay.date} />
                </div>
              </details>
            </>
          )}
        </section>
      )}

      {/* ---------- 4. Coordonnées ---------- */}
      {service && selectedDay && time && (
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="mb-1 font-semibold">4. Vos coordonnées</h2>
          <p className="mb-4 text-sm text-stone-600">
            <span className="first-letter:uppercase">{day(selectedDay.date, "cccc d LLLL")}</span> à {hourLabel(time)} —{" "}
            {service.name} ({duration(service.duration_minutes)}, {price(service.price_cents)})
          </p>
          <form onSubmit={book} className="space-y-3">
            <label className="block text-sm">
              Nom et prénom
              <input
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              Téléphone mobile (pour la confirmation et les rappels par SMS)
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                placeholder="06 12 34 56 78"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </label>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-lg bg-brand-600 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {sending ? "Réservation en cours…" : "Confirmer le rendez-vous"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
