// Page du rendez-vous côté client (lien secret envoyé par SMS) :
// confirmation après réservation, détails, annulation, "je serai là".
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBusiness, getCatalog } from "@/lib/business";
import { getAppointmentByToken } from "@/lib/booking";
import { capitalize, fmtDayLongYear, fmtTime, hasStarted, toLocal } from "@/lib/dates";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { DemoBanner, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { clientCancel, clientConfirm } from "./actions";

export default async function RdvPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) notFound();

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  const staff = catalog.staff.find((s) => s.id === appt.staff_id);
  const start = toLocal(appt.starts_at, business.timezone);
  const upcoming = appt.status === "confirmed" && !hasStarted(appt.starts_at);
  const isNew = param(sp.nouveau) === "1";

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-lg px-4 py-10">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>

        <Flash
          error={param(sp.erreur)}
          ok={
            param(sp.annule) ? "Votre rendez-vous est annulé. Merci d'avoir libéré la place !"
            : param(sp.confirme) ? "Merci, votre présence est confirmée."
            : undefined
          }
        />

        {isNew && appt.status === "confirmed" && (
          <div className="mb-6 mt-4 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700">
              ✓
            </div>
            <h1 className="text-2xl font-bold">Rendez-vous confirmé !</h1>
            <p className="mt-1 text-sm text-stone-600">
              Un SMS de confirmation a été envoyé au {fmtPhone(appt.customer.phone)}. Vous recevrez un rappel la veille et le
              matin même.
            </p>
          </div>
        )}
        {!isNew && <h1 className="mb-4 mt-4 text-2xl font-bold">Votre rendez-vous</h1>}

        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <dl className="space-y-2 text-sm">
            <Row label="Date">{capitalize(fmtDayLongYear(start))}</Row>
            <Row label="Heure">{fmtTime(start)}</Row>
            <Row label="Prestation">
              {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)})
            </Row>
            <Row label="Avec">{staff?.name}</Row>
            <Row label="Prix">{fmtPrice(appt.price_cents)}</Row>
            <Row label="Nom">{appt.customer.name}</Row>
            <Row label="Adresse">{[business.address, business.city].filter(Boolean).join(", ")}</Row>
            <Row label="Statut">
              {appt.status === "cancelled" ? (
                <span className="font-medium text-red-700">Annulé</span>
              ) : appt.status === "confirmed" ? (
                <span className="font-medium text-emerald-700">
                  Confirmé{appt.client_confirmed_at ? " · présence confirmée" : ""}
                </span>
              ) : (
                <span>Passé</span>
              )}
            </Row>
          </dl>
        </div>

        {upcoming && (
          <div className="mt-6 space-y-3">
            {!appt.client_confirmed_at && (
              <form action={clientConfirm}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="w-full bg-emerald-600 text-white hover:bg-emerald-700">Je serai bien là</SubmitButton>
              </form>
            )}
            <form action={clientCancel}>
              <input type="hidden" name="token" value={token} />
              <SubmitButton
                className="w-full border border-red-300 bg-white text-red-700 hover:bg-red-50"
                confirm="Annuler ce rendez-vous ? La place sera proposée à quelqu'un d'autre."
              >
                Annuler mon rendez-vous
              </SubmitButton>
            </form>
            <p className="text-center text-xs text-stone-500">
              Un empêchement ? Annuler, même tard, permet d&apos;offrir la place à une personne en liste d&apos;attente.
            </p>
          </div>
        )}

        <p className="mt-8 text-center text-sm">
          <Link href="/reserver" className="text-brand-600 hover:underline">
            Prendre un autre rendez-vous
          </Link>
        </p>
      </main>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone-500">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
