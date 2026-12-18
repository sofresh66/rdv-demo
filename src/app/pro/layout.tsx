// Cadre commun à toutes les pages de l'espace pro (vérifie la connexion).
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { ProNav } from "@/components/pro/ProNav";
import { DemoBanner } from "@/components/ui";
import { logoutAction } from "@/app/connexion/actions";

export default async function ProLayout({ children }: { children: React.ReactNode }) {
  await requirePro();
  const business = await getBusiness();
  return (
    <>
      <DemoBanner />
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-400">Espace pro</p>
            <p className="font-semibold">{business.name}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="text-stone-500 hover:text-stone-800" target="_blank">
              Voir le site ↗
            </Link>
            <form action={logoutAction}>
              <button className="rounded-lg border border-stone-300 px-3 py-1 hover:bg-stone-100">Déconnexion</button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-2">
          <ProNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
