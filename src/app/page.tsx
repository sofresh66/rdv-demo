// Page d'accueil publique du commerce.
import Link from "next/link";
import { getBusiness, getCatalog, openingHoursSummary } from "@/lib/business";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { DemoBanner } from "@/components/ui";

export default async function HomePage() {
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const services = catalog.services.filter((s) => s.active);
  const hours = openingHoursSummary(catalog);

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <header className="text-center">
          <p className="text-sm uppercase tracking-widest text-brand-600">Prise de rendez-vous en ligne</p>
          <h1 className="mt-2 text-4xl font-bold">{business.name}</h1>
          {business.tagline && <p className="mt-2 text-stone-600">{business.tagline}</p>}
          <p className="mt-1 text-sm text-stone-500">
            {[business.address, business.city].filter(Boolean).join(", ")}
            {business.phone && <> · {fmtPhone(business.phone)}</>}
          </p>
          <Link
            href="/reserver"
            className="mt-6 inline-block rounded-full bg-brand-600 px-8 py-3 font-semibold text-white shadow hover:bg-brand-700"
          >
            Prendre rendez-vous
          </Link>
        </header>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold">Prestations</h2>
            <ul className="divide-y divide-stone-100">
              {services.map((s) => (
                <li key={s.id} className="flex items-baseline justify-between gap-4 py-2">
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-stone-500">{fmtDuration(s.duration_minutes)}</p>
                  </div>
                  <p className="font-semibold">{fmtPrice(s.price_cents)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold">Horaires</h2>
            <ul className="space-y-1.5 text-sm">
              {hours.map((h) => (
                <li key={h.day} className="flex justify-between gap-4">
                  <span className="text-stone-600">{h.day}</span>
                  <span className={h.text === "Fermé" ? "text-stone-400" : "font-medium"}>{h.text}</span>
                </li>
              ))}
            </ul>
            <h2 className="mb-2 mt-6 text-lg font-semibold">L&apos;équipe</h2>
            <ul className="space-y-1 text-sm">
              {catalog.staff
                .filter((s) => s.active)
                .map((s) => (
                  <li key={s.id}>
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    <span className="font-medium">{s.name}</span>
                    {s.role_label && <span className="text-stone-500"> — {s.role_label}</span>}
                  </li>
                ))}
            </ul>
          </section>
        </div>

        <footer className="mt-12 text-center text-xs text-stone-400">
          <Link href="/pro" className="hover:text-stone-600">
            Espace professionnel
          </Link>
        </footer>
      </main>
    </>
  );
}
