// Petits éléments d'interface réutilisés sur plusieurs pages.
import type { AppointmentStatus } from "@/lib/types";

// Message vert (succès) ou rouge (erreur) passé dans l'adresse : ?ok=... ou ?erreur=...
export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <div
      role="status"
      className={`mb-4 rounded-lg border px-4 py-3 text-sm ${
        error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {error ?? ok}
    </div>
  );
}

const STATUS: Record<AppointmentStatus, { label: string; className: string }> = {
  confirmed: { label: "Confirmé", className: "bg-sky-100 text-sky-800" },
  completed: { label: "Venu", className: "bg-emerald-100 text-emerald-800" },
  no_show: { label: "Absent (no-show)", className: "bg-red-100 text-red-800" },
  cancelled: { label: "Annulé", className: "bg-stone-200 text-stone-600" },
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const s = STATUS[status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>;
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-stone-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
}

export function DemoBanner() {
  return (
    <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
      Démonstration : salon fictif, aucun SMS n&apos;est réellement envoyé.
    </div>
  );
}

// Lit un paramètre texte de l'adresse (?date=...)
export function param(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
