// Page publique de réservation.
import Link from "next/link";
import { getBusiness, getCatalog } from "@/lib/business";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { DemoBanner } from "@/components/ui";

export default async function ReserverPage() {
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);

  // On n'envoie au navigateur que ce qui est utile (rien de secret)
  const services = catalog.services
    .filter((s) => s.active)
    .map(({ id, name, description, duration_minutes, price_cents }) => ({
      id, name, description, duration_minutes, price_cents,
    }));
  const staff = catalog.staff
    .filter((s) => s.active)
    .map(({ id, name, color, serviceIds }) => ({ id, name, color, serviceIds }));

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-2xl px-4 py-8">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>
        <h1 className="mb-6 mt-2 text-2xl font-bold">Prendre rendez-vous</h1>
        <BookingFlow services={services} staff={staff} />
      </main>
    </>
  );
}
