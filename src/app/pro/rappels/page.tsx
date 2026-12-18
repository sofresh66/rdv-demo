// Rappels automatiques : ce qui est prévu, ce qui est parti, et le texte exact.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { listPlannedReminders } from "@/lib/reminders";
import { fmtTime, toLocal } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proRunReminders } from "../actions";

const STATUS = {
  sent: { label: "Envoyé", cls: "bg-emerald-100 text-emerald-800" },
  due: { label: "À envoyer maintenant", cls: "bg-amber-100 text-amber-800" },
  scheduled: { label: "Programmé", cls: "bg-sky-100 text-sky-800" },
  too_late: { label: "Non envoyé (RDV commencé)", cls: "bg-stone-200 text-stone-600" },
};

export default async function RappelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const reminders = await listPlannedReminders(business);
  const due = reminders.filter((r) => r.status === "due").length;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Rappels anti-no-show</h1>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <h2 className="mb-2 font-semibold">Comment ça marche</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
            <li>
              <b>La veille à {business.reminder_day_before_hour} h</b> : rappel avec un lien pour annuler (la place est alors
              proposée à la liste d&apos;attente).
            </li>
            <li>
              <b>Le jour même à {business.reminder_same_day_hour} h</b> : dernier rappel avec l&apos;adresse.
            </li>
            <li>En production, une tâche planifiée appelle l&apos;envoi automatiquement. Ici, en démo, utilisez les boutons.</li>
            <li>Un même rappel n&apos;est jamais envoyé deux fois. Les SMS sont simulés : voir la <Link href="/pro/sms" className="text-brand-600 hover:underline">Boîte SMS</Link>.</li>
          </ul>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Envoyer</h2>
          <div className="space-y-2">
            {(
              [
                ["dus", `Envoyer les rappels dus (${due})`, "bg-brand-600 text-white hover:bg-brand-700"],
                ["veille", "Forcer : rappels pour demain", "border border-stone-300 bg-white hover:bg-stone-100"],
                ["jour", "Forcer : rappels pour aujourd'hui", "border border-stone-300 bg-white hover:bg-stone-100"],
              ] as const
            ).map(([mode, label, cls]) => (
              <form key={mode} action={proRunReminders}>
                <input type="hidden" name="mode" value={mode} />
                <SubmitButton className={`w-full ${cls}`}>{label}</SubmitButton>
              </form>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Rappels pour les rendez-vous d&apos;aujourd&apos;hui et de demain ({reminders.length})</h2>
        {reminders.length === 0 ? (
          <p className="text-sm text-stone-500">
            Aucun rendez-vous confirmé aujourd&apos;hui ni demain. Astuce : générez des données dans « Outils démo ».
          </p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {reminders.map((r) => {
              const start = toLocal(r.appointment.starts_at, zone);
              const staff = catalog.staff.find((s) => s.id === r.appointment.staff_id);
              return (
                <li key={`${r.appointment.id}-${r.kind}`} className="grid gap-2 py-3 text-sm md:grid-cols-[13rem_1fr]">
                  <div>
                    <p className="font-medium">
                      {r.kind === "reminder_day_before" ? "Rappel veille" : "Rappel jour J"} · {r.scheduledFor.toFormat("ccc dd/LL HH'h'mm")}
                    </p>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>
                      {STATUS[r.status].label}
                    </span>
                    <p className="mt-1 text-xs text-stone-500">
                      RDV {start.toFormat("ccc dd/LL")} {fmtTime(start)} · {staff?.name}
                    </p>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2">
                    <p className="text-xs text-stone-500">
                      À : {r.appointment.customer.name} ({fmtPhone(r.appointment.customer.phone)})
                      {r.sentAt && ` · envoyé le ${toLocal(r.sentAt, zone).toFormat("dd/LL 'à' HH'h'mm")}`}
                    </p>
                    <p>{r.body}</p>
                    <p className="mt-1 text-[11px] text-stone-400">{r.body.length} caractères</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
