"use client";
// Petit formulaire d'inscription sur la liste d'attente.
import { useState, useTransition } from "react";
import { joinWaitlistAction } from "@/app/reserver/actions";

export function WaitlistForm({ serviceId, staffId, date }: { serviceId: string; staffId: string | null; date: string }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (message?.ok) {
    return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message.text}</p>;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await joinWaitlistAction({ serviceId, staffId, date, name, phone });
          setMessage(
            result.ok
              ? { ok: true, text: "C'est noté ! Vous recevrez un SMS dès qu'une place se libère ce jour-là." }
              : { ok: false, text: result.error },
          );
        });
      }}
      className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
    >
      <input
        required
        minLength={2}
        placeholder="Nom et prénom"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
      />
      <input
        required
        type="tel"
        placeholder="06 12 34 56 78"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-medium text-white hover:bg-stone-900 disabled:opacity-50"
      >
        {pending ? "…" : "M'inscrire"}
      </button>
      {message && !message.ok && <p className="text-sm text-red-700 sm:basis-full">{message.text}</p>}
    </form>
  );
}
