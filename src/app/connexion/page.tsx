// Connexion à l'espace professionnel.
import Link from "next/link";
import { redirect } from "next/navigation";
import { isPro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { loginAction } from "./actions";

export default async function ConnexionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await isPro()) redirect("/pro");
  const sp = await searchParams;
  const business = await getBusiness();

  return (
    <main className="mx-auto max-w-sm px-4 py-20">
      <h1 className="text-2xl font-bold">Espace pro</h1>
      <p className="mb-6 text-sm text-stone-500">{business.name}</p>
      <Flash error={param(sp.erreur) ? "Mot de passe incorrect." : undefined} />
      <form action={loginAction} className="space-y-3">
        <label className="block text-sm">
          Mot de passe
          <input
            name="password"
            type="password"
            required
            autoFocus
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
          />
        </label>
        <SubmitButton className="w-full bg-stone-900 text-white hover:bg-black">Se connecter</SubmitButton>
      </form>
      <p className="mt-6 text-xs text-stone-400">
        Démo : le mot de passe est la valeur de PRO_PASSWORD dans le fichier .env.local.
      </p>
      <p className="mt-6 text-center text-sm">
        <Link href="/" className="text-stone-500 hover:text-stone-800">
          ← Retour au site
        </Link>
      </p>
    </main>
  );
}
