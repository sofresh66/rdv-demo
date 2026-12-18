"use client";
// Menu de l'espace pro (met en surbrillance la page en cours).
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/pro", label: "Tableau de bord" },
  { href: "/pro/agenda", label: "Agenda" },
  { href: "/pro/indisponibilites", label: "Fermetures & blocages" },
  { href: "/pro/attente", label: "Liste d'attente" },
  { href: "/pro/rappels", label: "Rappels" },
  { href: "/pro/sms", label: "Boîte SMS (simulée)" },
  { href: "/pro/demo", label: "Outils démo" },
];

export function ProNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto text-sm">
      {LINKS.map((l) => {
        const active = l.href === "/pro" ? path === "/pro" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${
              active ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-200"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
