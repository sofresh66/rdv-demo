// Description des données manipulées (une ligne de chaque table).

export type Business = {
  id: string;
  slug: string;
  name: string;
  business_type: string;
  tagline: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  timezone: string;
  slot_step_minutes: number;
  min_notice_minutes: number;
  max_days_ahead: number;
  reminder_day_before_hour: number;
  reminder_same_day_hour: number;
};

export type Staff = {
  id: string;
  name: string;
  role_label: string | null;
  color: string;
  active: boolean;
  sort_order: number;
  serviceIds: string[]; // prestations que cet employé sait faire
};

export type Service = {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_cents: number;
  active: boolean;
  sort_order: number;
};

export type WorkingHour = {
  staff_id: string;
  weekday: number; // 1 = lundi ... 7 = dimanche
  start_time: string; // "09:00:00"
  end_time: string;
};

export type TimeOff = {
  id: string;
  staff_id: string | null; // null = tout le commerce
  starts_at: string;
  ends_at: string;
  reason: string | null;
};

export type AppointmentStatus = "confirmed" | "completed" | "no_show" | "cancelled";

export type Appointment = {
  id: string;
  staff_id: string;
  service_id: string;
  customer_id: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  price_cents: number;
  source: string;
  public_token: string;
  client_confirmed_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  created_at: string;
};

export type Customer = {
  id: string;
  name: string;
  phone: string;
};

export type AppointmentFull = Appointment & {
  customer: Customer;
};

export type WaitlistEntry = {
  id: string;
  customer_id: string;
  service_id: string;
  staff_id: string | null;
  desired_date: string;
  status: "waiting" | "offered" | "booked" | "cancelled";
  public_token: string;
  offered_at: string | null;
  appointment_id: string | null;
  created_at: string;
  customer: Customer;
};

export type MessageKind =
  | "confirmation"
  | "reminder_day_before"
  | "reminder_same_day"
  | "rescheduled"
  | "cancelled"
  | "waitlist_joined"
  | "waitlist_offer";

export type Message = {
  id: string;
  appointment_id: string | null;
  waitlist_id: string | null;
  kind: MessageKind;
  to_phone: string;
  to_name: string | null;
  body: string;
  status: string;
  for_starts_at: string | null;
  sent_at: string;
};

// Un créneau libre proposé au client
export type Slot = {
  time: string; // "14:30" (heure locale du commerce)
  start: string; // date-heure exacte (format ISO, UTC)
  staffIds: string[]; // employés libres à cette heure
};

export type DaySlots = {
  date: string; // "2026-12-22"
  closed: boolean; // personne ne travaille ce jour-là
  slots: Slot[];
};
