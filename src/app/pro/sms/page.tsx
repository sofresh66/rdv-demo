// Boîte d'envoi simulée : tous les SMS qui seraient partis.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { db, check } from "@/lib/supabase";
import { toLocal } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Card, param } from "@/components/ui";
import type { Message } from "@/lib/types";

const KINDS: Record<string, { label: string; cls: string }> = {
  confirmation: { label: "Confirmation", cls: "bg-emerald-100 text-emerald-800" },
  reminder_day_before: { label: "Rappel veille", cls: "bg-sky-100 text-sky-800" },
  reminder_same_day: { label: "Rappel jour J", cls: "bg-sky-100 text-sky-800" },
  rescheduled: { label: "Déplacement", cls: "bg-violet-100 text-violet-800" },
  cancelled: { label: "Annulation", cls: "bg-red-100 text-red-800" },
  waitlist_joined: { label: "Liste d'attente", cls: "bg-amber-100 text-amber-800" },
  waitlist_offer: { label: "Place libérée", cls: "bg-amber-200 text-amber-900" },
};

// Rend les liens des SMS cliquables
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+)/g).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" className="break-all text-sky-700 underline">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export default async function SmsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const kind = param(sp.type);
  const business = await getBusiness();

  let query = db().from("messages").select("*").eq("business_id", business.id).order("sent_at", { ascending: false }).limit(100);
  if (kind && KINDS[kind]) query = query.eq("kind", kind);
  const messages = check(await query, "messages") as Message[];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Boîte SMS (simulation)</h1>
      <p className="text-sm text-stone-600">
        Aucun SMS n&apos;est réellement envoyé : voici exactement ce que les clients recevraient (les 100 derniers). Les liens
        sont cliquables pour tester le parcours du client.
      </p>
      <div className="flex flex-wrap gap-1 text-xs">
        <Link href="/pro/sms" className={`rounded-full px-3 py-1 ${!kind ? "bg-stone-900 text-white" : "bg-stone-200"}`}>
          Tous
        </Link>
        {Object.entries(KINDS).map(([k, v]) => (
          <Link key={k} href={`/pro/sms?type=${k}`} className={`rounded-full px-3 py-1 ${kind === k ? "bg-stone-900 text-white" : "bg-stone-200"}`}>
            {v.label}
          </Link>
        ))}
      </div>

      {messages.length === 0 && (
        <Card>
          <p className="text-sm text-stone-500">Aucun SMS pour l&apos;instant. Faites une réservation sur le site pour en voir un.</p>
        </Card>
      )}

      <ul className="space-y-3">
        {messages.map((m) => (
          <li key={m.id} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span className={`rounded-full px-2 py-0.5 font-medium ${KINDS[m.kind]?.cls}`}>{KINDS[m.kind]?.label ?? m.kind}</span>
              <span>
                À <b className="text-stone-700">{m.to_name}</b> · {fmtPhone(m.to_phone)}
              </span>
              <span className="ml-auto">{toLocal(m.sent_at, business.timezone).toFormat("dd/LL/yyyy HH'h'mm")}</span>
            </div>
            <p className="max-w-xl rounded-2xl rounded-tl-sm bg-stone-100 px-3 py-2 text-sm">
              <Linkified text={m.body} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
