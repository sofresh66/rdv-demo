// Chargement des informations "fixes" du commerce : fiche, employés,
// prestations, horaires. `cache` évite de relire la base plusieurs fois
// pendant l'affichage d'une même page.
import { cache } from "react";
import { db, check } from "./supabase";
import { env } from "./env";
import type { Business, Service, Staff, WorkingHour } from "./types";

export const getBusiness = cache(async (): Promise<Business> => {
  const slug = env.businessSlug;
  const { data, error } = await db().from("businesses").select("*").eq("slug", slug).maybeSingle();
  if (error) throw new Error(`Impossible de lire le commerce : ${error.message}`);
  if (!data) {
    throw new Error(
      `Aucun commerce avec le slug "${slug}" dans la base. ` +
        `Avez-vous exécuté supabase/02_salon_demo.sql dans Supabase ?`,
    );
  }
  return data as Business;
});

export type Catalog = {
  services: Service[]; // toutes, y compris inactives
  staff: Staff[]; // tous, y compris inactifs
  hours: WorkingHour[];
};

export const getCatalog = cache(async (businessId: string): Promise<Catalog> => {
  const [servicesRes, staffRes] = await Promise.all([
    db().from("services").select("*").eq("business_id", businessId).order("sort_order"),
    db()
      .from("staff")
      .select("id, name, role_label, color, active, sort_order, staff_services(service_id)")
      .eq("business_id", businessId)
      .order("sort_order"),
  ]);

  const services = check(servicesRes, "prestations") as Service[];
  const staffRows = check(staffRes, "employés") as (Omit<Staff, "serviceIds"> & {
    staff_services: { service_id: string }[];
  })[];

  const staff: Staff[] = staffRows.map(({ staff_services, ...s }) => ({
    ...s,
    serviceIds: staff_services.map((x) => x.service_id),
  }));

  const hours =
    staff.length === 0
      ? []
      : (check(
          await db()
            .from("working_hours")
            .select("staff_id, weekday, start_time, end_time")
            .in(
              "staff_id",
              staff.map((s) => s.id),
            )
            .order("start_time"),
          "horaires",
        ) as WorkingHour[]);

  return { services, staff, hours };
});

// Employés actifs capables de réaliser une prestation
export function staffForService(catalog: Catalog, serviceId: string): Staff[] {
  return catalog.staff.filter((s) => s.active && s.serviceIds.includes(serviceId));
}

// Horaires d'ouverture du commerce pour l'affichage, jour par jour
// (on fusionne les horaires de tous les employés actifs).
export function openingHoursSummary(catalog: Catalog) {
  const names = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  const activeIds = new Set(catalog.staff.filter((s) => s.active).map((s) => s.id));
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const label = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;

  return names.map((name, i) => {
    const ranges = catalog.hours
      .filter((h) => h.weekday === i + 1 && activeIds.has(h.staff_id))
      .map((h) => [toMin(h.start_time), toMin(h.end_time)])
      .sort((a, b) => a[0] - b[0]);
    const merged: number[][] = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    return {
      day: name,
      text: merged.length ? merged.map(([a, b]) => `${label(a)} – ${label(b)}`).join(" · ") : "Fermé",
    };
  });
}
