-- =====================================================================
--  RDV DEMO - Schéma de la base de données
--  À coller dans Supabase > SQL Editor > New query, puis "Run".
--  À exécuter UNE SEULE FOIS sur un projet vide.
-- =====================================================================

-- Extension nécessaire pour la règle "pas deux rendez-vous en même temps".
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- 1. Le commerce (salon, institut, garage...)
-- ---------------------------------------------------------------------
create table businesses (
  id                      uuid primary key default gen_random_uuid(),
  slug                    text not null unique,          -- identifiant court, ex. "maison-camelia"
  name                    text not null,
  business_type           text not null default 'coiffure'
                          check (business_type in ('coiffure', 'beaute', 'garage', 'autre')),
  tagline                 text,                          -- phrase d'accroche sur la page d'accueil
  phone                   text,
  address                 text,
  city                    text,
  timezone                text not null default 'Europe/Paris',
  slot_step_minutes       int  not null default 15  check (slot_step_minutes between 5 and 60),
  min_notice_minutes      int  not null default 120 check (min_notice_minutes >= 0),
  max_days_ahead          int  not null default 30  check (max_days_ahead between 1 and 365),
  reminder_day_before_hour int not null default 18  check (reminder_day_before_hour between 0 and 23),
  reminder_same_day_hour   int not null default 8   check (reminder_same_day_hour between 0 and 23),
  created_at              timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Les employés
-- ---------------------------------------------------------------------
create table staff (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name        text not null,
  role_label  text,                                      -- ex. "Coiffeuse coloriste"
  color       text not null default '#7c3aed',           -- couleur dans l'agenda
  active      boolean not null default true,
  sort_order  int not null default 0
);

-- ---------------------------------------------------------------------
-- 3. Les prestations
-- ---------------------------------------------------------------------
create table services (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references businesses(id) on delete cascade,
  name             text not null,
  description      text,
  duration_minutes int  not null check (duration_minutes between 5 and 600),
  price_cents      int  not null check (price_cents >= 0),  -- prix en centimes : 3800 = 38,00 €
  active           boolean not null default true,
  sort_order       int not null default 0
);

-- Qui sait faire quelle prestation
create table staff_services (
  staff_id   uuid not null references staff(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  primary key (staff_id, service_id)
);

-- ---------------------------------------------------------------------
-- 4. Horaires de travail habituels (par employé)
--    weekday : 1 = lundi ... 7 = dimanche
--    Deux lignes le même jour = une pause (ex. 9h-12h30 puis 13h30-19h)
-- ---------------------------------------------------------------------
create table working_hours (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references staff(id) on delete cascade,
  weekday    int  not null check (weekday between 1 and 7),
  start_time time not null,
  end_time   time not null,
  check (end_time > start_time)
);

-- ---------------------------------------------------------------------
-- 5. Indisponibilités : fermetures, jours fériés, congés, créneaux bloqués
--    staff_id vide (NULL) = tout le commerce est fermé
-- ---------------------------------------------------------------------
create table time_off (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  staff_id    uuid references staff(id) on delete cascade,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  reason      text,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- ---------------------------------------------------------------------
-- 6. Les clients (un numéro de téléphone = un client par commerce)
-- ---------------------------------------------------------------------
create table customers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name        text not null,
  phone       text not null,                             -- format international : +33612345678
  created_at  timestamptz not null default now(),
  unique (business_id, phone)
);

-- ---------------------------------------------------------------------
-- 7. Les rendez-vous
-- ---------------------------------------------------------------------
create table appointments (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references businesses(id) on delete cascade,
  staff_id            uuid not null references staff(id),
  service_id          uuid not null references services(id),
  customer_id         uuid not null references customers(id),
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  status              text not null default 'confirmed'
                      check (status in ('confirmed', 'completed', 'no_show', 'cancelled')),
  price_cents         int  not null default 0,           -- prix figé au moment de la réservation
  source              text not null default 'online'
                      check (source in ('online', 'pro', 'waitlist', 'demo')),
  public_token        uuid not null unique default gen_random_uuid(), -- lien secret envoyé au client
  client_confirmed_at timestamptz,                       -- le client a cliqué "je serai là"
  cancelled_at        timestamptz,
  cancelled_by        text check (cancelled_by in ('client', 'pro')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (ends_at > starts_at),
  -- LA règle anti double-réservation : pour un même employé, deux rendez-vous
  -- non annulés ne peuvent pas se chevaucher. La base refuse, quoi qu'il arrive.
  constraint appointments_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status <> 'cancelled')
);

create index appointments_business_start on appointments (business_id, starts_at);

-- Met à jour automatiquement la colonne updated_at
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger appointments_updated_at
  before update on appointments
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- 8. Liste d'attente
-- ---------------------------------------------------------------------
create table waitlist (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  customer_id    uuid not null references customers(id) on delete cascade,
  service_id     uuid not null references services(id) on delete cascade,
  staff_id       uuid references staff(id) on delete set null,  -- vide = peu importe
  desired_date   date not null,
  status         text not null default 'waiting'
                 check (status in ('waiting', 'offered', 'booked', 'cancelled')),
  public_token   uuid not null unique default gen_random_uuid(),
  offered_at     timestamptz,
  appointment_id uuid references appointments(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index waitlist_business_date on waitlist (business_id, desired_date);
-- Pas deux inscriptions identiques en cours pour le même client
create unique index waitlist_no_duplicate on waitlist (customer_id, service_id, desired_date)
  where status in ('waiting', 'offered');

-- ---------------------------------------------------------------------
-- 9. Messages SMS (simulés pour la démo)
-- ---------------------------------------------------------------------
create table messages (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  appointment_id uuid references appointments(id) on delete cascade,
  waitlist_id    uuid references waitlist(id) on delete cascade,
  kind           text not null check (kind in (
                   'confirmation', 'reminder_day_before', 'reminder_same_day',
                   'rescheduled', 'cancelled', 'waitlist_joined', 'waitlist_offer')),
  to_phone       text not null,
  to_name        text,
  body           text not null,
  status         text not null default 'simulated'
                 check (status in ('simulated', 'sent', 'failed')),
  for_starts_at  timestamptz,                            -- heure du RDV visé (pour les rappels)
  sent_at        timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

create index messages_business_sent on messages (business_id, sent_at desc);
-- Un rappel donné n'est envoyé qu'une seule fois pour un rendez-vous donné
create unique index messages_reminder_once on messages (appointment_id, kind, for_starts_at)
  where kind in ('reminder_day_before', 'reminder_same_day');

-- ---------------------------------------------------------------------
-- 10. Sécurité : personne ne peut lire/écrire directement depuis un navigateur.
--     Seul le serveur Next.js (avec la clé secrète) accède aux données.
-- ---------------------------------------------------------------------
alter table businesses     enable row level security;
alter table staff          enable row level security;
alter table services       enable row level security;
alter table staff_services enable row level security;
alter table working_hours  enable row level security;
alter table time_off       enable row level security;
alter table customers      enable row level security;
alter table appointments   enable row level security;
alter table waitlist       enable row level security;
alter table messages       enable row level security;

-- Le serveur (clé secrète = rôle "service_role") a tous les droits ;
-- les visiteurs anonymes n'en ont aucun.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;
