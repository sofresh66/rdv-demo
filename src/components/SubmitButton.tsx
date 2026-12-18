"use client";
// Bouton d'envoi de formulaire qui se désactive pendant l'envoi
// (évite les doubles clics = doubles réservations).
import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  className = "",
  pendingText = "Un instant…",
  confirm,
}: {
  children: React.ReactNode;
  className?: string;
  pendingText?: string;
  confirm?: string; // message "Êtes-vous sûr ?" facultatif
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 ${
        className || "bg-brand-600 text-white hover:bg-brand-700"
      }`}
    >
      {pending ? pendingText : children}
    </button>
  );
}
