// Outils pour préparer une démonstration.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { demoGenerate, demoReset } from "../actions";

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">Outils démo</h1>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />
      <Card>
        <h2 className="mb-1 font-semibold">Générer des données réalistes</h2>
        <p className="mb-3 text-sm text-stone-600">
          Efface les rendez-vous existants puis crée 40 clients fictifs, environ 3 semaines d&apos;historique (venus, absents,
          annulés) et 2 semaines de rendez-vous à venir, avec les SMS correspondants. Un jour est rempli à 100 % avec 2
          personnes en liste d&apos;attente : annulez un de ses rendez-vous pour voir la liste d&apos;attente en action.
        </p>
        <form action={demoGenerate}>
          <SubmitButton pendingText="Génération en cours…" confirm="Effacer les rendez-vous actuels et générer des données de démo ?">
            Générer les données de démo
          </SubmitButton>
        </form>
      </Card>
      <Card>
        <h2 className="mb-1 font-semibold">Tout effacer</h2>
        <p className="mb-3 text-sm text-stone-600">
          Supprime clients, rendez-vous, SMS et liste d&apos;attente. Le salon, ses prestations, horaires et fermetures sont
          conservés.
        </p>
        <form action={demoReset}>
          <SubmitButton className="bg-red-600 text-white hover:bg-red-700" confirm="Tout effacer ?">
            Tout effacer
          </SubmitButton>
        </form>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Scénario de démo conseillé (5 minutes)</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
          <li>
            Montrer le <Link href="/" className="text-brand-600 hover:underline">site du salon</Link> puis réserver un créneau sur
            un téléphone.
          </li>
          <li>Ouvrir la Boîte SMS : la confirmation est là, avec le lien de gestion.</li>
          <li>Aller dans Rappels : montrer le texte exact des rappels de la veille et du matin.</li>
          <li>Dans l&apos;agenda, ouvrir le jour complet et annuler un rendez-vous.</li>
          <li>Boîte SMS : les personnes en liste d&apos;attente ont reçu « une place s&apos;est libérée ». Cliquer le lien et réserver.</li>
          <li>Terminer sur le tableau de bord : remplissage, no-shows, chiffre d&apos;affaires.</li>
        </ol>
      </Card>
    </div>
  );
}
