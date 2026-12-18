# RDV Démo — livrable complet

Système de rendez-vous en ligne avec rappels anti-no-show pour commerces locaux.
Démo vendable avec un salon fictif : **Maison Camélia** (Lyon), coiffure & barbier.

**Sommaire**
1. Architecture globale et choix techniques
2. Base de données Supabase (schéma + SQL complet)
3. Arborescence du projet
4. Code de tous les fichiers
5. Guide de démarrage Windows et test de bout en bout
6. Passer de la démo à un vrai client payant : reste à faire et coûts
7. Ce qui a été vérifié

---

## 1. Architecture globale

```
  NAVIGATEUR                        SERVEUR NEXT.JS                      SUPABASE
  (client ou pro)                   (votre PC, plus tard Vercel)         (PostgreSQL)
 ┌──────────────────┐  formulaires ┌───────────────────────────────┐   ┌──────────────────┐
 │ Site public      │ ───────────► │ Pages + "actions serveur"     │──►│ 10 tables        │
 │ /reserver        │              │  • calcul des créneaux libres │   │ + règle anti     │
 │ /rdv/[lien]      │ ◄─────────── │  • réservation / annulation   │◄──│   double-résa    │
 │ /attente/[lien]  │   pages HTML │  • liste d'attente            │   └──────────────────┘
 │                  │              │  • rappels                    │
 │ Espace pro /pro  │              │  • SMS SIMULÉS ───────────────┼──► table "messages"
 └──────────────────┘              └──────────────▲────────────────┘    + Boîte SMS (pro)
                                                  │ chaque jour (plus tard)
                                         Tâche planifiée (Vercel Cron)
                                         /api/cron/rappels
```

**En une phrase :** le navigateur ne parle **jamais** à la base de données. Il envoie ses demandes au serveur Next.js, qui
vérifie tout (créneau encore libre ? numéro valide ? connecté en pro ?), puis lit ou écrit dans Supabase avec une clé
secrète qui ne quitte jamais le serveur.

**Les 6 modules :**

| Module | Où dans l'application | Fichiers principaux |
|---|---|---|
| 1. Réservation publique | `/`, `/reserver`, `/rdv/[lien]` | `lib/availability.ts`, `lib/booking.ts`, `components/booking/*` |
| 2. Agenda pro | `/pro/agenda`, `/pro/rdv/[id]`, `/pro/indisponibilites` | `app/pro/agenda/page.tsx`, `app/pro/actions.ts` |
| 3. Rappels simulés | `/pro/rappels`, `/pro/sms`, `/api/cron/rappels` | `lib/reminders.ts`, `lib/sms.ts`, `lib/sms-templates.ts` |
| 4. Liste d'attente | `/reserver` (inscription), `/attente/[lien]`, `/pro/attente` | `lib/waitlist.ts` |
| 5. Tableau de bord | `/pro` | `lib/stats.ts`, `app/pro/page.tsx` |
| 6. Données de démo | `supabase/02_salon_demo.sql`, `/pro/demo` | `lib/demo.ts` |

### Choix techniques (un par ligne)

- **Next.js 16 + « actions serveur »** : pas d'API séparée à écrire, le code serveur est appelé directement par les formulaires.
- **Cache avancé de Next.js désactivé** (`cacheComponents: false`) : chaque page est recalculée à chaque visite, un agenda doit toujours être à jour.
- **Supabase utilisé comme base PostgreSQL**, via la clé secrète côté serveur uniquement ; la sécurité RLS est activée sans aucune règle, donc un navigateur ne peut rien lire directement.
- **Double réservation impossible** : vérification dans le code **et** règle d'exclusion dans PostgreSQL (`appointments_no_overlap`), qui tient même si deux clients valident à la même seconde.
- **Fuseau horaire** : bibliothèque Luxon, tout est calculé en heure de Paris (heure d'été/hiver comprise), stocké en UTC.
- **Un commerce par installation** (`BUSINESS_SLUG`) ; le schéma contient déjà `business_id` partout pour passer à plusieurs commerces plus tard.
- **Espace pro protégé par un mot de passe unique** + cookie signé de 7 jours : le plus simple pour une démo (vrais comptes = à faire, voir partie 6).
- **Créneaux toutes les 15 min, réservation au plus tôt 2 h avant, au plus tard 30 jours** : réglables par commerce dans la table `businesses`.
- **Client « sans préférence »** : l'employé le moins chargé ce jour-là est choisi.
- **Liste d'attente « premier arrivé, premier servi »** : quand une place se libère, toutes les personnes en attente ce jour-là (et pour qui la prestation tient dans le trou) reçoivent un SMS ; la première qui clique réserve.
- **Rappels** : la veille à 18 h et le jour même à 8 h ; déclenchés par une tâche planifiée (Vercel Cron, incluse) ou par des boutons en démo ; un index unique en base empêche tout doublon.
- **SMS** : une seule fonction `sendSms` ; en mode `simulation` elle enregistre le message en base et l'affiche dans le terminal. Brancher un vrai fournisseur = modifier ce seul fichier.
- **Lien client secret** (identifiant aléatoire) : le client gère son RDV sans créer de compte.
- **Prix en centimes et figé à la réservation** : pas d'erreur d'arrondi, et changer un tarif ne modifie pas les RDV déjà pris.
- **Générateur de démo** basé sur le même moteur de créneaux que la vraie réservation : aucune donnée incohérente.
- **Tailwind CSS** (fourni avec Next.js) pour le style ; couleurs de marque centralisées dans `globals.css`.
- **Pas de Render** : inutile ici, Vercel + Supabase suffisent (Render reste une option si un jour il faut un service qui tourne en continu).
- **Versions figées** (`create-next-app@16.5.3`, etc.) : votre projet sera identique à celui qui a été testé.

---

## 2. Base de données Supabase

| Table | Rôle | Champs principaux |
|---|---|---|
| `businesses` | Le commerce et ses règles | `slug`, `name`, `business_type`, `phone`, `address`, `timezone`, `slot_step_minutes`, `min_notice_minutes`, `max_days_ahead`, `reminder_day_before_hour`, `reminder_same_day_hour` |
| `staff` | Employés | `name`, `role_label`, `color`, `active`, `sort_order` |
| `services` | Prestations | `name`, `description`, `duration_minutes`, `price_cents`, `active`, `sort_order` |
| `staff_services` | Qui fait quoi | `staff_id`, `service_id` |
| `working_hours` | Horaires habituels par employé | `staff_id`, `weekday` (1 = lundi), `start_time`, `end_time` |
| `time_off` | Fermetures, congés, créneaux bloqués | `staff_id` (vide = tout le salon), `starts_at`, `ends_at`, `reason` |
| `customers` | Clients (1 téléphone = 1 client) | `name`, `phone` |
| `appointments` | Rendez-vous | `staff_id`, `service_id`, `customer_id`, `starts_at`, `ends_at`, `status` (confirmed / completed / no_show / cancelled), `price_cents`, `source`, `public_token`, `client_confirmed_at`, `cancelled_by` |
| `waitlist` | Liste d'attente | `customer_id`, `service_id`, `staff_id`, `desired_date`, `status` (waiting / offered / booked / cancelled), `public_token` |
| `messages` | SMS (simulés) | `kind`, `to_phone`, `body`, `status`, `for_starts_at`, `sent_at` |

Les deux fichiers SQL complets sont dans la partie 4 (`supabase/01_schema.sql` puis `supabase/02_salon_demo.sql`),
à coller dans **Supabase → SQL Editor** dans cet ordre.

**Le salon fictif :** Maison Camélia, 12 rue des Lilas, 69003 Lyon — 06 39 98 00 01 (tranche de numéros réservée par
l'ARCEP à la fiction). Camille (gérante, coiffeuse coloriste, du mardi au samedi) et Yanis (coiffeur-barbier, ne
travaille pas le mercredi). Fermé dimanche et lundi ; mardi–vendredi 9h–12h30 / 13h30–19h ; samedi 9h–17h. Jours
fériés 2026–2027 et quelques congés déjà saisis.

| Prestation | Durée | Prix | Qui |
|---|---|---|---|
| Coupe femme + brushing | 45 min | 38 € | Camille |
| Coupe homme | 30 min | 22 € | Camille, Yanis |
| Coupe enfant (-12 ans) | 20 min | 15 € | Camille, Yanis |
| Couleur + brushing | 1 h 30 | 65 € | Camille |
| Balayage | 2 h | 89 € | Camille |
| Taille de barbe | 20 min | 15 € | Yanis |
| Coupe + barbe | 45 min | 32 € | Yanis |

---

## 3. Arborescence du projet

Les fichiers marqués ★ sont à créer ou remplacer ; les autres sont générés par `create-next-app` et ne changent pas.

```
rdv-demo/
├── .env.example ★
├── .env.local   ← vos clés secrètes (créé à partir de .env.example)
├── .gitignore   ← ajouter la ligne !.env.example
├── README.md ★
├── LIVRABLE.md ★
├── next.config.ts ★
├── package.json
├── vercel.json ★
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   └── cron/
│   │   │       └── rappels/
│   │   │           └── route.ts ★
│   │   ├── attente/
│   │   │   └── [token]/
│   │   │       ├── actions.ts ★
│   │   │       └── page.tsx ★
│   │   ├── connexion/
│   │   │   ├── actions.ts ★
│   │   │   └── page.tsx ★
│   │   ├── pro/
│   │   │   ├── agenda/
│   │   │   │   └── page.tsx ★
│   │   │   ├── attente/
│   │   │   │   └── page.tsx ★
│   │   │   ├── demo/
│   │   │   │   └── page.tsx ★
│   │   │   ├── indisponibilites/
│   │   │   │   └── page.tsx ★
│   │   │   ├── rappels/
│   │   │   │   └── page.tsx ★
│   │   │   ├── rdv/
│   │   │   │   └── [id]/
│   │   │   │       └── page.tsx ★
│   │   │   ├── sms/
│   │   │   │   └── page.tsx ★
│   │   │   ├── actions.ts ★
│   │   │   ├── layout.tsx ★
│   │   │   └── page.tsx ★
│   │   ├── rdv/
│   │   │   └── [token]/
│   │   │       ├── actions.ts ★
│   │   │       └── page.tsx ★
│   │   ├── reserver/
│   │   │   ├── actions.ts ★
│   │   │   └── page.tsx ★
│   │   ├── favicon.ico
│   │   ├── globals.css ★
│   │   ├── layout.tsx ★
│   │   └── page.tsx ★
│   ├── components/
│   │   ├── booking/
│   │   │   ├── BookingFlow.tsx ★
│   │   │   └── WaitlistForm.tsx ★
│   │   ├── pro/
│   │   │   └── ProNav.tsx ★
│   │   ├── SubmitButton.tsx ★
│   │   └── ui.tsx ★
│   └── lib/
│       ├── auth.ts ★
│       ├── availability.ts ★
│       ├── booking.ts ★
│       ├── business.ts ★
│       ├── dates.ts ★
│       ├── demo.ts ★
│       ├── env.ts ★
│       ├── format.ts ★
│       ├── planning.ts ★
│       ├── reminders.ts ★
│       ├── sms-templates.ts ★
│       ├── sms.ts ★
│       ├── stats.ts ★
│       ├── supabase.ts ★
│       ├── types.ts ★
│       └── waitlist.ts ★
└── supabase/
    ├── 01_schema.sql ★
    └── 02_salon_demo.sql ★
```

(`node_modules/`, `.next/` et `public/` sont générés ou fournis automatiquement.)

---

## 4. Code de tous les fichiers
Chaque bloc ci-dessous = un fichier. Le chemin est indiqué en titre, à partir du dossier `rdv-demo`.
Ce code est celui qui a été testé (il est inséré automatiquement depuis les fichiers du projet).

Dans `.gitignore` (fichier existant), ajoutez cette ligne juste sous `.env*` pour pouvoir partager le modèle :

```
!.env.example
```

### Configuration

#### 4.1 `.env.example`

Modèle des variables d'environnement (à copier en `.env.local`).

```bash
# =============================================================
#  Copiez ce fichier en ".env.local" et remplissez les valeurs.
#  .env.local ne doit JAMAIS être partagé ni mis sur GitHub.
# =============================================================

# Supabase > Project Settings > Data API (ou "API") > Project URL
SUPABASE_URL=https://votre-projet.supabase.co

# Supabase > Project Settings > API Keys > "secret" (commence par sb_secret_)
# (ou, sur les anciens projets : la clé "service_role")
SUPABASE_SECRET_KEY=sb_secret_a_remplacer

# Le commerce affiché (doit correspondre au slug du fichier 02_salon_demo.sql)
BUSINESS_SLUG=maison-camelia

# Adresse du site (utilisée dans les liens des SMS).
# En local : http://localhost:3000. Sur Vercel : NE PAS la renseigner (détectée automatiquement).
APP_URL=http://localhost:3000

# Mot de passe de l'espace pro (choisissez le vôtre)
PRO_PASSWORD=demo1234

# Longue phrase aléatoire servant à signer la connexion pro (au moins 32 caractères)
SESSION_SECRET=remplacez-moi-par-une-longue-phrase-aleatoire-0123456789

# Mot de passe des tâches planifiées (rappels automatiques)
CRON_SECRET=un-autre-secret-pour-les-rappels

# simulation = les SMS ne partent jamais, ils sont enregistrés et affichés
SMS_MODE=simulation
```

#### 4.2 `next.config.ts`

REMPLACER le fichier existant. Réglages de Next.js.

```ts
import type { NextConfig } from "next";

// Choix : on désactive le "cache avancé" de Next.js (cacheComponents).
// Toutes les pages sont recalculées à chaque visite : un agenda doit
// toujours afficher des données fraîches, et c'est plus simple à comprendre.
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

#### 4.3 `vercel.json`

Tâches planifiées des rappels (utilisé seulement une fois en ligne sur Vercel).

```json
{
  "crons": [
    { "path": "/api/cron/rappels?type=veille", "schedule": "0 17 * * *" },
    { "path": "/api/cron/rappels?type=jour", "schedule": "0 6 * * *" }
  ]
}
```

### Base de données (à coller dans Supabase → SQL Editor, dans cet ordre)

#### 4.4 `supabase/01_schema.sql`

Création des tables, de la règle anti double-réservation et de la sécurité.

```sql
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
```

#### 4.5 `supabase/02_salon_demo.sql`

Le salon fictif. C'est CE fichier qu'on adapte pour un vrai client.

```sql
-- =====================================================================
--  RDV DEMO - Données du salon fictif "Maison Camélia"
--  À coller dans Supabase > SQL Editor APRÈS 01_schema.sql, puis "Run".
--
--  POUR UN VRAI CLIENT : copiez ce fichier, remplacez les valeurs entre
--  apostrophes (nom, adresse, prestations, horaires...), changez le slug,
--  puis exécutez-le. Vous pouvez le relancer : il efface d'abord le
--  commerce portant le même slug (et tous ses rendez-vous !).
--
--  Les numéros 06 39 98 xx xx sont réservés par l'ARCEP aux œuvres de
--  fiction : ils n'appartiennent à personne.
-- =====================================================================

do $$
declare
  -- ⚠️ Doit être identique à BUSINESS_SLUG dans le fichier .env.local
  v_slug text := 'maison-camelia';

  b uuid;
  camille uuid;
  yanis uuid;
  s_femme uuid; s_homme uuid; s_enfant uuid; s_couleur uuid;
  s_balayage uuid; s_barbe uuid; s_coupe_barbe uuid;
begin
  -- On repart de zéro pour ce commerce (relance possible sans erreur)
  delete from businesses where slug = v_slug;

  -- -------------------------------------------------------------------
  -- Le commerce
  -- -------------------------------------------------------------------
  insert into businesses (
    slug, name, business_type, tagline, phone, address, city, timezone,
    slot_step_minutes,      -- un créneau proposé toutes les 15 minutes
    min_notice_minutes,     -- on ne peut pas réserver moins de 2 h à l'avance
    max_days_ahead,         -- on peut réserver jusqu'à 30 jours à l'avance
    reminder_day_before_hour, -- rappel de la veille envoyé à 18 h
    reminder_same_day_hour    -- rappel du jour même envoyé à 8 h
  ) values (
    v_slug, 'Maison Camélia', 'coiffure',
    'Coiffure & barbier au cœur de Lyon',
    '+33639980001', '12 rue des Lilas', '69003 Lyon', 'Europe/Paris',
    15, 120, 30, 18, 8
  ) returning id into b;

  -- -------------------------------------------------------------------
  -- Les employés
  -- -------------------------------------------------------------------
  insert into staff (business_id, name, role_label, color, sort_order)
  values (b, 'Camille', 'Gérante · coiffeuse coloriste', '#be185d', 1)
  returning id into camille;

  insert into staff (business_id, name, role_label, color, sort_order)
  values (b, 'Yanis', 'Coiffeur · barbier', '#0369a1', 2)
  returning id into yanis;

  -- -------------------------------------------------------------------
  -- Les prestations (durée en minutes, prix en centimes)
  -- -------------------------------------------------------------------
  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Coupe femme + brushing', 'Shampoing, coupe et brushing', 45, 3800, 1)
  returning id into s_femme;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Coupe homme', 'Shampoing, coupe et coiffage', 30, 2200, 2)
  returning id into s_homme;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Coupe enfant (-12 ans)', 'Coupe et coiffage', 20, 1500, 3)
  returning id into s_enfant;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Couleur + brushing', 'Coloration racines ou complète, brushing', 90, 6500, 4)
  returning id into s_couleur;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Balayage', 'Éclaircissement naturel, patine et brushing', 120, 8900, 5)
  returning id into s_balayage;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Taille de barbe', 'Taille, contours au rasoir et soin', 20, 1500, 6)
  returning id into s_barbe;

  insert into services (business_id, name, description, duration_minutes, price_cents, sort_order)
  values (b, 'Coupe + barbe', 'Coupe homme et taille de barbe', 45, 3200, 7)
  returning id into s_coupe_barbe;

  -- Qui fait quoi
  insert into staff_services (staff_id, service_id) values
    (camille, s_femme), (camille, s_homme), (camille, s_enfant),
    (camille, s_couleur), (camille, s_balayage),
    (yanis, s_homme), (yanis, s_enfant), (yanis, s_barbe), (yanis, s_coupe_barbe);

  -- -------------------------------------------------------------------
  -- Horaires (1 = lundi ... 7 = dimanche). Fermé dimanche et lundi.
  -- Mardi -> vendredi : 9h-12h30 et 13h30-19h. Samedi : 9h-17h.
  -- -------------------------------------------------------------------
  -- Camille : du mardi au samedi
  insert into working_hours (staff_id, weekday, start_time, end_time) values
    (camille, 2, '09:00', '12:30'), (camille, 2, '13:30', '19:00'),
    (camille, 3, '09:00', '12:30'), (camille, 3, '13:30', '19:00'),
    (camille, 4, '09:00', '12:30'), (camille, 4, '13:30', '19:00'),
    (camille, 5, '09:00', '12:30'), (camille, 5, '13:30', '19:00'),
    (camille, 6, '09:00', '17:00');

  -- Yanis : ne travaille pas le mercredi
  insert into working_hours (staff_id, weekday, start_time, end_time) values
    (yanis, 2, '09:00', '12:30'), (yanis, 2, '13:30', '19:00'),
    (yanis, 4, '09:00', '12:30'), (yanis, 4, '13:30', '19:00'),
    (yanis, 5, '09:00', '12:30'), (yanis, 5, '13:30', '19:00'),
    (yanis, 6, '09:00', '17:00');

  -- -------------------------------------------------------------------
  -- Fermetures exceptionnelles (staff_id NULL = tout le salon)
  -- -------------------------------------------------------------------
  insert into time_off (business_id, staff_id, starts_at, ends_at, reason) values
    (b, null, '2026-12-25 00:00 Europe/Paris', '2026-12-26 00:00 Europe/Paris', 'Noël'),
    (b, null, '2027-01-01 00:00 Europe/Paris', '2027-01-02 00:00 Europe/Paris', 'Jour de l''an'),
    (b, null, '2027-03-29 00:00 Europe/Paris', '2027-03-30 00:00 Europe/Paris', 'Lundi de Pâques'),
    (b, null, '2027-05-01 00:00 Europe/Paris', '2027-05-02 00:00 Europe/Paris', 'Fête du travail'),
    (b, null, '2027-05-06 00:00 Europe/Paris', '2027-05-07 00:00 Europe/Paris', 'Ascension'),
    (b, null, '2027-05-08 00:00 Europe/Paris', '2027-05-09 00:00 Europe/Paris', 'Victoire 1945'),
    (b, null, '2027-07-14 00:00 Europe/Paris', '2027-07-15 00:00 Europe/Paris', 'Fête nationale'),
    (b, null, '2027-08-09 00:00 Europe/Paris', '2027-08-22 00:00 Europe/Paris', 'Congés d''été du salon'),
    (b, null, '2027-11-11 00:00 Europe/Paris', '2027-11-12 00:00 Europe/Paris', 'Armistice'),
    (b, null, '2027-12-25 00:00 Europe/Paris', '2027-12-26 00:00 Europe/Paris', 'Noël');

  -- Congés d'un employé
  insert into time_off (business_id, staff_id, starts_at, ends_at, reason) values
    (b, yanis, '2026-12-31 00:00 Europe/Paris', '2027-01-01 00:00 Europe/Paris', 'Congé Yanis'),
    (b, camille, '2027-02-16 00:00 Europe/Paris', '2027-02-21 00:00 Europe/Paris', 'Vacances Camille');
end $$;
```

### Logique (dossier src/lib) — le « moteur », sans affichage

#### 4.6 `src/lib/env.ts`

Lecture des variables de .env.local, avec messages d'erreur clairs.

```ts
// Lecture des variables d'environnement (fichier .env.local).
// Si une variable manque, on affiche un message clair au lieu d'une erreur obscure.

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `La variable d'environnement ${name} est manquante. ` +
        `Vérifiez votre fichier .env.local puis relancez "npm run dev".`,
    );
  }
  return value.trim();
}

export const env = {
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseSecretKey() {
    return required("SUPABASE_SECRET_KEY");
  },
  get businessSlug() {
    return required("BUSINESS_SLUG");
  },
  // Adresse du site, utilisée dans les liens des SMS.
  // Ordre : APP_URL si renseignée, sinon l'adresse fournie automatiquement
  // par Vercel une fois en ligne, sinon l'adresse locale.
  get appUrl() {
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    return (
      process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")
    ).replace(/\/$/, "");
  },
  get proPassword() {
    return required("PRO_PASSWORD");
  },
  get sessionSecret() {
    const secret = required("SESSION_SECRET");
    if (secret.length < 32) {
      throw new Error("SESSION_SECRET doit contenir au moins 32 caractères.");
    }
    return secret;
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
  get smsMode() {
    return process.env.SMS_MODE || "simulation";
  },
};
```

#### 4.7 `src/lib/supabase.ts`

Connexion à Supabase (côté serveur uniquement).

```ts
// Connexion à la base Supabase, utilisée UNIQUEMENT côté serveur.
// La clé secrète ne doit jamais arriver dans le navigateur : ce fichier
// n'est importé que par du code serveur (pages, "actions", lib/).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

// Codes d'erreur PostgreSQL utiles
export const PG_OVERLAP = "23P01"; // deux rendez-vous qui se chevauchent
export const PG_UNIQUE = "23505"; // doublon (ex. même rappel envoyé deux fois)

// Lance une erreur lisible si Supabase a répondu avec une erreur
export function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) {
    throw new Error(`Erreur base de données (${what}) : ${result.error.message}`);
  }
  return result.data;
}
```

#### 4.8 `src/lib/types.ts`

Description des données (une ligne de chaque table).

```ts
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
```

#### 4.9 `src/lib/dates.ts`

Dates et heures dans le fuseau de Paris, affichage en français.

```ts
// Tout ce qui touche aux dates et heures, dans le fuseau du commerce
// (Europe/Paris). La bibliothèque Luxon gère l'heure d'été / d'hiver.
import { DateTime } from "luxon";

export const LOCALE = "fr";

export function now(zone: string): DateTime {
  return DateTime.now().setZone(zone).setLocale(LOCALE);
}

export function todayISO(zone: string): string {
  return now(zone).toISODate()!;
}

// "2026-12-22" est-il une date valide ?
export function isDayISO(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    DateTime.fromISO(value).isValid
  );
}

// "14:30" est-il une heure valide ?
export function isTimeHHMM(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Début de journée locale
export function dayStart(dateISO: string, zone: string): DateTime {
  return DateTime.fromISO(dateISO, { zone }).setLocale(LOCALE).startOf("day");
}

// Date + heure locale -> instant précis
export function atLocalTime(dateISO: string, hhmm: string, zone: string): DateTime {
  return DateTime.fromISO(`${dateISO}T${hhmm.slice(0, 5)}`, { zone }).setLocale(LOCALE);
}

// Date-heure venant de la base (UTC) -> heure locale du commerce
export function toLocal(iso: string, zone: string): DateTime {
  return DateTime.fromISO(iso, { setZone: true }).setZone(zone).setLocale(LOCALE);
}

// Ajoute n jours à une date "AAAA-MM-JJ"
export function addDays(dateISO: string, n: number): string {
  return DateTime.fromISO(dateISO).plus({ days: n }).toISODate()!;
}

// Lundi de la semaine contenant cette date
export function weekStart(dateISO: string): string {
  return DateTime.fromISO(dateISO).startOf("week").toISODate()!;
}

// Bornes [début, fin[ en UTC d'une période de jours locaux (fin exclue)
export function rangeUtc(fromISO: string, toISOExclusive: string, zone: string) {
  return {
    start: dayStart(fromISO, zone).toUTC().toISO()!,
    end: dayStart(toISOExclusive, zone).toUTC().toISO()!,
  };
}

// ---------- Affichage en français ----------

// "14h30"
export function fmtTime(dt: DateTime): string {
  return dt.toFormat("H'h'mm");
}

// "mardi 22 décembre"
export function fmtDayLong(dt: DateTime): string {
  return dt.toFormat("cccc d LLLL");
}

// "mardi 22 décembre 2026"
export function fmtDayLongYear(dt: DateTime): string {
  return dt.toFormat("cccc d LLLL yyyy");
}

// "mar. 22/12"
export function fmtDayShort(dt: DateTime): string {
  return dt.toFormat("ccc dd/LL");
}

// Première lettre en majuscule
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Le rendez-vous (ou l'instant) donné a-t-il déjà commencé ?
export function hasStarted(iso: string): boolean {
  return Date.parse(iso) <= Date.now();
}
```

#### 4.10 `src/lib/format.ts`

Prix, durées, vérification et affichage des téléphones.

```ts
// Petites fonctions d'affichage et de vérification (prix, téléphone, durée).
import { parsePhoneNumberFromString } from "libphonenumber-js";

// 3800 -> "38 €"   |   3850 -> "38,50 €"
export function fmtPrice(cents: number): string {
  const euros = cents / 100;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(euros) ? 0 : 2,
  }).format(euros);
}

// 90 -> "1 h 30"   |   45 -> "45 min"
export function fmtDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

// Vérifie un numéro (français par défaut) et le met au format international.
// "06 39 98 12 34" -> "+33639981234". Renvoie null si le numéro est invalide.
export function normalizePhone(input: string): string | null {
  const phone = parsePhoneNumberFromString(input.trim(), "FR");
  if (!phone || !phone.isValid()) return null;
  return phone.number; // format international
}

// "+33639981234" -> "06 39 98 12 34"
export function fmtPhone(e164: string): string {
  const phone = parsePhoneNumberFromString(e164);
  return phone ? phone.formatNational() : e164;
}
```

#### 4.11 `src/lib/business.ts`

Lecture du commerce, des employés, prestations et horaires.

```ts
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
```

#### 4.12 `src/lib/availability.ts`

LE calcul des créneaux libres (cœur du système).

```ts
// LE CŒUR DU SYSTÈME : le calcul des créneaux libres.
//
// Principe, pour chaque employé et chaque jour :
//   temps libre = horaires de travail
//               - fermetures / congés / créneaux bloqués
//               - rendez-vous déjà pris
// Puis on découpe ce temps libre en créneaux (toutes les 15 min) dans
// lesquels la prestation tient entièrement.
//
// Ce fichier ne lit pas la base : il ne fait que des calculs, ce qui le
// rend facile à tester.
import { dayStart, toLocal } from "./dates";
import type { Appointment, TimeOff, WorkingHour } from "./types";

// Un intervalle de temps [début, fin[ en millisecondes
export type Interval = { start: number; end: number };

// Retire les "trous" (cuts) d'une liste d'intervalles
export function subtractIntervals(base: Interval[], cuts: Interval[]): Interval[] {
  let result = base;
  for (const cut of cuts) {
    const next: Interval[] = [];
    for (const piece of result) {
      if (cut.end <= piece.start || cut.start >= piece.end) {
        next.push(piece); // pas de chevauchement
        continue;
      }
      if (cut.start > piece.start) next.push({ start: piece.start, end: cut.start });
      if (cut.end < piece.end) next.push({ start: cut.end, end: piece.end });
    }
    result = next;
  }
  return result;
}

export function totalMinutes(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + (i.end - i.start), 0) / 60000;
}

// Horaires de travail d'un employé pour une date donnée
export function workIntervals(
  hours: WorkingHour[],
  staffId: string,
  dateISO: string,
  zone: string,
): Interval[] {
  const day = dayStart(dateISO, zone);
  const weekday = day.weekday; // 1 = lundi ... 7 = dimanche
  return hours
    .filter((h) => h.staff_id === staffId && h.weekday === weekday)
    .map((h) => {
      const [sh, sm] = h.start_time.split(":").map(Number);
      const [eh, em] = h.end_time.split(":").map(Number);
      return {
        start: day.set({ hour: sh, minute: sm }).toMillis(),
        end: day.set({ hour: eh, minute: em }).toMillis(),
      };
    })
    .sort((a, b) => a.start - b.start);
}

// Horaires d'ouverture réels d'un employé (horaires - fermetures/congés)
export function openIntervals(params: {
  staffId: string;
  dateISO: string;
  zone: string;
  hours: WorkingHour[];
  timeOff: TimeOff[];
}): Interval[] {
  const work = workIntervals(params.hours, params.staffId, params.dateISO, params.zone);
  const offs = params.timeOff
    .filter((t) => t.staff_id === null || t.staff_id === params.staffId)
    .map((t) => ({ start: Date.parse(t.starts_at), end: Date.parse(t.ends_at) }));
  return subtractIntervals(work, offs);
}

// Temps libre d'un employé (ouverture - rendez-vous existants)
export function freeIntervals(params: {
  staffId: string;
  dateISO: string;
  zone: string;
  hours: WorkingHour[];
  timeOff: TimeOff[];
  appointments: Appointment[];
  excludeAppointmentId?: string;
}): Interval[] {
  const open = openIntervals(params);
  const busy = params.appointments
    .filter(
      (a) =>
        a.staff_id === params.staffId &&
        a.status !== "cancelled" &&
        a.id !== params.excludeAppointmentId,
    )
    .map((a) => ({ start: Date.parse(a.starts_at), end: Date.parse(a.ends_at) }));
  return subtractIntervals(open, busy);
}

// Heures de début possibles (en ms) dans le temps libre
export function slotStarts(params: {
  free: Interval[];
  dateISO: string;
  zone: string;
  stepMinutes: number;
  durationMinutes: number;
  notBefore: number; // pas de créneau avant cet instant (passé + délai minimum)
}): number[] {
  const midnight = dayStart(params.dateISO, params.zone).toMillis();
  const step = params.stepMinutes * 60000;
  const duration = params.durationMinutes * 60000;
  const starts: number[] = [];
  for (const piece of params.free) {
    // premier créneau "rond" (aligné sur le pas de 15 min) dans ce morceau
    let t = midnight + Math.ceil((piece.start - midnight) / step) * step;
    for (; t + duration <= piece.end; t += step) {
      if (t >= params.notBefore) starts.push(t);
    }
  }
  return starts;
}

// Créneaux d'une journée pour une prestation, tous employés confondus
export function computeDaySlots(params: {
  dateISO: string;
  zone: string;
  stepMinutes: number;
  durationMinutes: number;
  notBefore: number;
  staffIds: string[];
  hours: WorkingHour[];
  timeOff: TimeOff[];
  appointments: Appointment[];
  excludeAppointmentId?: string;
}) {
  const byStart = new Map<number, string[]>();
  let openMinutes = 0;

  for (const staffId of params.staffIds) {
    openMinutes += totalMinutes(openIntervals({ ...params, staffId }));
    const free = freeIntervals({ ...params, staffId });
    for (const t of slotStarts({ ...params, free })) {
      byStart.set(t, [...(byStart.get(t) ?? []), staffId]);
    }
  }

  const slots = [...byStart.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, staffIds]) => {
      const local = toLocal(new Date(t).toISOString(), params.zone);
      return { time: local.toFormat("HH:mm"), start: new Date(t).toISOString(), staffIds };
    });

  return { slots, closed: openMinutes === 0 };
}
```

#### 4.13 `src/lib/planning.ts`

Lecture des congés et rendez-vous, disponibilités sur plusieurs jours.

```ts
// Lecture du planning (congés + rendez-vous) et calcul des disponibilités.
import { db, check } from "./supabase";
import { getCatalog, staffForService } from "./business";
import { computeDaySlots } from "./availability";
import { addDays, now, rangeUtc } from "./dates";
import type { Appointment, AppointmentFull, Business, DaySlots, TimeOff } from "./types";

// Fermetures/congés qui touchent la période [fromISO, toISOExclusive[
export async function loadTimeOff(business: Business, fromISO: string, toISOExclusive: string) {
  const { start, end } = rangeUtc(fromISO, toISOExclusive, business.timezone);
  return check(
    await db()
      .from("time_off")
      .select("id, staff_id, starts_at, ends_at, reason")
      .eq("business_id", business.id)
      .lt("starts_at", end)
      .gt("ends_at", start)
      .order("starts_at"),
    "indisponibilités",
  ) as TimeOff[];
}

// Rendez-vous de la période (avec le client), annulés compris
export async function loadAppointments(
  business: Business,
  fromISO: string,
  toISOExclusive: string,
): Promise<AppointmentFull[]> {
  const { start, end } = rangeUtc(fromISO, toISOExclusive, business.timezone);
  return check(
    await db()
      .from("appointments")
      .select("*, customer:customers(id, name, phone)")
      .eq("business_id", business.id)
      .lt("starts_at", end)
      .gt("ends_at", start)
      .order("starts_at"),
    "rendez-vous",
  ) as AppointmentFull[];
}

export type AvailabilityOptions = {
  business: Business;
  serviceId: string;
  fromISO: string; // premier jour
  days: number; // nombre de jours
  staffId?: string | null; // employé souhaité (null = peu importe)
  excludeAppointmentId?: string; // pour déplacer un RDV sans qu'il se bloque lui-même
  ignoreNotice?: boolean; // le pro peut réserver sans le délai de 2 h
};

export async function getAvailability(opts: AvailabilityOptions): Promise<{
  days: DaySlots[];
  appointments: Appointment[];
}> {
  const { business } = opts;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === opts.serviceId);
  if (!service) return { days: [], appointments: [] };

  let staffIds = staffForService(catalog, service.id).map((s) => s.id);
  if (opts.staffId) staffIds = staffIds.filter((id) => id === opts.staffId);

  const toISO = addDays(opts.fromISO, opts.days);
  const [timeOff, appointments] = await Promise.all([
    loadTimeOff(business, opts.fromISO, toISO),
    loadAppointments(business, opts.fromISO, toISO),
  ]);

  // Pas de créneau dans le passé, ni trop tôt (délai minimum de réservation)
  const notice = opts.ignoreNotice ? 0 : business.min_notice_minutes;
  const notBefore = now(business.timezone).plus({ minutes: notice }).toMillis();

  const days: DaySlots[] = [];
  for (let i = 0; i < opts.days; i++) {
    const dateISO = addDays(opts.fromISO, i);
    const { slots, closed } = computeDaySlots({
      dateISO,
      zone: business.timezone,
      stepMinutes: business.slot_step_minutes,
      durationMinutes: service.duration_minutes,
      notBefore,
      staffIds,
      hours: catalog.hours,
      timeOff,
      appointments,
      excludeAppointmentId: opts.excludeAppointmentId,
    });
    days.push({ date: dateISO, closed, slots });
  }
  return { days, appointments };
}
```

#### 4.14 `src/lib/sms-templates.ts`

LE TEXTE EXACT de tous les SMS.

```ts
// LE TEXTE EXACT DE TOUS LES SMS. Modifiez-les ici, et uniquement ici.
// Conseil : rester sous 160 caractères (1 SMS facturé) et éviter les
// émojis (ils font passer le message en "unicode", 70 caractères par SMS).
import { env } from "./env";
import { dayStart, fmtDayShort, fmtTime, toLocal } from "./dates";
import type { Business } from "./types";

type AppointmentContext = {
  business: Business;
  startsAt: string; // ISO
  serviceName: string;
  staffName: string;
  token: string; // lien secret du rendez-vous
};

function parts(ctx: AppointmentContext) {
  const start = toLocal(ctx.startsAt, ctx.business.timezone);
  return {
    day: fmtDayShort(start), // "mar. 22/12"
    time: fmtTime(start), // "14h30"
    link: `${env.appUrl}/rdv/${ctx.token}`,
  };
}

export const smsTemplates = {
  confirmation(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : RDV confirmé le ${p.day} à ${p.time}, ${ctx.serviceName} avec ${ctx.staffName}. Gérer/annuler : ${p.link}`;
  },

  reminderDayBefore(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `Rappel ${ctx.business.name} : RDV demain à ${p.time} (${ctx.serviceName}). Empêchement ? Annulez pour libérer la place : ${p.link}`;
  },

  reminderSameDay(ctx: AppointmentContext) {
    const p = parts(ctx);
    const where = ctx.business.address ? `, ${ctx.business.address}` : "";
    return `${ctx.business.name} : à tout à l'heure, ${p.time}${where}. Imprévu ? ${p.link}`;
  },

  rescheduled(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : votre RDV est déplacé au ${p.day} à ${p.time} (${ctx.serviceName} avec ${ctx.staffName}). Détails : ${p.link}`;
  },

  cancelled(ctx: AppointmentContext) {
    const p = parts(ctx);
    return `${ctx.business.name} : votre RDV du ${p.day} à ${p.time} (${ctx.serviceName}) est annulé. Pour reprendre RDV : ${env.appUrl}/reserver`;
  },

  waitlistJoined(ctx: { business: Business; dateISO: string; serviceName: string }) {
    const day = fmtDayShort(dayStart(ctx.dateISO, ctx.business.timezone));
    return `${ctx.business.name} : vous êtes sur la liste d'attente pour ${ctx.serviceName} le ${day}. Nous vous prévenons par SMS si une place se libère.`;
  },

  waitlistOffer(ctx: { business: Business; dateISO: string; serviceName: string; token: string }) {
    const day = fmtDayShort(dayStart(ctx.dateISO, ctx.business.timezone));
    return `${ctx.business.name} : une place s'est libérée le ${day} pour ${ctx.serviceName} ! Premier arrivé, premier servi : ${env.appUrl}/attente/${ctx.token}`;
  },
};
```

#### 4.15 `src/lib/sms.ts`

Envoi des SMS (simulation : enregistrement + console).

```ts
// Envoi des SMS.
// En mode "simulation" (le seul actif dans cette démo), AUCUN SMS ne part :
// le message est enregistré dans la table "messages" (visible dans
// Espace pro > Boîte SMS) et affiché dans le terminal.
import { db, PG_UNIQUE } from "./supabase";
import { env } from "./env";
import type { MessageKind } from "./types";

export type SmsInput = {
  businessId: string;
  to: string; // format international
  toName?: string;
  body: string;
  kind: MessageKind;
  appointmentId?: string;
  waitlistId?: string;
  forStartsAt?: string; // pour les rappels : heure du RDV visé
};

export type SmsResult = { sent: boolean; duplicate?: boolean; error?: string };

export async function sendSms(input: SmsInput): Promise<SmsResult> {
  if (env.smsMode !== "simulation") {
    // Branchement d'un vrai fournisseur (Brevo, Twilio, OVH...) : plus tard,
    // et uniquement après accord, car c'est un service payant.
    console.warn(`SMS_MODE="${env.smsMode}" n'est pas géré : SMS simulé à la place.`);
  }

  const { error } = await db().from("messages").insert({
    business_id: input.businessId,
    appointment_id: input.appointmentId ?? null,
    waitlist_id: input.waitlistId ?? null,
    kind: input.kind,
    to_phone: input.to,
    to_name: input.toName ?? null,
    body: input.body,
    status: "simulated",
    for_starts_at: input.forStartsAt ?? null,
  });

  if (error) {
    if (error.code === PG_UNIQUE) return { sent: false, duplicate: true }; // rappel déjà envoyé
    console.error("Erreur d'enregistrement du SMS :", error.message);
    return { sent: false, error: error.message };
  }

  console.log(
    `\n┌── SMS SIMULÉ (${input.kind}) ──────────────\n` +
      `│ À : ${input.toName ?? ""} ${input.to}\n` +
      `│ ${input.body}\n` +
      `└──────────────────────────────────────────\n`,
  );
  return { sent: true };
}
```

#### 4.16 `src/lib/booking.ts`

Créer, annuler, déplacer, pointer un rendez-vous.

```ts
// Création, annulation, déplacement et pointage des rendez-vous.
// Tout passe par ici, que l'action vienne du client ou du professionnel.
import { DateTime } from "luxon";
import { db, check, PG_OVERLAP } from "./supabase";
import { getCatalog } from "./business";
import { getAvailability } from "./planning";
import { addDays, now, todayISO, toLocal } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import { notifyWaitlist } from "./waitlist";
import type { AppointmentFull, AppointmentStatus, Business } from "./types";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const SLOT_TAKEN = "Désolé, ce créneau vient d'être pris. Choisissez-en un autre.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------
// Lecture d'un rendez-vous
// ---------------------------------------------------------------------
async function getAppointmentBy(business: Business, column: "id" | "public_token", value: string) {
  if (!UUID.test(value)) return null;
  const row = check(
    await db()
      .from("appointments")
      .select("*, customer:customers(id, name, phone)")
      .eq("business_id", business.id)
      .eq(column, value)
      .maybeSingle(),
    "rendez-vous",
  );
  return (row as AppointmentFull | null) ?? null;
}

export const getAppointmentById = (b: Business, id: string) => getAppointmentBy(b, "id", id);
export const getAppointmentByToken = (b: Business, t: string) => getAppointmentBy(b, "public_token", t);

// Contexte pour les SMS (nom de la prestation, de l'employé...)
async function smsContext(business: Business, appt: AppointmentFull) {
  const catalog = await getCatalog(business.id);
  return {
    business,
    startsAt: appt.starts_at,
    serviceName: catalog.services.find((s) => s.id === appt.service_id)?.name ?? "Prestation",
    staffName: catalog.staff.find((s) => s.id === appt.staff_id)?.name ?? "",
    token: appt.public_token,
  };
}

// ---------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------
export async function createBooking(input: {
  business: Business;
  serviceId: string;
  dateISO: string;
  time: string; // "14:30"
  staffId?: string | null;
  name: string;
  phone: string; // déjà vérifié, format international
  source: "online" | "pro" | "waitlist";
  ignoreNotice?: boolean;
}): Promise<Result<{ token: string; appointmentId: string }>> {
  const { business } = input;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === input.serviceId && s.active);
  if (!service) return { ok: false, error: "Cette prestation n'existe pas ou plus." };

  // Dates autorisées : d'aujourd'hui à aujourd'hui + max_days_ahead
  const today = todayISO(business.timezone);
  if (input.dateISO < today || input.dateISO > addDays(today, business.max_days_ahead)) {
    return { ok: false, error: "Cette date n'est pas réservable." };
  }

  // On recalcule les créneaux libres au moment de valider (sécurité)
  const { days, appointments } = await getAvailability({
    business,
    serviceId: service.id,
    fromISO: input.dateISO,
    days: 1,
    staffId: input.staffId || null,
    ignoreNotice: input.ignoreNotice,
  });
  const slot = days[0]?.slots.find((s) => s.time === input.time);
  if (!slot) return { ok: false, error: SLOT_TAKEN };

  // Si le client n'a pas de préférence : l'employé le moins chargé ce jour-là
  const load = (staffId: string) =>
    appointments.filter((a) => a.staff_id === staffId && a.status !== "cancelled").length;
  const staffId = [...slot.staffIds].sort((a, b) => load(a) - load(b))[0];

  // Client : créé, ou mis à jour s'il existe déjà (même téléphone)
  const customer = check(
    await db()
      .from("customers")
      .upsert(
        { business_id: business.id, name: input.name, phone: input.phone },
        { onConflict: "business_id,phone" },
      )
      .select("id, name, phone")
      .single(),
    "client",
  ) as { id: string; name: string; phone: string };

  const start = DateTime.fromISO(slot.start);
  const { data, error } = await db()
    .from("appointments")
    .insert({
      business_id: business.id,
      staff_id: staffId,
      service_id: service.id,
      customer_id: customer.id,
      starts_at: start.toUTC().toISO(),
      ends_at: start.plus({ minutes: service.duration_minutes }).toUTC().toISO(),
      price_cents: service.price_cents,
      source: input.source,
    })
    .select("*, customer:customers(id, name, phone)")
    .single();

  if (error) {
    // La base a refusé : quelqu'un a réservé ce créneau à la même seconde
    if (error.code === PG_OVERLAP) return { ok: false, error: SLOT_TAKEN };
    throw new Error(`Erreur lors de l'enregistrement : ${error.message}`);
  }

  const appt = data as AppointmentFull;
  await sendSms({
    businessId: business.id,
    to: customer.phone,
    toName: customer.name,
    kind: "confirmation",
    appointmentId: appt.id,
    body: smsTemplates.confirmation(await smsContext(business, appt)),
  });

  return { ok: true, token: appt.public_token, appointmentId: appt.id };
}

// ---------------------------------------------------------------------
// Annulation (par le client via son lien, ou par le pro)
// ---------------------------------------------------------------------
export async function cancelAppointment(
  business: Business,
  appt: AppointmentFull,
  by: "client" | "pro",
): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Ce rendez-vous n'est plus actif." };
  if (by === "client" && Date.parse(appt.starts_at) <= Date.now()) {
    return { ok: false, error: "Ce rendez-vous est déjà passé." };
  }

  check(
    await db()
      .from("appointments")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: by })
      .eq("id", appt.id),
    "annulation",
  );

  await sendSms({
    businessId: business.id,
    to: appt.customer.phone,
    toName: appt.customer.name,
    kind: "cancelled",
    appointmentId: appt.id,
    body: smsTemplates.cancelled(await smsContext(business, appt)),
  });

  // Une place se libère : on prévient la liste d'attente
  await notifyWaitlist(business, toLocal(appt.starts_at, business.timezone).toISODate()!);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Déplacement (par le pro)
// ---------------------------------------------------------------------
export async function moveAppointment(
  business: Business,
  appt: AppointmentFull,
  dateISO: string,
  time: string,
  staffId: string,
): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Seul un RDV confirmé peut être déplacé." };

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  if (!service) return { ok: false, error: "Prestation introuvable." };

  const { days } = await getAvailability({
    business,
    serviceId: service.id,
    fromISO: dateISO,
    days: 1,
    staffId,
    excludeAppointmentId: appt.id,
    ignoreNotice: true,
  });
  const slot = days[0]?.slots.find((s) => s.time === time && s.staffIds.includes(staffId));
  if (!slot) return { ok: false, error: SLOT_TAKEN };

  const oldDate = toLocal(appt.starts_at, business.timezone).toISODate()!;
  const start = DateTime.fromISO(slot.start);
  const { data, error } = await db()
    .from("appointments")
    .update({
      staff_id: staffId,
      starts_at: start.toUTC().toISO(),
      ends_at: start.plus({ minutes: service.duration_minutes }).toUTC().toISO(),
      client_confirmed_at: null,
    })
    .eq("id", appt.id)
    .select("*, customer:customers(id, name, phone)")
    .single();

  if (error) {
    if (error.code === PG_OVERLAP) return { ok: false, error: SLOT_TAKEN };
    throw new Error(`Erreur lors du déplacement : ${error.message}`);
  }

  const moved = data as AppointmentFull;
  await sendSms({
    businessId: business.id,
    to: moved.customer.phone,
    toName: moved.customer.name,
    kind: "rescheduled",
    appointmentId: moved.id,
    body: smsTemplates.rescheduled(await smsContext(business, moved)),
  });

  // L'ancien créneau est libre : on prévient la liste d'attente
  await notifyWaitlist(business, oldDate);
  return { ok: true };
}

// ---------------------------------------------------------------------
// Pointage : venu / absent (no-show) / remettre en "confirmé"
// ---------------------------------------------------------------------
export async function setAppointmentStatus(
  appt: AppointmentFull,
  status: Extract<AppointmentStatus, "confirmed" | "completed" | "no_show">,
): Promise<Result> {
  if (appt.status === "cancelled") return { ok: false, error: "Ce rendez-vous est annulé." };
  if (status !== "confirmed" && Date.parse(appt.starts_at) > Date.now()) {
    return { ok: false, error: "On ne peut pointer un rendez-vous qu'une fois l'heure arrivée." };
  }
  check(await db().from("appointments").update({ status }).eq("id", appt.id), "pointage");
  return { ok: true };
}

// Le client confirme sa présence depuis le lien du SMS
export async function confirmPresence(appt: AppointmentFull): Promise<Result> {
  if (appt.status !== "confirmed") return { ok: false, error: "Ce rendez-vous n'est plus actif." };
  check(
    await db()
      .from("appointments")
      .update({ client_confirmed_at: new Date().toISOString() })
      .eq("id", appt.id),
    "confirmation",
  );
  return { ok: true };
}

export function isFuture(appt: { starts_at: string }) {
  return Date.parse(appt.starts_at) > now("UTC").toMillis();
}
```

#### 4.17 `src/lib/waitlist.ts`

Liste d'attente : inscription et proposition automatique.

```ts
// Liste d'attente.
// Règle choisie (la plus simple et la plus juste) : quand une place se
// libère un jour donné, TOUTES les personnes en attente pour ce jour (et
// pour qui la prestation tient dans la place libérée) reçoivent un SMS.
// La première qui clique et réserve obtient la place.
import { db, check, PG_UNIQUE } from "./supabase";
import { getCatalog } from "./business";
import { getAvailability } from "./planning";
import { todayISO } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import type { Business, WaitlistEntry } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT = "*, customer:customers(id, name, phone)";

export async function joinWaitlist(input: {
  business: Business;
  serviceId: string;
  staffId: string | null;
  dateISO: string;
  name: string;
  phone: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { business } = input;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === input.serviceId && s.active);
  if (!service) return { ok: false, error: "Prestation inconnue." };
  if (input.dateISO < todayISO(business.timezone)) return { ok: false, error: "Cette date est passée." };

  const customer = check(
    await db()
      .from("customers")
      .upsert(
        { business_id: business.id, name: input.name, phone: input.phone },
        { onConflict: "business_id,phone" },
      )
      .select("id, name, phone")
      .single(),
    "client",
  ) as { id: string; name: string; phone: string };

  const { data, error } = await db()
    .from("waitlist")
    .insert({
      business_id: business.id,
      customer_id: customer.id,
      service_id: service.id,
      staff_id: input.staffId,
      desired_date: input.dateISO,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === PG_UNIQUE) {
      return { ok: false, error: "Vous êtes déjà sur la liste d'attente pour ce jour et cette prestation." };
    }
    throw new Error(`Erreur liste d'attente : ${error.message}`);
  }

  await sendSms({
    businessId: business.id,
    to: customer.phone,
    toName: customer.name,
    kind: "waitlist_joined",
    waitlistId: data.id,
    body: smsTemplates.waitlistJoined({ business, dateISO: input.dateISO, serviceName: service.name }),
  });
  return { ok: true };
}

// À appeler dès qu'une place se libère ce jour-là (annulation, déplacement,
// suppression d'un blocage). Renvoie le nombre de personnes prévenues.
export async function notifyWaitlist(business: Business, dateISO: string): Promise<number> {
  if (dateISO < todayISO(business.timezone)) return 0;

  const entries = check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .eq("desired_date", dateISO)
      .in("status", ["waiting", "offered"])
      .order("created_at"),
    "liste d'attente",
  ) as WaitlistEntry[];

  const catalog = await getCatalog(business.id);
  let notified = 0;

  for (const entry of entries) {
    const service = catalog.services.find((s) => s.id === entry.service_id);
    if (!service) continue;
    const { days } = await getAvailability({
      business,
      serviceId: entry.service_id,
      fromISO: dateISO,
      days: 1,
      staffId: entry.staff_id,
    });
    if (!days[0] || days[0].slots.length === 0) continue; // la place libérée ne convient pas

    check(
      await db()
        .from("waitlist")
        .update({ status: "offered", offered_at: new Date().toISOString() })
        .eq("id", entry.id),
      "liste d'attente",
    );
    await sendSms({
      businessId: business.id,
      to: entry.customer.phone,
      toName: entry.customer.name,
      kind: "waitlist_offer",
      waitlistId: entry.id,
      body: smsTemplates.waitlistOffer({
        business,
        dateISO,
        serviceName: service.name,
        token: entry.public_token,
      }),
    });
    notified++;
  }
  return notified;
}

export async function getWaitlistByToken(business: Business, token: string) {
  if (!UUID.test(token)) return null;
  const row = check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .eq("public_token", token)
      .maybeSingle(),
    "liste d'attente",
  );
  return (row as WaitlistEntry | null) ?? null;
}

export async function listWaitlist(business: Business, fromISO: string) {
  return check(
    await db()
      .from("waitlist")
      .select(SELECT)
      .eq("business_id", business.id)
      .gte("desired_date", fromISO)
      .order("desired_date")
      .order("created_at"),
    "liste d'attente",
  ) as WaitlistEntry[];
}

export async function setWaitlistStatus(
  id: string,
  status: WaitlistEntry["status"],
  appointmentId?: string,
) {
  check(
    await db()
      .from("waitlist")
      .update({ status, ...(appointmentId ? { appointment_id: appointmentId } : {}) })
      .eq("id", id),
    "liste d'attente",
  );
}
```

#### 4.18 `src/lib/reminders.ts`

Rappels de la veille et du jour même.

```ts
// Rappels automatiques anti-no-show (simulés).
//  - Rappel de la veille : envoyé la veille à 18 h (réglable dans la table businesses)
//  - Rappel du jour même : envoyé le matin à 8 h (réglable aussi)
// Un rappel n'est jamais envoyé deux fois (règle dans la base de données).
import { DateTime } from "luxon";
import { db, check } from "./supabase";
import { getCatalog } from "./business";
import { loadAppointments } from "./planning";
import { addDays, dayStart, now, todayISO, toLocal } from "./dates";
import { sendSms } from "./sms";
import { smsTemplates } from "./sms-templates";
import type { AppointmentFull, Business, Message } from "./types";

export type ReminderKind = "reminder_day_before" | "reminder_same_day";

export type PlannedReminder = {
  appointment: AppointmentFull;
  kind: ReminderKind;
  scheduledFor: DateTime;
  status: "sent" | "due" | "scheduled" | "too_late";
  body: string;
  sentAt: string | null;
};

// Heure d'envoi prévue d'un rappel
function scheduledFor(business: Business, appt: AppointmentFull, kind: ReminderKind): DateTime {
  const apptDay = toLocal(appt.starts_at, business.timezone).toISODate()!;
  if (kind === "reminder_day_before") {
    return dayStart(addDays(apptDay, -1), business.timezone).set({ hour: business.reminder_day_before_hour });
  }
  return dayStart(apptDay, business.timezone).set({ hour: business.reminder_same_day_hour });
}

async function buildBody(business: Business, appt: AppointmentFull, kind: ReminderKind) {
  const catalog = await getCatalog(business.id);
  const ctx = {
    business,
    startsAt: appt.starts_at,
    serviceName: catalog.services.find((s) => s.id === appt.service_id)?.name ?? "Prestation",
    staffName: catalog.staff.find((s) => s.id === appt.staff_id)?.name ?? "",
    token: appt.public_token,
  };
  return kind === "reminder_day_before"
    ? smsTemplates.reminderDayBefore(ctx)
    : smsTemplates.reminderSameDay(ctx);
}

// Tous les rappels qui concernent les RDV d'aujourd'hui et de demain
export async function listPlannedReminders(business: Business): Promise<PlannedReminder[]> {
  const today = todayISO(business.timezone);
  const appts = (await loadAppointments(business, today, addDays(today, 2))).filter(
    (a) => a.status === "confirmed",
  );
  if (appts.length === 0) return [];

  const sent = check(
    await db()
      .from("messages")
      .select("appointment_id, kind, for_starts_at, sent_at")
      .in(
        "appointment_id",
        appts.map((a) => a.id),
      )
      .in("kind", ["reminder_day_before", "reminder_same_day"]),
    "messages",
  ) as Pick<Message, "appointment_id" | "kind" | "for_starts_at" | "sent_at">[];

  const nowMs = Date.now();
  const list: PlannedReminder[] = [];
  for (const appt of appts) {
    for (const kind of ["reminder_day_before", "reminder_same_day"] as ReminderKind[]) {
      const when = scheduledFor(business, appt, kind);
      const msg = sent.find(
        (m) =>
          m.appointment_id === appt.id &&
          m.kind === kind &&
          m.for_starts_at !== null &&
          Date.parse(m.for_starts_at) === Date.parse(appt.starts_at),
      );
      let status: PlannedReminder["status"];
      if (msg) status = "sent";
      else if (Date.parse(appt.starts_at) <= nowMs) status = "too_late";
      else if (when.toMillis() <= nowMs) status = "due";
      else status = "scheduled";

      list.push({
        appointment: appt,
        kind,
        scheduledFor: when,
        status,
        body: await buildBody(business, appt, kind),
        sentAt: msg?.sent_at ?? null,
      });
    }
  }
  return list.sort((a, b) => a.scheduledFor.toMillis() - b.scheduledFor.toMillis());
}

async function sendOne(business: Business, appt: AppointmentFull, kind: ReminderKind) {
  const result = await sendSms({
    businessId: business.id,
    to: appt.customer.phone,
    toName: appt.customer.name,
    kind,
    appointmentId: appt.id,
    forStartsAt: appt.starts_at,
    body: await buildBody(business, appt, kind),
  });
  return result.sent;
}

// Envoi des rappels.
//  "veille" : rappels pour tous les RDV de DEMAIN (tâche planifiée du soir)
//  "jour"   : rappels pour les RDV d'AUJOURD'HUI pas encore commencés (tâche du matin)
//  "dus"    : uniquement les rappels dont l'heure d'envoi est passée
export async function sendReminders(
  business: Business,
  mode: "veille" | "jour" | "dus",
): Promise<{ sent: number }> {
  let sent = 0;
  const today = todayISO(business.timezone);

  if (mode === "dus") {
    for (const r of await listPlannedReminders(business)) {
      if (r.status === "due" && (await sendOne(business, r.appointment, r.kind))) sent++;
    }
    return { sent };
  }

  const day = mode === "veille" ? addDays(today, 1) : today;
  const kind: ReminderKind = mode === "veille" ? "reminder_day_before" : "reminder_same_day";
  const appts = (await loadAppointments(business, day, addDays(day, 1))).filter(
    (a) => a.status === "confirmed" && Date.parse(a.starts_at) > now(business.timezone).toMillis(),
  );
  for (const appt of appts) {
    if (await sendOne(business, appt, kind)) sent++;
  }
  return { sent };
}
```

#### 4.19 `src/lib/auth.ts`

Connexion à l'espace pro.

```ts
// Connexion à l'espace pro.
// Choix simple pour une démo : un seul mot de passe (PRO_PASSWORD dans
// .env.local). Une fois connecté, le navigateur garde un "cookie" signé
// pendant 7 jours. Changer le mot de passe déconnecte tout le monde.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "./env";

const COOKIE = "rdv_pro_session";

function expectedToken(): string {
  return createHmac("sha256", env.sessionSecret).update(`pro:${env.proPassword}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function isPro(): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  return !!value && safeEqual(value, expectedToken());
}

// À appeler en haut de chaque page et action réservée au pro
export async function requirePro(): Promise<void> {
  if (!(await isPro())) redirect("/connexion");
}

export async function logIn(password: string): Promise<boolean> {
  if (!safeEqual(password, env.proPassword)) return false;
  (await cookies()).set(COOKIE, expectedToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return true;
}

export async function logOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
```

#### 4.20 `src/lib/stats.ts`

Chiffres du tableau de bord.

```ts
// Chiffres du tableau de bord.
import { DateTime } from "luxon";
import { db } from "./supabase";
import { getCatalog } from "./business";
import { openIntervals, totalMinutes } from "./availability";
import { loadAppointments, loadTimeOff } from "./planning";
import { addDays, rangeUtc, todayISO, toLocal } from "./dates";
import type { Business } from "./types";

export type Period = "semaine" | "mois" | "30j";

export function periodRange(business: Business, period: Period) {
  const today = todayISO(business.timezone);
  const d = DateTime.fromISO(today);
  if (period === "mois") {
    return {
      from: d.startOf("month").toISODate()!,
      to: d.endOf("month").plus({ days: 1 }).startOf("day").toISODate()!,
      label: "Ce mois-ci",
    };
  }
  if (period === "30j") {
    return { from: addDays(today, -29), to: addDays(today, 1), label: "30 derniers jours" };
  }
  return {
    from: d.startOf("week").toISODate()!,
    to: d.startOf("week").plus({ days: 7 }).toISODate()!,
    label: "Cette semaine",
  };
}

export async function getStats(business: Business, period: Period) {
  const { from, to, label } = periodRange(business, period);
  const catalog = await getCatalog(business.id);
  const [appts, timeOff] = await Promise.all([
    loadAppointments(business, from, to),
    loadTimeOff(business, from, to),
  ]);

  const active = appts.filter((a) => a.status !== "cancelled");
  const minutes = (a: { starts_at: string; ends_at: string }) =>
    (Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60000;

  // Temps d'ouverture disponible (tous employés actifs, congés déduits)
  const perDay: { date: string; open: number; booked: number; count: number }[] = [];
  for (let day = from; day < to; day = addDays(day, 1)) {
    let open = 0;
    for (const s of catalog.staff.filter((x) => x.active)) {
      open += totalMinutes(
        openIntervals({ staffId: s.id, dateISO: day, zone: business.timezone, hours: catalog.hours, timeOff }),
      );
    }
    const ofDay = active.filter((a) => toLocal(a.starts_at, business.timezone).toISODate() === day);
    perDay.push({ date: day, open, booked: ofDay.reduce((s, a) => s + minutes(a), 0), count: ofDay.length });
  }

  const openMinutes = perDay.reduce((s, d) => s + d.open, 0);
  const bookedMinutes = perDay.reduce((s, d) => s + d.booked, 0);
  const past = active.filter((a) => Date.parse(a.starts_at) <= Date.now());
  const noShows = past.filter((a) => a.status === "no_show");
  const sum = (list: { price_cents: number }[]) => list.reduce((s, a) => s + a.price_cents, 0);

  const { start, end } = rangeUtc(from, to, business.timezone);
  const { count: remindersSent } = await db()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .in("kind", ["reminder_day_before", "reminder_same_day"])
    .gte("sent_at", start)
    .lt("sent_at", end);

  return {
    label,
    from,
    to,
    appointments: active.length,
    fillRate: openMinutes > 0 ? bookedMinutes / openMinutes : 0,
    noShows: noShows.length,
    noShowRate: past.length > 0 ? noShows.length / past.length : 0,
    toCheck: past.filter((a) => a.status === "confirmed").length,
    revenueBooked: sum(active.filter((a) => a.status !== "no_show")),
    revenueDone: sum(active.filter((a) => a.status === "completed")),
    revenueLostNoShow: sum(noShows),
    clientCancellations: appts.filter((a) => a.status === "cancelled" && a.cancelled_by === "client").length,
    waitlistRebooked: active.filter((a) => a.source === "waitlist").length,
    remindersSent: remindersSent ?? 0,
    perDay,
  };
}

// Nombre de personnes en attente à partir d'aujourd'hui
export async function countWaiting(business: Business) {
  const { count } = await db()
    .from("waitlist")
    .select("id", { count: "exact", head: true })
    .eq("business_id", business.id)
    .gte("desired_date", todayISO(business.timezone))
    .in("status", ["waiting", "offered"]);
  return count ?? 0;
}
```

#### 4.21 `src/lib/demo.ts`

Générateur de données de démo.

```ts
// Générateur de données de démo : remplit l'agenda avec des clients et
// rendez-vous fictifs (3 semaines passées + 2 semaines à venir) pour que le
// tableau de bord et l'agenda soient parlants pendant une présentation.
// Il utilise le même moteur de créneaux que la vraie réservation : aucun
// rendez-vous ne tombe sur une fermeture ou un autre rendez-vous.
import { DateTime } from "luxon";
import { db, check } from "./supabase";
import { getCatalog } from "./business";
import { freeIntervals, openIntervals, slotStarts, totalMinutes } from "./availability";
import { loadTimeOff } from "./planning";
import { addDays, dayStart, todayISO } from "./dates";
import { smsTemplates } from "./sms-templates";
import type { Appointment, Business, MessageKind } from "./types";

const FIRST_NAMES = [
  "Léa", "Hugo", "Chloé", "Lucas", "Manon", "Nathan", "Inès", "Louis", "Jade", "Gabriel",
  "Sarah", "Arthur", "Emma", "Jules", "Camille", "Adam", "Lina", "Raphaël", "Zoé", "Tom",
  "Alice", "Noah", "Louise", "Ethan", "Rose", "Théo", "Anna", "Sacha", "Mila", "Paul",
];
const LAST_NAMES = [
  "Martin", "Bernard", "Petit", "Durand", "Leroy", "Moreau", "Simon", "Laurent", "Michel", "Garcia",
  "Roux", "Fournier", "Girard", "Bonnet", "Dupont", "Lambert", "Fontaine", "Rousseau", "Vincent", "Muller",
];

// Générateur pseudo-aléatoire reproductible
function randomGenerator(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Efface tous les clients, rendez-vous, SMS et listes d'attente du commerce
// (les prestations, horaires et fermetures sont conservés).
export async function resetDemo(business: Business) {
  for (const table of ["messages", "waitlist", "appointments", "customers"]) {
    check(await db().from(table).delete().eq("business_id", business.id), `effacement ${table}`);
  }
}

export async function generateDemo(business: Business) {
  await resetDemo(business);
  const zone = business.timezone;
  const random = randomGenerator(42);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const catalog = await getCatalog(business.id);
  const staff = catalog.staff.filter((s) => s.active);
  const services = catalog.services.filter((s) => s.active);
  const nowMs = Date.now();
  const today = todayISO(zone);

  // 1. Clients fictifs (numéros 06 39 98 xx xx réservés à la fiction)
  const customerRows = Array.from({ length: 40 }, (_, i) => ({
    business_id: business.id,
    name: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[(i * 7) % LAST_NAMES.length]}`,
    phone: `+336399800${String(10 + i).padStart(2, "0")}`,
  }));
  const customers = check(
    await db().from("customers").insert(customerRows).select("id, name, phone"),
    "clients démo",
  ) as { id: string; name: string; phone: string }[];

  // 2. Rendez-vous, jour par jour
  const from = addDays(today, -21);
  const to = addDays(today, 15);
  const timeOff = await loadTimeOff(business, from, to);
  const placed: Appointment[] = [];

  // Un jour "complet" dans quelques jours, pour montrer la liste d'attente
  let fullDay: string | null = null;
  for (let i = 2; i < 14 && !fullDay; i++) {
    const day = addDays(today, i);
    const allOpen = staff.every(
      (s) => totalMinutes(openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff })) > 0,
    );
    if (allOpen) fullDay = day;
  }

  for (let day = from; day < to; day = addDays(day, 1)) {
    const offset = DateTime.fromISO(day).diff(DateTime.fromISO(today), "days").days;
    // Taux de remplissage visé : ~80 % dans le passé, de moins en moins loin dans le futur
    const target = day === fullDay ? 1 : offset < 0 ? 0.7 + random() * 0.2 : Math.max(0.2, 0.8 - offset * 0.05);

    for (const s of staff) {
      const open = totalMinutes(openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff }));
      if (open === 0) continue;
      const doable = services.filter((sv) => s.serviceIds.includes(sv.id));
      let booked = 0;

      for (let guard = 0; guard < 60 && booked / open < target; guard++) {
        const free = freeIntervals({
          staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff, appointments: placed,
        });
        // On essaie les prestations dans un ordre aléatoire jusqu'à en trouver une qui tient
        const order = [...doable].sort(() => random() - 0.5);
        let done = false;
        for (const service of order) {
          const starts = slotStarts({
            free, dateISO: day, zone, stepMinutes: business.slot_step_minutes,
            durationMinutes: service.duration_minutes, notBefore: -Infinity,
          });
          if (starts.length === 0) continue;
          const start = day === fullDay ? starts[0] : pick(starts);
          placed.push({
            id: `tmp-${placed.length}`,
            staff_id: s.id,
            service_id: service.id,
            customer_id: pick(customers).id,
            starts_at: new Date(start).toISOString(),
            ends_at: new Date(start + service.duration_minutes * 60000).toISOString(),
            status: "confirmed",
            price_cents: service.price_cents,
          } as Appointment);
          booked += service.duration_minutes;
          done = true;
          break;
        }
        if (!done) break; // plus rien ne tient dans cette journée
      }
    }
  }

  // 3. Statuts réalistes : passé = venu / absent / annulé ; futur = confirmé
  const rows = placed.map((a) => {
    const start = Date.parse(a.starts_at);
    const isPast = start < nowMs;
    const isFullDay = DateTime.fromMillis(start).setZone(zone).toISODate() === fullDay;
    const r = random();
    let created = start - (1 + Math.floor(random() * 10)) * 86400000 - Math.floor(random() * 36000000);
    if (created > nowMs) created = nowMs - Math.floor(random() * 3 * 86400000) - 3600000;

    let status: Appointment["status"] = "confirmed";
    let cancelled_by: string | null = null;
    if (isPast) {
      if (r < 0.06) { status = "cancelled"; cancelled_by = "client"; }
      else if (r < 0.11) status = "no_show";
      else status = "completed";
    } else if (!isFullDay && r < 0.04) {
      status = "cancelled";
      cancelled_by = "client";
    }
    return {
      business_id: business.id,
      staff_id: a.staff_id,
      service_id: a.service_id,
      customer_id: a.customer_id,
      starts_at: a.starts_at,
      ends_at: a.ends_at,
      status,
      price_cents: a.price_cents,
      source: isPast && r > 0.97 ? "waitlist" : r > 0.7 ? "pro" : "online",
      cancelled_by,
      cancelled_at: cancelled_by ? new Date(Math.min(start - 86400000, nowMs)).toISOString() : null,
      client_confirmed_at: !isPast && status === "confirmed" && r > 0.5 ? new Date(created + 3600000).toISOString() : null,
      created_at: new Date(created).toISOString(),
    };
  });

  const inserted: (Appointment & { customer_id: string })[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    inserted.push(
      ...(check(
        await db().from("appointments").insert(rows.slice(i, i + 200)).select("*"),
        "rendez-vous démo",
      ) as Appointment[]),
    );
  }

  // 4. Historique des SMS simulés (confirmations + rappels déjà partis)
  const messages: Record<string, unknown>[] = [];
  for (const a of inserted) {
    const customer = customers.find((c) => c.id === a.customer_id)!;
    const ctx = {
      business,
      startsAt: a.starts_at,
      serviceName: catalog.services.find((s) => s.id === a.service_id)!.name,
      staffName: catalog.staff.find((s) => s.id === a.staff_id)!.name,
      token: a.public_token,
    };
    const add = (kind: MessageKind, body: string, at: number, forStartsAt?: string) =>
      messages.push({
        business_id: business.id, appointment_id: a.id, kind, to_phone: customer.phone,
        to_name: customer.name, body, status: "simulated", for_starts_at: forStartsAt ?? null,
        sent_at: new Date(at).toISOString(), created_at: new Date(at).toISOString(),
      });

    const created = Date.parse(a.created_at);
    add("confirmation", smsTemplates.confirmation(ctx), created);

    const day = DateTime.fromISO(a.starts_at).setZone(zone).toISODate()!;
    const reminders: [MessageKind, number, string][] = [
      ["reminder_day_before", dayStart(addDays(day, -1), zone).set({ hour: business.reminder_day_before_hour }).toMillis(), smsTemplates.reminderDayBefore(ctx)],
      ["reminder_same_day", dayStart(day, zone).set({ hour: business.reminder_same_day_hour }).toMillis(), smsTemplates.reminderSameDay(ctx)],
    ];
    const cancelledAt = a.cancelled_at ? Date.parse(a.cancelled_at) : Infinity;
    for (const [kind, at, body] of reminders) {
      if (at > created && at <= nowMs && at < cancelledAt && at < Date.parse(a.starts_at)) {
        add(kind, body, at, a.starts_at);
      }
    }
    if (a.status === "cancelled") add("cancelled", smsTemplates.cancelled(ctx), cancelledAt);
  }
  for (let i = 0; i < messages.length; i += 500) {
    check(await db().from("messages").insert(messages.slice(i, i + 500)), "SMS démo");
  }

  // 5. Deux personnes en liste d'attente pour le jour complet
  if (fullDay) {
    const forHomme = services.find((s) => s.name.toLowerCase().includes("homme")) ?? services[0];
    const forFemme = services.find((s) => s.name.toLowerCase().includes("femme")) ?? services[0];
    check(
      await db().from("waitlist").insert([
        { business_id: business.id, customer_id: customers[38].id, service_id: forHomme.id, desired_date: fullDay },
        { business_id: business.id, customer_id: customers[39].id, service_id: forFemme.id, desired_date: fullDay },
      ]),
      "liste d'attente démo",
    );
  }

  return { appointments: inserted.length, messages: messages.length, fullDay };
}
```

### Éléments d'interface (dossier src/components)

#### 4.22 `src/components/ui.tsx`

Petits éléments réutilisés (messages, badges, cartes).

```tsx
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
```

#### 4.23 `src/components/SubmitButton.tsx`

Bouton qui se bloque pendant l'envoi (évite les doubles clics).

```tsx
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
```

#### 4.24 `src/components/booking/BookingFlow.tsx`

Le parcours de réservation du client, étape par étape.

```tsx
"use client";
// Le parcours de réservation, étape par étape, dans le navigateur du client :
// 1. prestation  2. (employé) + jour  3. créneau  4. nom + téléphone
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DateTime } from "luxon";
import { bookAction, fetchAvailability } from "@/app/reserver/actions";
import { WaitlistForm } from "./WaitlistForm";
import type { DaySlots } from "@/lib/types";

type ServiceInfo = {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_cents: number;
};
type StaffInfo = { id: string; name: string; color: string; serviceIds: string[] };

const price = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`);
const day = (iso: string, format: string) => DateTime.fromISO(iso).setLocale("fr").toFormat(format);
const hourLabel = (hhmm: string) => hhmm.replace(":", "h");

export function BookingFlow({ services, staff }: { services: ServiceInfo[]; staff: StaffInfo[] }) {
  const router = useRouter();
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [days, setDays] = useState<DaySlots[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const possibleStaff = service ? staff.filter((s) => s.serviceIds.includes(service.id)) : [];
  const selectedDay = days?.find((d) => d.date === date) ?? null;

  // Charge les créneaux libres quand la prestation ou l'employé change
  function loadSlots(keepDate = false) {
    if (!serviceId) return;
    startLoading(async () => {
      const result = await fetchAvailability(serviceId, staffId);
      setDays(result);
      setTime(null);
      if (!keepDate || !result.some((d) => d.date === date)) {
        setDate(result.find((d) => d.slots.length > 0)?.date ?? result[0]?.date ?? null);
      }
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => loadSlots(), [serviceId, staffId]);

  function book(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !date || !time) return;
    setError(null);
    startSending(async () => {
      const result = await bookAction({ serviceId, staffId, date, time, name, phone });
      if (result.ok) {
        router.push(`/rdv/${result.token}?nouveau=1`);
      } else {
        setError(result.error);
        loadSlots(true); // le créneau a peut-être été pris : on rafraîchit
      }
    });
  }

  const morning = selectedDay?.slots.filter((s) => s.time < "12:00") ?? [];
  const afternoon = selectedDay?.slots.filter((s) => s.time >= "12:00") ?? [];

  return (
    <div className="space-y-6">
      {/* ---------- 1. Prestation ---------- */}
      <section>
        <h2 className="mb-2 font-semibold">1. Choisissez une prestation</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setServiceId(s.id);
                setStaffId(null);
                setDays(null);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                s.id === serviceId ? "border-brand-600 bg-brand-50 ring-2 ring-brand-200" : "border-stone-200 bg-white hover:border-stone-400"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="font-medium">{s.name}</span>
                <span className="font-semibold">{price(s.price_cents)}</span>
              </div>
              <p className="text-xs text-stone-500">
                {duration(s.duration_minutes)}
                {s.description && ` · ${s.description}`}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- 2. Employé + jour ---------- */}
      {service && (
        <section>
          <h2 className="mb-2 font-semibold">2. Choisissez un jour</h2>
          {possibleStaff.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-stone-500">Avec :</span>
              {[{ id: null, name: "Peu importe", color: "#78716c" }, ...possibleStaff].map((s) => (
                <button
                  key={s.id ?? "any"}
                  type="button"
                  onClick={() => setStaffId(s.id)}
                  className={`rounded-full border px-3 py-1 ${
                    staffId === s.id ? "border-stone-800 bg-stone-800 text-white" : "border-stone-300 bg-white"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {loading && !days && <p className="text-sm text-stone-500">Recherche des créneaux libres…</p>}
          {days && (
            <div className={`flex gap-2 overflow-x-auto pb-2 ${loading ? "opacity-50" : ""}`}>
              {days.map((d) => {
                const full = !d.closed && d.slots.length === 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={d.closed}
                    onClick={() => {
                      setDate(d.date);
                      setTime(null);
                    }}
                    className={`min-w-[4.5rem] shrink-0 rounded-xl border px-2 py-2 text-center text-sm transition ${
                      d.date === date
                        ? "border-brand-600 bg-brand-600 text-white"
                        : d.closed
                          ? "cursor-not-allowed border-stone-100 bg-stone-100 text-stone-400"
                          : "border-stone-200 bg-white hover:border-stone-400"
                    }`}
                  >
                    <div className="text-xs capitalize">{day(d.date, "ccc")}</div>
                    <div className="text-lg font-semibold">{day(d.date, "d")}</div>
                    <div className="text-[10px] capitalize">{day(d.date, "LLL")}</div>
                    <div className="mt-0.5 text-[10px]">{d.closed ? "Fermé" : full ? "Complet" : `${d.slots.length} dispo`}</div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---------- 3. Créneau ---------- */}
      {service && selectedDay && (
        <section>
          <h2 className="mb-2 font-semibold first-letter:uppercase">
            3. Choisissez un horaire — {day(selectedDay.date, "cccc d LLLL")}
          </h2>
          {selectedDay.slots.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="mb-3 text-sm text-amber-900">
                Plus aucune place ce jour-là pour cette prestation. Inscrivez-vous sur la liste d&apos;attente : nous vous
                prévenons par SMS si une place se libère.
              </p>
              <WaitlistForm serviceId={service.id} staffId={staffId} date={selectedDay.date} />
            </div>
          ) : (
            <>
              {[
                ["Matin", morning],
                ["Après-midi", afternoon],
              ].map(([label, list]) =>
                (list as DaySlots["slots"]).length === 0 ? null : (
                  <div key={label as string} className="mb-3">
                    <p className="mb-1 text-xs uppercase tracking-wide text-stone-500">{label as string}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {(list as DaySlots["slots"]).map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          onClick={() => setTime(s.time)}
                          className={`rounded-lg border py-2 text-sm font-medium ${
                            s.time === time ? "border-brand-600 bg-brand-600 text-white" : "border-stone-200 bg-white hover:border-brand-500"
                          }`}
                        >
                          {hourLabel(s.time)}
                        </button>
                      ))}
                    </div>
                  </div>
                ),
              )}
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-stone-500 hover:text-stone-800">
                  Aucun horaire ne vous convient ? Rejoindre la liste d&apos;attente pour ce jour
                </summary>
                <div className="mt-3 rounded-xl border border-stone-200 bg-white p-4">
                  <WaitlistForm serviceId={service.id} staffId={staffId} date={selectedDay.date} />
                </div>
              </details>
            </>
          )}
        </section>
      )}

      {/* ---------- 4. Coordonnées ---------- */}
      {service && selectedDay && time && (
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="mb-1 font-semibold">4. Vos coordonnées</h2>
          <p className="mb-4 text-sm text-stone-600">
            <span className="first-letter:uppercase">{day(selectedDay.date, "cccc d LLLL")}</span> à {hourLabel(time)} —{" "}
            {service.name} ({duration(service.duration_minutes)}, {price(service.price_cents)})
          </p>
          <form onSubmit={book} className="space-y-3">
            <label className="block text-sm">
              Nom et prénom
              <input
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              Téléphone mobile (pour la confirmation et les rappels par SMS)
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                placeholder="06 12 34 56 78"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"
              />
            </label>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-lg bg-brand-600 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {sending ? "Réservation en cours…" : "Confirmer le rendez-vous"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
```

#### 4.25 `src/components/booking/WaitlistForm.tsx`

Formulaire d'inscription à la liste d'attente.

```tsx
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
```

#### 4.26 `src/components/pro/ProNav.tsx`

Menu de l'espace pro.

```tsx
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
```

### Pages publiques (dossier src/app)

#### 4.27 `src/app/globals.css`

REMPLACER le fichier existant. Styles et couleurs de la marque.

```css
@import "tailwindcss";

/* Couleurs de la marque : changez-les ici pour un autre client */
@theme {
  --color-brand-50: #fdf2f8;
  --color-brand-100: #fce7f3;
  --color-brand-200: #fbcfe8;
  --color-brand-500: #db2777;
  --color-brand-600: #be185d;
  --color-brand-700: #9d174d;
  --font-sans: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
}

body {
  background: #fafaf9;
  color: #1c1917;
}
```

#### 4.28 `src/app/layout.tsx`

REMPLACER le fichier existant. Cadre commun à toutes les pages.

```tsx
import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Prise de rendez-vous en ligne",
  description: "Réservez votre rendez-vous en quelques clics",
};

// Toutes les pages sont calculées à chaque visite : données toujours à jour.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
```

#### 4.29 `src/app/page.tsx`

REMPLACER le fichier existant. Page d'accueil du salon.

```tsx
// Page d'accueil publique du commerce.
import Link from "next/link";
import { getBusiness, getCatalog, openingHoursSummary } from "@/lib/business";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { DemoBanner } from "@/components/ui";

export default async function HomePage() {
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const services = catalog.services.filter((s) => s.active);
  const hours = openingHoursSummary(catalog);

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <header className="text-center">
          <p className="text-sm uppercase tracking-widest text-brand-600">Prise de rendez-vous en ligne</p>
          <h1 className="mt-2 text-4xl font-bold">{business.name}</h1>
          {business.tagline && <p className="mt-2 text-stone-600">{business.tagline}</p>}
          <p className="mt-1 text-sm text-stone-500">
            {[business.address, business.city].filter(Boolean).join(", ")}
            {business.phone && <> · {fmtPhone(business.phone)}</>}
          </p>
          <Link
            href="/reserver"
            className="mt-6 inline-block rounded-full bg-brand-600 px-8 py-3 font-semibold text-white shadow hover:bg-brand-700"
          >
            Prendre rendez-vous
          </Link>
        </header>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold">Prestations</h2>
            <ul className="divide-y divide-stone-100">
              {services.map((s) => (
                <li key={s.id} className="flex items-baseline justify-between gap-4 py-2">
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-stone-500">{fmtDuration(s.duration_minutes)}</p>
                  </div>
                  <p className="font-semibold">{fmtPrice(s.price_cents)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold">Horaires</h2>
            <ul className="space-y-1.5 text-sm">
              {hours.map((h) => (
                <li key={h.day} className="flex justify-between gap-4">
                  <span className="text-stone-600">{h.day}</span>
                  <span className={h.text === "Fermé" ? "text-stone-400" : "font-medium"}>{h.text}</span>
                </li>
              ))}
            </ul>
            <h2 className="mb-2 mt-6 text-lg font-semibold">L&apos;équipe</h2>
            <ul className="space-y-1 text-sm">
              {catalog.staff
                .filter((s) => s.active)
                .map((s) => (
                  <li key={s.id}>
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    <span className="font-medium">{s.name}</span>
                    {s.role_label && <span className="text-stone-500"> — {s.role_label}</span>}
                  </li>
                ))}
            </ul>
          </section>
        </div>

        <footer className="mt-12 text-center text-xs text-stone-400">
          <Link href="/pro" className="hover:text-stone-600">
            Espace professionnel
          </Link>
        </footer>
      </main>
    </>
  );
}
```

#### 4.30 `src/app/reserver/page.tsx`

Page de réservation.

```tsx
// Page publique de réservation.
import Link from "next/link";
import { getBusiness, getCatalog } from "@/lib/business";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { DemoBanner } from "@/components/ui";

export default async function ReserverPage() {
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);

  // On n'envoie au navigateur que ce qui est utile (rien de secret)
  const services = catalog.services
    .filter((s) => s.active)
    .map(({ id, name, description, duration_minutes, price_cents }) => ({
      id, name, description, duration_minutes, price_cents,
    }));
  const staff = catalog.staff
    .filter((s) => s.active)
    .map(({ id, name, color, serviceIds }) => ({ id, name, color, serviceIds }));

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-2xl px-4 py-8">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>
        <h1 className="mb-6 mt-2 text-2xl font-bold">Prendre rendez-vous</h1>
        <BookingFlow services={services} staff={staff} />
      </main>
    </>
  );
}
```

#### 4.31 `src/app/reserver/actions.ts`

Code serveur de la réservation (créneaux, réserver, liste d'attente).

```ts
"use server";
// Actions exécutées sur le serveur quand le client utilise la page de réservation.
// Le navigateur ne parle jamais directement à la base : il passe par ici.
import { z } from "zod";
import { getBusiness } from "@/lib/business";
import { getAvailability } from "@/lib/planning";
import { createBooking } from "@/lib/booking";
import { joinWaitlist } from "@/lib/waitlist";
import { normalizePhone } from "@/lib/format";
import { isDayISO, isTimeHHMM, todayISO } from "@/lib/dates";
import type { DaySlots } from "@/lib/types";

const id = z.string().uuid();
const person = {
  name: z.string().trim().min(2, "Indiquez votre nom.").max(80, "Nom trop long."),
  phone: z.string().trim().min(6, "Indiquez votre téléphone.").max(30),
};

// Créneaux libres des prochains jours pour une prestation
export async function fetchAvailability(serviceId: string, staffId: string | null): Promise<DaySlots[]> {
  if (!id.safeParse(serviceId).success) return [];
  if (staffId !== null && !id.safeParse(staffId).success) return [];
  const business = await getBusiness();
  const { days } = await getAvailability({
    business,
    serviceId,
    staffId,
    fromISO: todayISO(business.timezone),
    days: business.max_days_ahead + 1,
  });
  return days;
}

const bookingSchema = z.object({
  serviceId: id,
  staffId: id.nullable(),
  date: z.string().refine(isDayISO, "Date invalide."),
  time: z.string().refine(isTimeHHMM, "Heure invalide."),
  ...person,
});

export async function bookAction(
  input: z.infer<typeof bookingSchema>,
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Ce numéro de téléphone ne semble pas valide." };

  const result = await createBooking({
    business: await getBusiness(),
    serviceId: parsed.data.serviceId,
    staffId: parsed.data.staffId,
    dateISO: parsed.data.date,
    time: parsed.data.time,
    name: parsed.data.name,
    phone,
    source: "online",
  });
  return result.ok ? { ok: true, token: result.token } : result;
}

const waitlistSchema = z.object({
  serviceId: id,
  staffId: id.nullable(),
  date: z.string().refine(isDayISO, "Date invalide."),
  ...person,
});

export async function joinWaitlistAction(
  input: z.infer<typeof waitlistSchema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = waitlistSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "Ce numéro de téléphone ne semble pas valide." };

  return joinWaitlist({
    business: await getBusiness(),
    serviceId: parsed.data.serviceId,
    staffId: parsed.data.staffId,
    dateISO: parsed.data.date,
    name: parsed.data.name,
    phone,
  });
}
```

#### 4.32 `src/app/rdv/[token]/page.tsx`

Page du rendez-vous du client (confirmation, annulation).

```tsx
// Page du rendez-vous côté client (lien secret envoyé par SMS) :
// confirmation après réservation, détails, annulation, "je serai là".
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBusiness, getCatalog } from "@/lib/business";
import { getAppointmentByToken } from "@/lib/booking";
import { capitalize, fmtDayLongYear, fmtTime, hasStarted, toLocal } from "@/lib/dates";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { DemoBanner, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { clientCancel, clientConfirm } from "./actions";

export default async function RdvPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) notFound();

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  const staff = catalog.staff.find((s) => s.id === appt.staff_id);
  const start = toLocal(appt.starts_at, business.timezone);
  const upcoming = appt.status === "confirmed" && !hasStarted(appt.starts_at);
  const isNew = param(sp.nouveau) === "1";

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-lg px-4 py-10">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>

        <Flash
          error={param(sp.erreur)}
          ok={
            param(sp.annule) ? "Votre rendez-vous est annulé. Merci d'avoir libéré la place !"
            : param(sp.confirme) ? "Merci, votre présence est confirmée."
            : undefined
          }
        />

        {isNew && appt.status === "confirmed" && (
          <div className="mb-6 mt-4 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700">
              ✓
            </div>
            <h1 className="text-2xl font-bold">Rendez-vous confirmé !</h1>
            <p className="mt-1 text-sm text-stone-600">
              Un SMS de confirmation a été envoyé au {fmtPhone(appt.customer.phone)}. Vous recevrez un rappel la veille et le
              matin même.
            </p>
          </div>
        )}
        {!isNew && <h1 className="mb-4 mt-4 text-2xl font-bold">Votre rendez-vous</h1>}

        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <dl className="space-y-2 text-sm">
            <Row label="Date">{capitalize(fmtDayLongYear(start))}</Row>
            <Row label="Heure">{fmtTime(start)}</Row>
            <Row label="Prestation">
              {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)})
            </Row>
            <Row label="Avec">{staff?.name}</Row>
            <Row label="Prix">{fmtPrice(appt.price_cents)}</Row>
            <Row label="Nom">{appt.customer.name}</Row>
            <Row label="Adresse">{[business.address, business.city].filter(Boolean).join(", ")}</Row>
            <Row label="Statut">
              {appt.status === "cancelled" ? (
                <span className="font-medium text-red-700">Annulé</span>
              ) : appt.status === "confirmed" ? (
                <span className="font-medium text-emerald-700">
                  Confirmé{appt.client_confirmed_at ? " · présence confirmée" : ""}
                </span>
              ) : (
                <span>Passé</span>
              )}
            </Row>
          </dl>
        </div>

        {upcoming && (
          <div className="mt-6 space-y-3">
            {!appt.client_confirmed_at && (
              <form action={clientConfirm}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="w-full bg-emerald-600 text-white hover:bg-emerald-700">Je serai bien là</SubmitButton>
              </form>
            )}
            <form action={clientCancel}>
              <input type="hidden" name="token" value={token} />
              <SubmitButton
                className="w-full border border-red-300 bg-white text-red-700 hover:bg-red-50"
                confirm="Annuler ce rendez-vous ? La place sera proposée à quelqu'un d'autre."
              >
                Annuler mon rendez-vous
              </SubmitButton>
            </form>
            <p className="text-center text-xs text-stone-500">
              Un empêchement ? Annuler, même tard, permet d&apos;offrir la place à une personne en liste d&apos;attente.
            </p>
          </div>
        )}

        <p className="mt-8 text-center text-sm">
          <Link href="/reserver" className="text-brand-600 hover:underline">
            Prendre un autre rendez-vous
          </Link>
        </p>
      </main>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone-500">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
```

#### 4.33 `src/app/rdv/[token]/actions.ts`

Annuler / confirmer sa venue.

```ts
"use server";
// Actions du client depuis le lien reçu par SMS : annuler ou confirmer sa venue.
import { redirect } from "next/navigation";
import { getBusiness } from "@/lib/business";
import { cancelAppointment, confirmPresence, getAppointmentByToken } from "@/lib/booking";

export async function clientCancel(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) redirect("/");
  const result = await cancelAppointment(business, appt, "client");
  redirect(`/rdv/${token}?${result.ok ? "annule=1" : `erreur=${encodeURIComponent(result.error)}`}`);
}

export async function clientConfirm(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const appt = await getAppointmentByToken(business, token);
  if (!appt) redirect("/");
  const result = await confirmPresence(appt);
  redirect(`/rdv/${token}?${result.ok ? "confirme=1" : `erreur=${encodeURIComponent(result.error)}`}`);
}
```

#### 4.34 `src/app/attente/[token]/page.tsx`

Page « une place s'est libérée ».

```tsx
// Page reçue par SMS quand une place se libère : la personne en liste
// d'attente voit les horaires libres et réserve en un clic.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBusiness, getCatalog } from "@/lib/business";
import { getWaitlistByToken } from "@/lib/waitlist";
import { getAvailability } from "@/lib/planning";
import { capitalize, dayStart, fmtDayLong, todayISO } from "@/lib/dates";
import { fmtDuration, fmtPrice } from "@/lib/format";
import { DemoBanner, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { bookFromWaitlist, leaveWaitlist } from "./actions";

export default async function AttentePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry) notFound();

  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === entry.service_id);
  const staff = catalog.staff.find((s) => s.id === entry.staff_id);
  const dayLabel = capitalize(fmtDayLong(dayStart(entry.desired_date, business.timezone)));
  const expired = entry.desired_date < todayISO(business.timezone);
  const active = !expired && (entry.status === "waiting" || entry.status === "offered");

  const slots = active
    ? (
        await getAvailability({
          business,
          serviceId: entry.service_id,
          staffId: entry.staff_id,
          fromISO: entry.desired_date,
          days: 1,
        })
      ).days[0]?.slots ?? []
    : [];

  return (
    <>
      <DemoBanner />
      <main className="mx-auto max-w-lg px-4 py-10">
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← {business.name}
        </Link>
        <h1 className="mb-1 mt-4 text-2xl font-bold">Liste d&apos;attente</h1>
        <p className="mb-6 text-sm text-stone-600">
          {entry.customer.name} · {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)},{" "}
          {fmtPrice(service?.price_cents ?? 0)}) · {dayLabel}
          {staff && ` · avec ${staff.name}`}
        </p>

        <Flash error={param(sp.erreur)} />

        {entry.status === "booked" && (
          <p className="rounded-lg bg-emerald-50 p-4 text-emerald-800">Vous avez réservé une place grâce à la liste d&apos;attente.</p>
        )}
        {entry.status === "cancelled" && (
          <p className="rounded-lg bg-stone-100 p-4 text-stone-700">Vous n&apos;êtes plus sur la liste d&apos;attente.</p>
        )}
        {expired && entry.status !== "booked" && entry.status !== "cancelled" && (
          <p className="rounded-lg bg-stone-100 p-4 text-stone-700">Cette date est passée.</p>
        )}

        {active && slots.length > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <p className="mb-3 font-semibold text-emerald-900">Bonne nouvelle, une place est libre ! Premier arrivé, premier servi :</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((s) => (
                <form key={s.time} action={bookFromWaitlist}>
                  <input type="hidden" name="token" value={token} />
                  <input type="hidden" name="time" value={s.time} />
                  <SubmitButton className="w-full border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100">
                    {s.time.replace(":", "h")}
                  </SubmitButton>
                </form>
              ))}
            </div>
          </div>
        )}
        {active && slots.length === 0 && (
          <p className="rounded-lg bg-amber-50 p-4 text-amber-900">
            Pour l&apos;instant, aucune place n&apos;est libre ce jour-là. Vous restez sur la liste : nous vous enverrons un
            SMS dès qu&apos;une place se libère.
          </p>
        )}

        {active && (
          <form action={leaveWaitlist} className="mt-6 text-center">
            <input type="hidden" name="token" value={token} />
            <SubmitButton className="bg-white text-stone-500 underline hover:text-stone-800">Me retirer de la liste d&apos;attente</SubmitButton>
          </form>
        )}
      </main>
    </>
  );
}
```

#### 4.35 `src/app/attente/[token]/actions.ts`

Réserver la place libérée / quitter la liste.

```ts
"use server";
// Actions de la page "une place s'est libérée" (lien reçu par SMS).
import { redirect } from "next/navigation";
import { getBusiness } from "@/lib/business";
import { createBooking } from "@/lib/booking";
import { getWaitlistByToken, setWaitlistStatus } from "@/lib/waitlist";
import { isTimeHHMM } from "@/lib/dates";

export async function bookFromWaitlist(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const time = String(formData.get("time") ?? "");
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry || !isTimeHHMM(time)) redirect("/");
  if (entry.status === "booked" || entry.status === "cancelled") redirect(`/attente/${token}`);

  const result = await createBooking({
    business,
    serviceId: entry.service_id,
    staffId: entry.staff_id,
    dateISO: entry.desired_date,
    time,
    name: entry.customer.name,
    phone: entry.customer.phone,
    source: "waitlist",
  });
  if (!result.ok) redirect(`/attente/${token}?erreur=${encodeURIComponent(result.error)}`);

  await setWaitlistStatus(entry.id, "booked", result.appointmentId);
  redirect(`/rdv/${result.token}?nouveau=1`);
}

export async function leaveWaitlist(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const business = await getBusiness();
  const entry = await getWaitlistByToken(business, token);
  if (!entry) redirect("/");
  if (entry.status === "waiting" || entry.status === "offered") await setWaitlistStatus(entry.id, "cancelled");
  redirect(`/attente/${token}`);
}
```

### Espace pro

#### 4.36 `src/app/connexion/page.tsx`

Page de connexion.

```tsx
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
```

#### 4.37 `src/app/connexion/actions.ts`

Connexion / déconnexion.

```ts
"use server";
import { redirect } from "next/navigation";
import { logIn, logOut } from "@/lib/auth";

export async function loginAction(formData: FormData) {
  const ok = await logIn(String(formData.get("password") ?? ""));
  redirect(ok ? "/pro" : "/connexion?erreur=1");
}

export async function logoutAction() {
  await logOut();
  redirect("/connexion");
}
```

#### 4.38 `src/app/pro/layout.tsx`

Cadre de l'espace pro (vérifie la connexion).

```tsx
// Cadre commun à toutes les pages de l'espace pro (vérifie la connexion).
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { ProNav } from "@/components/pro/ProNav";
import { DemoBanner } from "@/components/ui";
import { logoutAction } from "@/app/connexion/actions";

export default async function ProLayout({ children }: { children: React.ReactNode }) {
  await requirePro();
  const business = await getBusiness();
  return (
    <>
      <DemoBanner />
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-400">Espace pro</p>
            <p className="font-semibold">{business.name}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="text-stone-500 hover:text-stone-800" target="_blank">
              Voir le site ↗
            </Link>
            <form action={logoutAction}>
              <button className="rounded-lg border border-stone-300 px-3 py-1 hover:bg-stone-100">Déconnexion</button>
            </form>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-2">
          <ProNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
```

#### 4.39 `src/app/pro/actions.ts`

Toutes les actions du pro (annuler, déplacer, bloquer, rappels, démo...).

```ts
"use server";
// Toutes les actions de l'espace pro. Chacune vérifie d'abord que la
// personne est bien connectée (requirePro).
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { requirePro } from "@/lib/auth";
import { getBusiness } from "@/lib/business";
import { db, check } from "@/lib/supabase";
import { cancelAppointment, getAppointmentById, moveAppointment, setAppointmentStatus } from "@/lib/booking";
import { notifyWaitlist, setWaitlistStatus } from "@/lib/waitlist";
import { sendReminders } from "@/lib/reminders";
import { generateDemo, resetDemo } from "@/lib/demo";
import { addDays, atLocalTime, isDayISO, isTimeHHMM, toLocal } from "@/lib/dates";
import { loadAppointments } from "@/lib/planning";

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

// Redirige vers une page pro avec un message (?ok=... ou ?erreur=...)
function back(path: string, result: { ok: true; message: string } | { ok: false; error: string }): never {
  const safe = path.startsWith("/pro") ? path : "/pro";
  const sep = safe.includes("?") ? "&" : "?";
  redirect(
    `${safe}${sep}${result.ok ? `ok=${encodeURIComponent(result.message)}` : `erreur=${encodeURIComponent(result.error)}`}`,
  );
}

// ------------------------------------------------------------------
// Rendez-vous
// ------------------------------------------------------------------
export async function proCancel(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const appt = await getAppointmentById(business, id);
  if (!appt) back("/pro/agenda", { ok: false, error: "Rendez-vous introuvable." });
  const r = await cancelAppointment(business, appt, "pro");
  back(`/pro/rdv/${id}`, r.ok ? { ok: true, message: "Rendez-vous annulé. Le client a été prévenu par SMS (simulé)." } : r);
}

export async function proMove(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const date = text(formData, "date");
  const time = text(formData, "time");
  const staffId = text(formData, "staffId");
  const appt = await getAppointmentById(business, id);
  if (!appt) back("/pro/agenda", { ok: false, error: "Rendez-vous introuvable." });
  if (!isDayISO(date) || !isTimeHHMM(time)) back(`/pro/rdv/${id}`, { ok: false, error: "Date ou heure invalide." });
  const r = await moveAppointment(business, appt, date, time, staffId);
  back(`/pro/rdv/${id}`, r.ok ? { ok: true, message: "Rendez-vous déplacé. Le client a été prévenu par SMS (simulé)." } : r);
}

export async function proSetStatus(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const status = text(formData, "status");
  const returnTo = text(formData, "back") || `/pro/rdv/${id}`;
  if (status !== "completed" && status !== "no_show" && status !== "confirmed") {
    back(returnTo, { ok: false, error: "Statut inconnu." });
  }
  const appt = await getAppointmentById(business, id);
  if (!appt) back(returnTo, { ok: false, error: "Rendez-vous introuvable." });
  const r = await setAppointmentStatus(appt, status);
  back(returnTo, r.ok ? { ok: true, message: "Pointage enregistré." } : r);
}

// ------------------------------------------------------------------
// Fermetures, congés et créneaux bloqués
// ------------------------------------------------------------------
export async function addTimeOff(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const zone = business.timezone;
  const staffValue = text(formData, "staffId");
  const staffId = staffValue === "all" ? null : staffValue;
  const startDate = text(formData, "startDate");
  const endDate = text(formData, "endDate") || startDate;
  const allDay = formData.get("allDay") === "on";
  const reason = text(formData, "reason") || null;
  const page = "/pro/indisponibilites";

  if (!isDayISO(startDate) || !isDayISO(endDate)) back(page, { ok: false, error: "Dates invalides." });

  let start: DateTime;
  let end: DateTime;
  if (allDay) {
    start = atLocalTime(startDate, "00:00", zone);
    end = atLocalTime(addDays(endDate, 1), "00:00", zone);
  } else {
    const startTime = text(formData, "startTime");
    const endTime = text(formData, "endTime");
    if (!isTimeHHMM(startTime) || !isTimeHHMM(endTime)) {
      back(page, { ok: false, error: "Indiquez une heure de début et de fin, ou cochez « Journée entière »." });
    }
    start = atLocalTime(startDate, startTime, zone);
    end = atLocalTime(endDate, endTime, zone);
  }
  if (end <= start) back(page, { ok: false, error: "La fin doit être après le début." });

  check(
    await db().from("time_off").insert({
      business_id: business.id,
      staff_id: staffId,
      starts_at: start.toUTC().toISO(),
      ends_at: end.toUTC().toISO(),
      reason,
    }),
    "blocage",
  );

  // Rendez-vous déjà pris sur cette période : on prévient le pro
  const conflicts = (await loadAppointments(business, startDate, addDays(endDate, 1))).filter(
    (a) =>
      a.status === "confirmed" &&
      (staffId === null || a.staff_id === staffId) &&
      Date.parse(a.starts_at) < end.toMillis() &&
      Date.parse(a.ends_at) > start.toMillis(),
  );
  back(
    page,
    conflicts.length === 0
      ? { ok: true, message: "Indisponibilité enregistrée : ces créneaux ne sont plus proposés aux clients." }
      : {
          ok: true,
          message: `Indisponibilité enregistrée. Attention : ${conflicts.length} rendez-vous déjà pris sur cette période, pensez à les déplacer ou les annuler depuis l'agenda.`,
        },
  );
}

export async function deleteTimeOff(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const id = text(formData, "id");
  const row = check(
    await db().from("time_off").delete().eq("id", id).eq("business_id", business.id).select("starts_at, ends_at"),
    "suppression",
  ) as { starts_at: string; ends_at: string }[];

  // Des créneaux redeviennent libres : on prévient la liste d'attente (max 31 jours)
  let notified = 0;
  if (row[0]) {
    let day = toLocal(row[0].starts_at, business.timezone).toISODate()!;
    const last = toLocal(row[0].ends_at, business.timezone).toISODate()!;
    for (let i = 0; day <= last && i < 31; i++, day = addDays(day, 1)) {
      notified += await notifyWaitlist(business, day);
    }
  }
  back("/pro/indisponibilites", {
    ok: true,
    message: `Indisponibilité supprimée.${notified ? ` ${notified} personne(s) en liste d'attente prévenue(s).` : ""}`,
  });
}

// ------------------------------------------------------------------
// Liste d'attente
// ------------------------------------------------------------------
export async function proCancelWaitlist(formData: FormData) {
  await requirePro();
  await setWaitlistStatus(text(formData, "id"), "cancelled");
  back("/pro/attente", { ok: true, message: "Inscription retirée de la liste d'attente." });
}

export async function proNotifyWaitlist(formData: FormData) {
  await requirePro();
  const business = await getBusiness();
  const date = text(formData, "date");
  if (!isDayISO(date)) back("/pro/attente", { ok: false, error: "Date invalide." });
  const n = await notifyWaitlist(business, date);
  back("/pro/attente", {
    ok: true,
    message: n ? `${n} personne(s) prévenue(s) par SMS (simulé).` : "Aucune place libre ce jour-là pour les personnes en attente.",
  });
}

// ------------------------------------------------------------------
// Rappels
// ------------------------------------------------------------------
export async function proRunReminders(formData: FormData) {
  await requirePro();
  const mode = text(formData, "mode");
  if (mode !== "veille" && mode !== "jour" && mode !== "dus") back("/pro/rappels", { ok: false, error: "Mode inconnu." });
  const { sent } = await sendReminders(await getBusiness(), mode);
  back("/pro/rappels", {
    ok: true,
    message: sent ? `${sent} rappel(s) envoyé(s) (simulés, visibles dans la Boîte SMS).` : "Aucun nouveau rappel à envoyer.",
  });
}

// ------------------------------------------------------------------
// Outils de démonstration
// ------------------------------------------------------------------
export async function demoGenerate() {
  await requirePro();
  const r = await generateDemo(await getBusiness());
  back("/pro/demo", {
    ok: true,
    message: `Données de démo créées : ${r.appointments} rendez-vous et ${r.messages} SMS simulés.${
      r.fullDay ? ` Le ${r.fullDay} est complet, avec 2 personnes en liste d'attente.` : ""
    }`,
  });
}

export async function demoReset() {
  await requirePro();
  await resetDemo(await getBusiness());
  back("/pro/demo", { ok: true, message: "Tous les clients, rendez-vous, SMS et listes d'attente ont été effacés." });
}
```

#### 4.40 `src/app/pro/page.tsx`

Tableau de bord.

```tsx
// Tableau de bord du professionnel.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { countWaiting, getStats, type Period } from "@/lib/stats";
import { loadAppointments } from "@/lib/planning";
import { addDays, capitalize, dayStart, fmtDayLong, fmtTime, hasStarted, todayISO, toLocal } from "@/lib/dates";
import { fmtPrice } from "@/lib/format";
import { Card, Flash, StatusBadge, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proSetStatus } from "./actions";

const PERIODS: { key: Period; label: string }[] = [
  { key: "semaine", label: "Cette semaine" },
  { key: "mois", label: "Ce mois-ci" },
  { key: "30j", label: "30 derniers jours" },
];
const pct = (x: number) => `${Math.round(x * 100)} %`;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const period = (PERIODS.find((p) => p.key === param(sp.periode))?.key ?? "semaine") as Period;
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const today = todayISO(business.timezone);

  const [stats, waiting, todayAppts] = await Promise.all([
    getStats(business, period),
    countWaiting(business),
    loadAppointments(business, today, addDays(today, 1)),
  ]);
  const todayList = todayAppts.filter((a) => a.status !== "cancelled");

  return (
    <div className="space-y-6">
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tableau de bord</h1>
          <p className="text-sm text-stone-500">{capitalize(fmtDayLong(dayStart(today, business.timezone)))}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-stone-200 p-1 text-sm">
          {PERIODS.map((p) => (
            <Link
              key={p.key}
              href={`/pro?periode=${p.key}`}
              className={`rounded-md px-3 py-1 ${p.key === period ? "bg-white font-medium shadow-sm" : "text-stone-600"}`}
            >
              {p.label}
            </Link>
          ))}
        </div>
      </div>

      {/* ---------- Chiffres clés ---------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Rendez-vous" value={String(stats.appointments)} hint={stats.label} />
        <Tile label="Taux de remplissage" value={pct(stats.fillRate)} hint="temps réservé / temps d'ouverture" />
        <Tile
          label="No-shows"
          value={String(stats.noShows)}
          hint={`${pct(stats.noShowRate)} des RDV passés · ${fmtPrice(stats.revenueLostNoShow)} perdus`}
        />
        <Tile
          label="CA estimé (réservé)"
          value={fmtPrice(stats.revenueBooked)}
          hint={`dont ${fmtPrice(stats.revenueDone)} déjà réalisé`}
        />
        <Tile label="Rappels SMS envoyés" value={String(stats.remindersSent)} hint="veille + jour même (simulés)" />
        <Tile
          label="Places libérées à temps"
          value={String(stats.clientCancellations)}
          hint="annulations par le client via le lien SMS"
        />
        <Tile label="Places réattribuées" value={String(stats.waitlistRebooked)} hint="grâce à la liste d'attente" />
        <Tile label="En liste d'attente" value={String(waiting)} hint="personnes à prévenir" href="/pro/attente" />
      </div>

      {/* ---------- Remplissage par jour ---------- */}
      <Card>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-semibold">Remplissage par jour</h2>
          <span className="text-xs text-stone-500">{stats.label} · survolez une barre pour le détail</span>
        </div>
        <div className="flex h-40 items-end gap-[2px] border-b border-stone-300">
          {stats.perDay.map((d) => {
            const rate = d.open > 0 ? d.booked / d.open : 0;
            const label = capitalize(fmtDayLong(dayStart(d.date, business.timezone)));
            return (
              <div key={d.date} className="group relative flex h-full flex-1 items-end justify-center">
                {d.open > 0 ? (
                  <div
                    className="w-full max-w-8 rounded-t bg-brand-500/90 group-hover:bg-brand-700"
                    style={{ height: `${Math.max(2, Math.min(100, rate * 100))}%` }}
                  />
                ) : (
                  <div className="h-0.5 w-full max-w-8 bg-stone-200" />
                )}
                <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-xs text-white group-hover:block">
                  {label} : {d.open > 0 ? `${d.count} RDV · ${pct(rate)} rempli` : "fermé"}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex gap-[2px] text-[10px] text-stone-500">
          {stats.perDay.map((d) => (
            <span key={d.date} className="flex-1 text-center">
              {stats.perDay.length <= 7 ? capitalize(dayStart(d.date, business.timezone).toFormat("ccc d")) : d.date.slice(8)}
            </span>
          ))}
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-stone-500">Voir le tableau détaillé</summary>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-stone-500">
              <tr>
                <th className="py-1">Jour</th>
                <th>RDV</th>
                <th>Heures réservées</th>
                <th>Heures d&apos;ouverture</th>
                <th>Remplissage</th>
              </tr>
            </thead>
            <tbody>
              {stats.perDay.map((d) => (
                <tr key={d.date} className="border-t border-stone-100">
                  <td className="py-1">{capitalize(fmtDayLong(dayStart(d.date, business.timezone)))}</td>
                  <td>{d.count}</td>
                  <td>{(d.booked / 60).toFixed(1)} h</td>
                  <td>{(d.open / 60).toFixed(1)} h</td>
                  <td>{d.open > 0 ? pct(d.booked / d.open) : "fermé"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>

      {/* ---------- Rendez-vous du jour ---------- */}
      <Card>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-semibold">Rendez-vous du jour ({todayList.length})</h2>
          <Link href={`/pro/agenda?date=${today}`} className="text-sm text-brand-600 hover:underline">
            Ouvrir l&apos;agenda →
          </Link>
        </div>
        {stats.toCheck > 0 && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {stats.toCheck} rendez-vous passé(s) sur la période à pointer (venu ou absent) pour des statistiques justes.
          </p>
        )}
        {todayList.length === 0 ? (
          <p className="text-sm text-stone-500">Aucun rendez-vous aujourd&apos;hui.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {todayList.map((a) => {
              const service = catalog.services.find((s) => s.id === a.service_id);
              const staff = catalog.staff.find((s) => s.id === a.staff_id);
              const started = hasStarted(a.starts_at);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-14 font-semibold">{fmtTime(toLocal(a.starts_at, business.timezone))}</span>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: staff?.color }} title={staff?.name} />
                  <Link href={`/pro/rdv/${a.id}`} className="flex-1 hover:underline">
                    <span className="font-medium">{a.customer.name}</span>
                    <span className="text-stone-500"> · {service?.name} · {staff?.name}</span>
                  </Link>
                  <StatusBadge status={a.status} />
                  {started && a.status === "confirmed" && (
                    <span className="flex gap-1">
                      {(["completed", "no_show"] as const).map((st) => (
                        <form key={st} action={proSetStatus}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="status" value={st} />
                          <input type="hidden" name="back" value={`/pro?periode=${period}`} />
                          <SubmitButton
                            className={`px-2 py-1 text-xs ${st === "completed" ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-red-600 text-white hover:bg-red-700"}`}
                          >
                            {st === "completed" ? "Venu" : "Absent"}
                          </SubmitButton>
                        </form>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Tile({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const content = (
    <div className="h-full rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}
```

#### 4.41 `src/app/pro/agenda/page.tsx`

Agenda jour et semaine.

```tsx
// Agenda du professionnel : vue jour (une colonne par employé) et vue semaine.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog, type Catalog } from "@/lib/business";
import { loadAppointments, loadTimeOff } from "@/lib/planning";
import { openIntervals, workIntervals } from "@/lib/availability";
import { addDays, capitalize, dayStart, fmtDayLong, fmtTime, isDayISO, todayISO, toLocal, weekStart } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Flash, param } from "@/components/ui";
import type { AppointmentFull, Business, TimeOff } from "@/lib/types";

const PX_PER_MIN = 1.3; // hauteur d'une minute dans la vue jour

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const catalog = await getCatalog(business.id);
  const today = todayISO(business.timezone);
  const date = isDayISO(param(sp.date)) ? param(sp.date)! : today;
  const view = param(sp.vue) === "semaine" ? "semaine" : "jour";

  const from = view === "semaine" ? weekStart(date) : date;
  const days = view === "semaine" ? 7 : 1;
  const to = addDays(from, days);
  const [appointments, timeOff] = await Promise.all([
    loadAppointments(business, from, to),
    loadTimeOff(business, from, to),
  ]);

  const step = view === "semaine" ? 7 : 1;
  const link = (d: string, v = view) => `/pro/agenda?date=${d}&vue=${v}`;
  const title =
    view === "semaine"
      ? `Semaine du ${dayStart(from, business.timezone).toFormat("d LLLL")} au ${dayStart(addDays(from, 6), business.timezone).toFormat("d LLLL yyyy")}`
      : capitalize(fmtDayLong(dayStart(date, business.timezone))) + dayStart(date, business.timezone).toFormat(" yyyy");

  return (
    <div className="space-y-4">
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={link(addDays(date, -step))} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            ←
          </Link>
          <Link href={link(today)} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            Aujourd&apos;hui
          </Link>
          <Link href={link(addDays(date, step))} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">
            →
          </Link>
          <form action="/pro/agenda" className="flex gap-1">
            <input type="hidden" name="vue" value={view} />
            <input type="date" name="date" defaultValue={date} className="rounded-lg border border-stone-300 px-2 py-1" />
            <button className="rounded-lg border border-stone-300 bg-white px-2 py-1 hover:bg-stone-100">Aller</button>
          </form>
          <div className="flex rounded-lg bg-stone-200 p-1">
            {(["jour", "semaine"] as const).map((v) => (
              <Link key={v} href={link(date, v)} className={`rounded-md px-3 py-1 ${v === view ? "bg-white font-medium shadow-sm" : "text-stone-600"}`}>
                {capitalize(v)}
              </Link>
            ))}
          </div>
          <Link
            href={`/pro/indisponibilites?date=${date}`}
            className="rounded-lg bg-stone-900 px-3 py-1.5 text-white hover:bg-black"
          >
            Bloquer un créneau
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-stone-600">
        {catalog.staff
          .filter((s) => s.active)
          .map((s) => (
            <span key={s.id} className="flex items-center gap-1">
              <span className="h-3 w-3 rounded" style={{ background: s.color }} /> {s.name}
            </span>
          ))}
        <span className="flex items-center gap-1">
          <span className="h-3 w-3 rounded bg-stone-300" /> Fermé / bloqué
        </span>
      </div>

      {view === "jour" ? (
        <DayView business={business} catalog={catalog} date={date} appointments={appointments} timeOff={timeOff} />
      ) : (
        <WeekView business={business} catalog={catalog} from={from} appointments={appointments} timeOff={timeOff} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Vue jour : une colonne par employé, les RDV placés selon l'heure
// ------------------------------------------------------------------
function DayView({
  business, catalog, date, appointments, timeOff,
}: { business: Business; catalog: Catalog; date: string; appointments: AppointmentFull[]; timeOff: TimeOff[] }) {
  const zone = business.timezone;
  const staff = catalog.staff.filter((s) => s.active);
  const midnight = dayStart(date, zone);

  // Plage horaire affichée : des premiers horaires d'ouverture aux derniers
  const allWork = staff.flatMap((s) => workIntervals(catalog.hours, s.id, date, zone));
  const minutesOf = (ms: number) => (ms - midnight.toMillis()) / 60000;
  const startMin = allWork.length ? Math.floor(Math.min(...allWork.map((w) => minutesOf(w.start))) / 60) * 60 : 9 * 60;
  const endMin = allWork.length ? Math.ceil(Math.max(...allWork.map((w) => minutesOf(w.end))) / 60) * 60 : 19 * 60;
  const height = (endMin - startMin) * PX_PER_MIN;
  const top = (ms: number) => (minutesOf(ms) - startMin) * PX_PER_MIN;
  const hours = Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => startMin / 60 + i);

  const active = appointments.filter((a) => a.status !== "cancelled");
  const cancelled = appointments.filter((a) => a.status === "cancelled");
  const salonOff = timeOff.filter((t) => t.staff_id === null);

  if (allWork.length === 0) {
    return <p className="rounded-xl border border-stone-200 bg-white p-8 text-center text-stone-500">Personne ne travaille ce jour-là (salon fermé).</p>;
  }

  return (
    <div className="space-y-4">
      {salonOff.length > 0 && (
        <p className="rounded-lg bg-stone-200 px-3 py-2 text-sm text-stone-700">
          Fermeture : {salonOff.map((t) => t.reason || "sans motif").join(", ")}
        </p>
      )}
      <div className="flex overflow-x-auto rounded-xl border border-stone-200 bg-white">
        {/* Colonne des heures */}
        <div className="relative w-14 shrink-0 border-r border-stone-200" style={{ height: height + 44 }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-stone-400" style={{ top: 32 + (h * 60 - startMin) * PX_PER_MIN }}>
              {h}h
            </span>
          ))}
        </div>

        {staff.map((s) => {
          const open = openIntervals({ staffId: s.id, dateISO: date, zone, hours: catalog.hours, timeOff });
          const offs = timeOff.filter((t) => t.staff_id === s.id);
          const mine = active.filter((a) => a.staff_id === s.id);
          return (
            <div key={s.id} className="min-w-48 flex-1 border-r border-stone-100 last:border-r-0">
              <div className="flex h-8 items-center justify-center gap-1 border-b border-stone-200 text-sm font-medium">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.name}
                <span className="text-xs font-normal text-stone-400">({mine.length})</span>
              </div>
              <div className="relative mb-3 bg-stone-200" style={{ height }}>
                {/* Heures d'ouverture en blanc (le gris = fermé) */}
                {open.map((o) => (
                  <div key={o.start} className="absolute inset-x-0 bg-white" style={{ top: top(o.start), height: (o.end - o.start) / 60000 * PX_PER_MIN }} />
                ))}
                {/* Lignes des heures */}
                {hours.map((h) => (
                  <div key={h} className="absolute inset-x-0 border-t border-stone-100" style={{ top: (h * 60 - startMin) * PX_PER_MIN }} />
                ))}
                {/* Créneaux bloqués de cet employé */}
                {offs.map((t) => (
                  <div
                    key={t.id}
                    className="absolute inset-x-1 overflow-hidden rounded bg-stone-300/80 px-2 py-1 text-xs text-stone-700"
                    style={{
                      top: Math.max(0, top(Date.parse(t.starts_at))),
                      height: Math.max(16, Math.min(height, top(Date.parse(t.ends_at))) - Math.max(0, top(Date.parse(t.starts_at)))),
                    }}
                  >
                    Bloqué{t.reason ? ` · ${t.reason}` : ""}
                  </div>
                ))}
                {/* Rendez-vous */}
                {mine.map((a) => {
                  const service = catalog.services.find((x) => x.id === a.service_id);
                  const start = Date.parse(a.starts_at);
                  const h = ((Date.parse(a.ends_at) - start) / 60000) * PX_PER_MIN;
                  return (
                    <Link
                      key={a.id}
                      href={`/pro/rdv/${a.id}`}
                      className={`absolute inset-x-1 overflow-hidden rounded-md border-l-4 px-2 py-0.5 text-xs leading-tight shadow-sm hover:z-10 hover:shadow-md ${
                        a.status === "no_show" ? "bg-red-50 line-through" : a.status === "completed" ? "bg-emerald-50" : "bg-sky-50"
                      }`}
                      style={{ top: top(start), height: h - 2, borderColor: s.color }}
                      title={`${a.customer.name} · ${service?.name} · ${fmtPhone(a.customer.phone)}`}
                    >
                      <span className="font-semibold">{fmtTime(toLocal(a.starts_at, zone))}</span> {a.customer.name}
                      {h > 30 && <span className="block text-stone-500">{service?.name}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {cancelled.length > 0 && (
        <div className="text-sm text-stone-500">
          <p className="mb-1 font-medium">Annulés ce jour-là :</p>
          <ul className="space-y-0.5">
            {cancelled.map((a) => (
              <li key={a.id}>
                <Link href={`/pro/rdv/${a.id}`} className="hover:underline">
                  {fmtTime(toLocal(a.starts_at, zone))} · {a.customer.name} ({a.cancelled_by === "client" ? "par le client" : "par le salon"})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Vue semaine : 7 colonnes, les RDV listés par heure
// ------------------------------------------------------------------
function WeekView({
  business, catalog, from, appointments, timeOff,
}: { business: Business; catalog: Catalog; from: string; appointments: AppointmentFull[]; timeOff: TimeOff[] }) {
  const zone = business.timezone;
  const staff = catalog.staff.filter((s) => s.active);
  const today = todayISO(zone);

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
        const dayStartMs = dayStart(day, zone).toMillis();
        const dayEndMs = dayStart(addDays(day, 1), zone).toMillis();
        const openMinutes = staff.reduce(
          (sum, s) => sum + openIntervals({ staffId: s.id, dateISO: day, zone, hours: catalog.hours, timeOff }).reduce((x, o) => x + o.end - o.start, 0),
          0,
        );
        const list = appointments.filter(
          (a) => a.status !== "cancelled" && Date.parse(a.starts_at) >= dayStartMs && Date.parse(a.starts_at) < dayEndMs,
        );
        const offs = timeOff.filter((t) => Date.parse(t.starts_at) < dayEndMs && Date.parse(t.ends_at) > dayStartMs);
        return (
          <div key={day} className={`rounded-xl border bg-white ${day === today ? "border-brand-500" : "border-stone-200"}`}>
            <Link href={`/pro/agenda?date=${day}&vue=jour`} className="block border-b border-stone-100 px-2 py-2 text-center hover:bg-stone-50">
              <p className="text-xs capitalize text-stone-500">{dayStart(day, zone).toFormat("cccc")}</p>
              <p className="font-semibold">{dayStart(day, zone).toFormat("d LLL")}</p>
              <p className="text-xs text-stone-400">{openMinutes === 0 ? "Fermé" : `${list.length} RDV`}</p>
            </Link>
            <div className="space-y-1 p-1.5">
              {offs.map((t) => (
                <div key={t.id} className="rounded bg-stone-200 px-1.5 py-1 text-[11px] text-stone-700">
                  {t.staff_id ? `${catalog.staff.find((s) => s.id === t.staff_id)?.name} : ` : "Salon : "}
                  {t.reason || "bloqué"}
                </div>
              ))}
              {list.map((a) => {
                const s = catalog.staff.find((x) => x.id === a.staff_id);
                const service = catalog.services.find((x) => x.id === a.service_id);
                return (
                  <Link
                    key={a.id}
                    href={`/pro/rdv/${a.id}`}
                    className={`block rounded border-l-4 px-1.5 py-1 text-[11px] leading-tight hover:shadow ${
                      a.status === "no_show" ? "bg-red-50" : a.status === "completed" ? "bg-emerald-50" : "bg-sky-50"
                    }`}
                    style={{ borderColor: s?.color }}
                  >
                    <span className="font-semibold">{fmtTime(toLocal(a.starts_at, zone))}</span> {a.customer.name}
                    <span className="block truncate text-stone-500">{service?.name}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

#### 4.42 `src/app/pro/rdv/[id]/page.tsx`

Fiche d'un rendez-vous (déplacer, annuler, pointer).

```tsx
// Fiche d'un rendez-vous côté pro : détails, SMS envoyés, déplacer, annuler, pointer.
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog, staffForService } from "@/lib/business";
import { getAppointmentById } from "@/lib/booking";
import { getAvailability } from "@/lib/planning";
import { db, check } from "@/lib/supabase";
import { capitalize, fmtDayLongYear, fmtTime, hasStarted, isDayISO, todayISO, toLocal } from "@/lib/dates";
import { fmtDuration, fmtPhone, fmtPrice } from "@/lib/format";
import { Card, Flash, StatusBadge, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proCancel, proMove, proSetStatus } from "../../actions";
import type { Message } from "@/lib/types";

const SOURCES: Record<string, string> = {
  online: "Réservation en ligne",
  pro: "Pris par le salon",
  waitlist: "Liste d'attente",
  demo: "Démo",
};
const KINDS: Record<string, string> = {
  confirmation: "Confirmation",
  reminder_day_before: "Rappel veille",
  reminder_same_day: "Rappel jour J",
  rescheduled: "Déplacement",
  cancelled: "Annulation",
};

export default async function RdvProPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const { id } = await params;
  const sp = await searchParams;
  const business = await getBusiness();
  const appt = await getAppointmentById(business, id);
  if (!appt) notFound();

  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const service = catalog.services.find((s) => s.id === appt.service_id);
  const staff = catalog.staff.find((s) => s.id === appt.staff_id);
  const start = toLocal(appt.starts_at, zone);
  const isFuture = !hasStarted(appt.starts_at);
  const canMove = appt.status === "confirmed" && isFuture;

  const messages = check(
    await db().from("messages").select("*").eq("appointment_id", appt.id).order("sent_at"),
    "messages",
  ) as Message[];

  // Déplacement : créneaux libres du jour choisi
  const moveDate = param(sp.date);
  const moveStaff = param(sp.staff) ?? appt.staff_id;
  const possibleStaff = service ? staffForService(catalog, service.id) : [];
  const moveSlots =
    canMove && isDayISO(moveDate)
      ? ((
          await getAvailability({
            business,
            serviceId: appt.service_id,
            fromISO: moveDate,
            days: 1,
            staffId: moveStaff,
            excludeAppointmentId: appt.id,
            ignoreNotice: true,
          })
        ).days[0]?.slots ?? [])
      : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/pro/agenda?date=${start.toISODate()}`} className="text-sm text-stone-500 hover:text-stone-800">
        ← Agenda du {start.toFormat("d LLLL")}
      </Link>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">
            {capitalize(fmtDayLongYear(start))} à {fmtTime(start)}
          </h1>
          <StatusBadge status={appt.status} />
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Item label="Client">{appt.customer.name}</Item>
          <Item label="Téléphone">
            <a href={`tel:${appt.customer.phone}`} className="text-brand-600 hover:underline">
              {fmtPhone(appt.customer.phone)}
            </a>
          </Item>
          <Item label="Prestation">
            {service?.name} ({fmtDuration(service?.duration_minutes ?? 0)})
          </Item>
          <Item label="Avec">{staff?.name}</Item>
          <Item label="Prix">{fmtPrice(appt.price_cents)}</Item>
          <Item label="Origine">{SOURCES[appt.source] ?? appt.source}</Item>
          <Item label="Réservé le">{toLocal(appt.created_at, zone).toFormat("dd/LL/yyyy 'à' HH'h'mm")}</Item>
          <Item label="Présence confirmée par le client">
            {appt.client_confirmed_at ? `Oui (${toLocal(appt.client_confirmed_at, zone).toFormat("dd/LL HH'h'mm")})` : "Non"}
          </Item>
          {appt.cancelled_at && (
            <Item label="Annulé">
              le {toLocal(appt.cancelled_at, zone).toFormat("dd/LL 'à' HH'h'mm")} par {appt.cancelled_by === "client" ? "le client" : "le salon"}
            </Item>
          )}
        </dl>
      </Card>

      {/* Pointage : venu / absent */}
      {appt.status !== "cancelled" && !isFuture && (
        <Card>
          <h2 className="mb-2 font-semibold">Pointage</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["completed", "Le client est venu", "bg-emerald-600 text-white hover:bg-emerald-700"],
                ["no_show", "Absent (no-show)", "bg-red-600 text-white hover:bg-red-700"],
                ["confirmed", "Remettre à « confirmé »", "border border-stone-300 bg-white hover:bg-stone-100"],
              ] as const
            )
              .filter(([st]) => st !== appt.status)
              .map(([st, label, cls]) => (
                <form key={st} action={proSetStatus}>
                  <input type="hidden" name="id" value={appt.id} />
                  <input type="hidden" name="status" value={st} />
                  <SubmitButton className={cls}>{label}</SubmitButton>
                </form>
              ))}
          </div>
        </Card>
      )}

      {/* Déplacer */}
      {canMove && (
        <Card>
          <h2 className="mb-2 font-semibold">Déplacer le rendez-vous</h2>
          <form className="flex flex-wrap items-end gap-2 text-sm">
            <label>
              Nouveau jour
              <input
                type="date"
                name="date"
                required
                min={todayISO(zone)}
                defaultValue={moveDate ?? start.toISODate()!}
                className="mt-1 block rounded-lg border border-stone-300 px-2 py-1.5"
              />
            </label>
            <label>
              Avec
              <select name="staff" defaultValue={moveStaff} className="mt-1 block rounded-lg border border-stone-300 px-2 py-1.5">
                {possibleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 hover:bg-stone-100">Voir les horaires libres</button>
          </form>

          {moveSlots && (
            <div className="mt-4">
              {moveSlots.length === 0 ? (
                <p className="text-sm text-stone-500">Aucun horaire libre ce jour-là pour cette prestation.</p>
              ) : (
                <>
                  <p className="mb-2 text-sm text-stone-600">Cliquez sur le nouvel horaire (le client sera prévenu par SMS) :</p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {moveSlots.map((s) => (
                      <form key={s.time} action={proMove}>
                        <input type="hidden" name="id" value={appt.id} />
                        <input type="hidden" name="date" value={moveDate} />
                        <input type="hidden" name="time" value={s.time} />
                        <input type="hidden" name="staffId" value={moveStaff} />
                        <SubmitButton className="w-full border border-stone-300 bg-white px-1 hover:border-brand-500">
                          {s.time.replace(":", "h")}
                        </SubmitButton>
                      </form>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Annuler */}
      {canMove && (
        <Card>
          <h2 className="mb-1 font-semibold">Annuler le rendez-vous</h2>
          <p className="mb-3 text-sm text-stone-500">
            Le client reçoit un SMS d&apos;annulation, et les personnes en liste d&apos;attente ce jour-là sont prévenues.
          </p>
          <form action={proCancel}>
            <input type="hidden" name="id" value={appt.id} />
            <SubmitButton className="bg-red-600 text-white hover:bg-red-700" confirm="Annuler ce rendez-vous ?">
              Annuler le rendez-vous
            </SubmitButton>
          </form>
        </Card>
      )}

      {/* SMS */}
      <Card>
        <h2 className="mb-2 font-semibold">SMS envoyés à ce client pour ce RDV (simulés)</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-stone-500">Aucun.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {messages.map((m) => (
              <li key={m.id} className="rounded-lg bg-stone-50 p-2">
                <p className="text-xs text-stone-500">
                  {KINDS[m.kind] ?? m.kind} · {toLocal(m.sent_at, zone).toFormat("dd/LL 'à' HH'h'mm")}
                </p>
                <p>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
```

#### 4.43 `src/app/pro/indisponibilites/page.tsx`

Fermetures, congés, créneaux bloqués.

```tsx
// Fermetures, congés et créneaux bloqués.
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { db, check } from "@/lib/supabase";
import { isDayISO, todayISO, toLocal } from "@/lib/dates";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { addTimeOff, deleteTimeOff } from "../actions";
import type { TimeOff } from "@/lib/types";

export default async function IndisponibilitesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const date = isDayISO(param(sp.date)) ? param(sp.date)! : todayISO(zone);

  const list = check(
    await db()
      .from("time_off")
      .select("id, staff_id, starts_at, ends_at, reason")
      .eq("business_id", business.id)
      .gt("ends_at", new Date().toISOString())
      .order("starts_at"),
    "indisponibilités",
  ) as TimeOff[];

  // Affichage lisible d'une période ("ven. 25/12 (journée)" ou "mar. 22/12 14h00 → 15h30")
  const describe = (t: TimeOff) => {
    const s = toLocal(t.starts_at, zone);
    const e = toLocal(t.ends_at, zone);
    const wholeDays = s.hour === 0 && s.minute === 0 && e.hour === 0 && e.minute === 0;
    if (wholeDays) {
      const last = e.minus({ days: 1 });
      return last.hasSame(s, "day")
        ? `${s.toFormat("cccc dd/LL/yyyy")} (journée entière)`
        : `du ${s.toFormat("ccc dd/LL/yyyy")} au ${last.toFormat("ccc dd/LL/yyyy")} inclus`;
    }
    return s.hasSame(e, "day")
      ? `${s.toFormat("cccc dd/LL/yyyy")}, ${s.toFormat("HH'h'mm")} → ${e.toFormat("HH'h'mm")}`
      : `du ${s.toFormat("ccc dd/LL HH'h'mm")} au ${e.toFormat("ccc dd/LL HH'h'mm")}`;
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Fermetures, congés et créneaux bloqués</h1>
      <p className="text-sm text-stone-600">
        Pendant ces périodes, aucun créneau n&apos;est proposé aux clients. Les horaires habituels se règlent dans le fichier
        <code className="mx-1 rounded bg-stone-200 px-1">supabase/02_salon_demo.sql</code>.
      </p>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <Card>
        <h2 className="mb-3 font-semibold">Ajouter une indisponibilité</h2>
        <form action={addTimeOff} className="grid gap-3 text-sm sm:grid-cols-2">
          <label>
            Qui ?
            <select name="staffId" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5">
              <option value="all">Tout le salon (fermeture)</option>
              {catalog.staff
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Motif (facultatif)
            <input name="reason" placeholder="Congés, formation, pause…" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            Du (jour)
            <input type="date" name="startDate" required defaultValue={date} className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            Au (jour, facultatif)
            <input type="date" name="endDate" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" name="allDay" /> Journée(s) entière(s) (pour des congés ou un jour férié)
          </label>
          <label>
            De (heure)
            <input type="time" name="startTime" defaultValue="12:00" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <label>
            À (heure)
            <input type="time" name="endTime" defaultValue="14:00" className="mt-1 block w-full rounded-lg border border-stone-300 px-2 py-1.5" />
          </label>
          <div className="sm:col-span-2">
            <SubmitButton>Enregistrer</SubmitButton>
          </div>
        </form>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">À venir ({list.length})</h2>
        {list.length === 0 ? (
          <p className="text-sm text-stone-500">Aucune indisponibilité prévue.</p>
        ) : (
          <ul className="divide-y divide-stone-100 text-sm">
            {list.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-medium first-letter:uppercase">{describe(t)}</p>
                  <p className="text-stone-500">
                    {t.staff_id ? catalog.staff.find((s) => s.id === t.staff_id)?.name : "Tout le salon"}
                    {t.reason && ` · ${t.reason}`}
                  </p>
                </div>
                <form action={deleteTimeOff}>
                  <input type="hidden" name="id" value={t.id} />
                  <SubmitButton className="border border-stone-300 bg-white text-stone-700 hover:bg-stone-100" confirm="Supprimer cette indisponibilité ?">
                    Supprimer
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
```

#### 4.44 `src/app/pro/attente/page.tsx`

Liste d'attente.

```tsx
// Liste d'attente côté pro.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { listWaitlist } from "@/lib/waitlist";
import { capitalize, dayStart, fmtDayLong, todayISO, toLocal } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proCancelWaitlist, proNotifyWaitlist } from "../actions";

const STATUS = {
  waiting: { label: "En attente", cls: "bg-amber-100 text-amber-800" },
  offered: { label: "Place proposée par SMS", cls: "bg-sky-100 text-sky-800" },
  booked: { label: "A réservé", cls: "bg-emerald-100 text-emerald-800" },
  cancelled: { label: "Retiré", cls: "bg-stone-200 text-stone-600" },
};

export default async function AttenteProPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const entries = await listWaitlist(business, todayISO(zone));
  const dates = [...new Set(entries.map((e) => e.desired_date))];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">Liste d&apos;attente</h1>
      <p className="text-sm text-stone-600">
        Quand un rendez-vous est annulé ou déplacé, les personnes en attente pour ce jour reçoivent automatiquement un SMS
        avec un lien pour réserver. La première qui réserve obtient la place.
      </p>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      {dates.length === 0 && (
        <Card>
          <p className="text-sm text-stone-500">Personne en liste d&apos;attente pour le moment.</p>
        </Card>
      )}

      {dates.map((date) => (
        <Card key={date}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              <Link href={`/pro/agenda?date=${date}`} className="hover:underline">
                {capitalize(fmtDayLong(dayStart(date, zone)))}
              </Link>
            </h2>
            <form action={proNotifyWaitlist}>
              <input type="hidden" name="date" value={date} />
              <SubmitButton className="border border-stone-300 bg-white text-stone-700 hover:bg-stone-100">
                Vérifier les places et prévenir
              </SubmitButton>
            </form>
          </div>
          <ul className="divide-y divide-stone-100 text-sm">
            {entries
              .filter((e) => e.desired_date === date)
              .map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="flex-1">
                    <p className="font-medium">
                      {e.customer.name} <span className="font-normal text-stone-500">· {fmtPhone(e.customer.phone)}</span>
                    </p>
                    <p className="text-stone-500">
                      {catalog.services.find((s) => s.id === e.service_id)?.name}
                      {e.staff_id ? ` · avec ${catalog.staff.find((s) => s.id === e.staff_id)?.name}` : " · peu importe qui"}
                      {" · inscrit le "}
                      {toLocal(e.created_at, zone).toFormat("dd/LL HH'h'mm")}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[e.status].cls}`}>{STATUS[e.status].label}</span>
                  <Link href={`/attente/${e.public_token}`} target="_blank" className="text-xs text-brand-600 hover:underline">
                    Lien client ↗
                  </Link>
                  {(e.status === "waiting" || e.status === "offered") && (
                    <form action={proCancelWaitlist}>
                      <input type="hidden" name="id" value={e.id} />
                      <SubmitButton className="px-2 py-1 text-xs text-stone-500 hover:text-red-700">Retirer</SubmitButton>
                    </form>
                  )}
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
```

#### 4.45 `src/app/pro/rappels/page.tsx`

Rappels prévus et envoyés, avec le texte exact.

```tsx
// Rappels automatiques : ce qui est prévu, ce qui est parti, et le texte exact.
import Link from "next/link";
import { requirePro } from "@/lib/auth";
import { getBusiness, getCatalog } from "@/lib/business";
import { listPlannedReminders } from "@/lib/reminders";
import { fmtTime, toLocal } from "@/lib/dates";
import { fmtPhone } from "@/lib/format";
import { Card, Flash, param } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { proRunReminders } from "../actions";

const STATUS = {
  sent: { label: "Envoyé", cls: "bg-emerald-100 text-emerald-800" },
  due: { label: "À envoyer maintenant", cls: "bg-amber-100 text-amber-800" },
  scheduled: { label: "Programmé", cls: "bg-sky-100 text-sky-800" },
  too_late: { label: "Non envoyé (RDV commencé)", cls: "bg-stone-200 text-stone-600" },
};

export default async function RappelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePro();
  const sp = await searchParams;
  const business = await getBusiness();
  const zone = business.timezone;
  const catalog = await getCatalog(business.id);
  const reminders = await listPlannedReminders(business);
  const due = reminders.filter((r) => r.status === "due").length;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Rappels anti-no-show</h1>
      <Flash ok={param(sp.ok)} error={param(sp.erreur)} />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <h2 className="mb-2 font-semibold">Comment ça marche</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
            <li>
              <b>La veille à {business.reminder_day_before_hour} h</b> : rappel avec un lien pour annuler (la place est alors
              proposée à la liste d&apos;attente).
            </li>
            <li>
              <b>Le jour même à {business.reminder_same_day_hour} h</b> : dernier rappel avec l&apos;adresse.
            </li>
            <li>En production, une tâche planifiée appelle l&apos;envoi automatiquement. Ici, en démo, utilisez les boutons.</li>
            <li>Un même rappel n&apos;est jamais envoyé deux fois. Les SMS sont simulés : voir la <Link href="/pro/sms" className="text-brand-600 hover:underline">Boîte SMS</Link>.</li>
          </ul>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Envoyer</h2>
          <div className="space-y-2">
            {(
              [
                ["dus", `Envoyer les rappels dus (${due})`, "bg-brand-600 text-white hover:bg-brand-700"],
                ["veille", "Forcer : rappels pour demain", "border border-stone-300 bg-white hover:bg-stone-100"],
                ["jour", "Forcer : rappels pour aujourd'hui", "border border-stone-300 bg-white hover:bg-stone-100"],
              ] as const
            ).map(([mode, label, cls]) => (
              <form key={mode} action={proRunReminders}>
                <input type="hidden" name="mode" value={mode} />
                <SubmitButton className={`w-full ${cls}`}>{label}</SubmitButton>
              </form>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Rappels pour les rendez-vous d&apos;aujourd&apos;hui et de demain ({reminders.length})</h2>
        {reminders.length === 0 ? (
          <p className="text-sm text-stone-500">
            Aucun rendez-vous confirmé aujourd&apos;hui ni demain. Astuce : générez des données dans « Outils démo ».
          </p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {reminders.map((r) => {
              const start = toLocal(r.appointment.starts_at, zone);
              const staff = catalog.staff.find((s) => s.id === r.appointment.staff_id);
              return (
                <li key={`${r.appointment.id}-${r.kind}`} className="grid gap-2 py-3 text-sm md:grid-cols-[13rem_1fr]">
                  <div>
                    <p className="font-medium">
                      {r.kind === "reminder_day_before" ? "Rappel veille" : "Rappel jour J"} · {r.scheduledFor.toFormat("ccc dd/LL HH'h'mm")}
                    </p>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[r.status].cls}`}>
                      {STATUS[r.status].label}
                    </span>
                    <p className="mt-1 text-xs text-stone-500">
                      RDV {start.toFormat("ccc dd/LL")} {fmtTime(start)} · {staff?.name}
                    </p>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-2">
                    <p className="text-xs text-stone-500">
                      À : {r.appointment.customer.name} ({fmtPhone(r.appointment.customer.phone)})
                      {r.sentAt && ` · envoyé le ${toLocal(r.sentAt, zone).toFormat("dd/LL 'à' HH'h'mm")}`}
                    </p>
                    <p>{r.body}</p>
                    <p className="mt-1 text-[11px] text-stone-400">{r.body.length} caractères</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
```

#### 4.46 `src/app/pro/sms/page.tsx`

Boîte d'envoi SMS simulée.

```tsx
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
```

#### 4.47 `src/app/pro/demo/page.tsx`

Outils de démonstration.

```tsx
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
```

#### 4.48 `src/app/api/cron/rappels/route.ts`

Adresse appelée par la tâche planifiée des rappels.

```ts
// Adresse appelée automatiquement par une tâche planifiée (Vercel Cron)
// pour envoyer les rappels. Protégée par CRON_SECRET.
//   /api/cron/rappels?type=veille  -> rappels pour les RDV de demain
//   /api/cron/rappels?type=jour    -> rappels pour les RDV d'aujourd'hui
import { NextResponse, type NextRequest } from "next/server";
import { getBusiness } from "@/lib/business";
import { sendReminders } from "@/lib/reminders";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  const secret = env.cronSecret;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const type = request.nextUrl.searchParams.get("type");
  const mode = type === "veille" || type === "jour" ? type : "dus";
  const result = await sendReminders(await getBusiness(), mode);
  return NextResponse.json({ ok: true, mode, ...result });
}
```

---

## 5. Guide de démarrage Windows et test de bout en bout

Système de prise de rendez-vous en ligne avec rappels anti-no-show, pour un salon fictif (**Maison Camélia**).
Tout tourne **gratuitement** : Supabase (plan Free) pour la base de données, votre PC pour le site.
**Aucun SMS n'est envoyé** : ils sont simulés et visibles dans l'espace pro.

---

### Étape 1 — Installer les outils (une seule fois)

Ouvrez **PowerShell** (menu Démarrer → tapez « PowerShell »).

```powershell
# Node.js (fait tourner le site). Version 20.9 minimum.
winget install OpenJS.NodeJS.LTS

# Visual Studio Code (éditeur de code gratuit, recommandé)
winget install Microsoft.VisualStudioCode
```

**Fermez puis rouvrez PowerShell**, puis vérifiez :

```powershell
node -v   # doit afficher v20.9 ou plus (ex. v24.x)
npm -v
```

> Si plus tard une commande affiche « l'exécution de scripts est désactivée sur ce système », tapez une fois :
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` puis répondez `O`.

---

### Étape 2 — Créer la base de données Supabase (gratuit)

1. Allez sur **supabase.com** → *Start your project* → créez un compte (GitHub ou e-mail).
2. *New project* :
   - Name : `rdv-demo`
   - Database password : cliquez *Generate a password* et **gardez-le** dans un endroit sûr
   - Region : **West EU (Paris)** (ou la région européenne la plus proche)
   - Plan : **Free**
   - Attendez 1 à 2 minutes que le projet soit prêt.
3. Menu de gauche → **SQL Editor** → *New query* :
   - Collez **tout** le fichier `supabase/01_schema.sql` → bouton **Run**.
     Résultat attendu : `Success. No rows returned`.
     (Si Supabase demande une confirmation pour une requête « destructive », validez : c'est normal.)
   - *New query* à nouveau → collez **tout** `supabase/02_salon_demo.sql` → **Run** (confirmez si demandé).
4. Vérification : menu **Table Editor** → la table `services` contient 7 prestations.
5. Récupérez deux informations (à coller à l'étape 4) :
   - **L'adresse du projet** (*Project URL*, de la forme `https://xxxxx.supabase.co`) : sur la page d'accueil du projet
     ou dans *Project Settings* → *Data API*.
   - **La clé secrète** : *Project Settings* → *API Keys* → section *Secret keys* (commence par `sb_secret_`).
     Sur un ancien projet : la clé nommée `service_role`.
     ⚠️ Cette clé donne tous les droits sur la base : ne la partagez jamais et ne la mettez jamais sur GitHub.

> Plan Free : le projet se met en pause après environ une semaine sans activité. Pour le réveiller :
> tableau de bord Supabase → *Restore project*.

---

### Étape 3 — Récupérer le code

### Option A (recommandée) : à partir du fichier `rdv-demo.zip`

```powershell
cd $HOME\Documents
Expand-Archive -Path "$HOME\Downloads\rdv-demo.zip" -DestinationPath .
cd rdv-demo
npm install
```

### Option B : créer le projet et copier-coller les fichiers un par un

```powershell
cd $HOME\Documents
npx create-next-app@16.5.3 rdv-demo --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes
cd rdv-demo
npm install @supabase/supabase-js@2.120.1 zod@4.6.7 luxon@3.7.2 libphonenumber-js@1.13.19
npm install -D @types/luxon@3.7.6
Remove-Item public\*.svg
code .
```

Puis, dans VS Code, créez chaque fichier du document `LIVRABLE.md` (section « Code de tous les fichiers ») :
clic droit dans l'explorateur → *Nouveau fichier* → tapez le chemin complet, par exemple
`src/app/rdv/[token]/page.tsx` (VS Code crée les dossiers tout seul), puis collez le code.
Les fichiers `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx` et `src/app/globals.css` existent déjà :
**remplacez tout leur contenu**. Dans `.gitignore`, ajoutez la ligne `!.env.example` sous la ligne `.env*`.

---

### Étape 4 — Les variables d'environnement (`.env.local`)

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Remplissez :

| Variable | Valeur |
|---|---|
| `SUPABASE_URL` | l'adresse du projet Supabase (étape 2) |
| `SUPABASE_SECRET_KEY` | la clé secrète Supabase (étape 2) |
| `BUSINESS_SLUG` | `maison-camelia` (ne changez pas pour la démo) |
| `APP_URL` | `http://localhost:3000` |
| `PRO_PASSWORD` | le mot de passe de l'espace pro, au choix |
| `SESSION_SECRET` | une longue phrase aléatoire (voir ci-dessous) |
| `CRON_SECRET` | un autre mot de passe, au choix |
| `SMS_MODE` | `simulation` |

Pour générer un `SESSION_SECRET` aléatoire :

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { [byte](Get-Random -Maximum 256) }))
```

Enregistrez le fichier (Ctrl+S).

---

### Étape 5 — Lancer le site en local

```powershell
npm run dev
```

- Site public : <http://localhost:3000>
- Espace pro : <http://localhost:3000/pro> (mot de passe = `PRO_PASSWORD`)
- Pour arrêter : **Ctrl + C** dans PowerShell.
- Après toute modification de `.env.local` : arrêtez (Ctrl+C) et relancez `npm run dev`.

**Première fois** : espace pro → **Outils démo** → **Générer les données de démo**
(crée des clients, 5 semaines de rendez-vous et un jour complet avec 2 personnes en liste d'attente).

---

### Étape 6 — Tester la démo de bout en bout

| # | Action | Résultat attendu |
|---|---|---|
| 1 | Accueil → *Prendre rendez-vous* → *Coupe homme* | Les jours s'affichent ; dimanche, lundi et les jours fériés sont « Fermé » |
| 2 | Regarder les horaires d'aujourd'hui | Aucun horaire passé, ni dans les 2 prochaines heures |
| 3 | Choisir un horaire, saisir un nom et `06 39 98 12 34` → *Confirmer* | Écran « Rendez-vous confirmé ! » |
| 4 | Retourner sur *Prendre rendez-vous*, même prestation et même jour | L'horaire réservé a disparu |
| 5 | Ouvrir `/reserver` dans 2 onglets, choisir *Coupe homme* **avec Camille**, le même jour et le même horaire, valider dans l'un puis dans l'autre | Le 2ᵉ affiche « Désolé, ce créneau vient d'être pris » |
| 6 | Saisir un téléphone faux (`01 02 03`) | « Ce numéro de téléphone ne semble pas valide » |
| 7 | Espace pro → **Boîte SMS** | Le SMS de confirmation, avec son lien cliquable |
| 8 | Cliquer le lien du SMS → *Je serai bien là*, puis *Annuler mon rendez-vous* | Présence confirmée, puis RDV annulé |
| 9 | **Agenda** → ouvrir le jour « complet » (indiqué après la génération) → cliquer un RDV de Yanis → *Annuler* | « Rendez-vous annulé » |
| 10 | **Boîte SMS** → filtre *Place libérée* → cliquer le lien → choisir un horaire | Le client en attente obtient la place |
| 11 | Ouvrir un RDV à venir → *Déplacer* : choisir un jour → *Voir les horaires libres* → cliquer une heure | « Rendez-vous déplacé », SMS de déplacement |
| 12 | **Fermetures & blocages** → bloquer Yanis demain de 12h à 14h | Le blocage apparaît en gris dans l'agenda ; ces horaires ne sont plus proposés |
| 13 | **Rappels** → *Forcer : rappels pour demain* (2 fois) | 1ʳᵉ fois : « X rappels envoyés » ; 2ᵉ fois : « Aucun nouveau rappel » (jamais de doublon) |
| 14 | **Tableau de bord** | RDV, remplissage, no-shows, chiffre d'affaires estimé, rappels envoyés |
| 15 | Sur le tableau de bord, un RDV passé « Confirmé » → *Venu* ou *Absent* | Les statistiques de no-show se mettent à jour |

Le scénario de démo conseillé pour un prospect (5 minutes) est dans **Outils démo**.

---

### Problèmes fréquents

| Message | Solution |
|---|---|
| `La variable d'environnement ... est manquante` | Vérifiez `.env.local`, enregistrez, relancez `npm run dev` |
| `Aucun commerce avec le slug "maison-camelia"` | Exécutez `supabase/02_salon_demo.sql` dans Supabase |
| `Erreur base de données ... fetch failed` | Mauvaise `SUPABASE_URL`, ou projet Supabase en pause |
| `Invalid API key` / `permission denied` | Mauvaise clé : prenez la clé **secrète** (pas la « publishable ») |
| `Port 3000 is in use` | Un autre `npm run dev` tourne déjà : fermez l'autre fenêtre PowerShell |
| `l'exécution de scripts est désactivée` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |

---

### Mise en ligne gratuite sur Vercel

Le plan **Hobby** de Vercel est gratuit, mais réservé à un usage **personnel et non commercial** : parfait pour
montrer la démo, à remplacer par le plan Pro (20 $/mois) dès qu'un client paie.

**Prérequis :** l'étape 2 (base Supabase) est faite. Le site en ligne utilise la même base que votre PC.

1. Allez sur **vercel.com** → *Sign Up* → **Continue with GitHub** (compte gratuit, plan *Hobby*).
   Autorisez Vercel à accéder à GitHub.
2. Bouton **Add New…** → **Project**. Dans *Import Git Repository*, choisissez **rdv-demo** → **Import**.
   (Il n'apparaît pas ? Cliquez *Adjust GitHub App Permissions* et donnez l'accès au dépôt `rdv-demo`.)
3. Écran *Configure Project* : laissez *Framework Preset* sur **Next.js** et *Root Directory* sur `./`.
   Ouvrez **Environment Variables** et ajoutez ces 7 variables (*Key* à gauche, *Value* à droite) :

   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | la même que dans votre `.env.local` |
   | `SUPABASE_SECRET_KEY` | la même que dans votre `.env.local` |
   | `BUSINESS_SLUG` | `maison-camelia` |
   | `PRO_PASSWORD` | **un vrai mot de passe** (le site est public !) |
   | `SESSION_SECRET` | une nouvelle phrase aléatoire (commande PowerShell de l'étape 4) |
   | `CRON_SECRET` | une autre phrase aléatoire (même commande) |
   | `SMS_MODE` | `simulation` |

   Astuce : vous pouvez coller tout le contenu de `.env.local` d'un coup dans le premier champ *Key*.
   **Supprimez alors la ligne `APP_URL`** : en ligne, l'adresse est détectée automatiquement (sinon les liens des
   SMS pointeraient vers `localhost`).
4. Cliquez **Deploy**. Après 1 à 2 minutes : *Congratulations!* → **Continue to Dashboard**.
   L'adresse du site s'affiche sous *Domains* (par exemple `rdv-demo-xxxx.vercel.app`).
5. Testez : ouvrez cette adresse, puis `/pro` → **Outils démo** → **Générer les données de démo**.

**Bon à savoir**

- Chaque `git push` sur la branche `main` remet le site à jour automatiquement.
- Les rappels partent seuls chaque jour (onglet **Settings → Cron Jobs** du projet Vercel) : vers 18 h–19 h pour la
  veille et 7 h–8 h pour le jour même, heure de Paris (sur le plan gratuit, l'heure exacte peut varier dans l'heure).
  Ces passages quotidiens sollicitent aussi la base, ce qui devrait éviter la mise en pause du projet Supabase gratuit.
- Une variable modifiée dans Vercel ne s'applique qu'au déploiement suivant : onglet **Deployments** → **⋯** → **Redeploy**.
- Pour retirer la démo d'Internet : **Settings → General → Delete Project**.

| Problème en ligne | Solution |
|---|---|
| Page « Application error » | Onglet **Logs** du projet Vercel : le message indique la variable manquante ou la clé Supabase incorrecte |
| Les liens des SMS pointent vers `localhost` | Supprimez la variable `APP_URL` dans Vercel, puis *Redeploy* |
| Déploiement refusé à cause des « Cron Jobs » | Supprimez le fichier `vercel.json`, faites un `git push` : le site marche, seuls les rappels automatiques sont désactivés (les boutons de la page Rappels restent disponibles) |

---

### Adapter à un vrai commerce

- **Nom, adresse, prestations, prix, horaires, employés, fermetures** : copiez `supabase/02_salon_demo.sql`,
  modifiez les valeurs, changez `v_slug`, exécutez-le dans Supabase, puis mettez le même slug dans `BUSINESS_SLUG`.
- **Textes des SMS** : `src/lib/sms-templates.ts`.
- **Couleurs** : `src/app/globals.css` (variables `--color-brand-...`).
- **Règles** (pas de 15 min, délai de 2 h, 30 jours, heures des rappels) : colonnes de la table `businesses`.


---

## 6. Passer de la démo à un vrai client payant

### Ce qui reste à faire

| # | Chantier | Pourquoi | Coût |
|---|---|---|---|
| 1 | **Mise en ligne sur Vercel** (avec votre accord) | Le site doit être accessible aux clients | Plan **Pro** obligatoire pour un usage commercial : **20 $/mois par membre** (le plan Hobby gratuit est réservé à un usage personnel, non commercial) |
| 2 | **Supabase en plan Pro** | Le plan Free se met en pause après une semaine d'inactivité et n'offre pas de sauvegardes exploitables | **25 $/mois** (1 projet inclus, ~10 $/mois par projet supplémentaire) |
| 3 | **Vrai fournisseur SMS** (OVH, Brevo, Twilio…) : modifier `src/lib/sms.ts` | Envoyer réellement confirmations et rappels | **≈ 0,045 à 0,06 € HT par SMS** (OVH : 0,06 € HT par lot de 100, dégressif). Un RDV = 3 SMS (confirmation + 2 rappels). Exemple : 300 RDV/mois ≈ 900 SMS ≈ **45 à 55 €/mois**, jusqu'au double tant que les rappels dépassent 160 caractères |
| 4 | **Liens courts** dans les SMS (ex. `camelia.fr/r/k3Fx9`) | Les rappels font ~170 caractères à cause du lien : ils comptent pour 2 SMS | Développement ; nécessite le nom de domaine |
| 5 | **Nom de domaine** (ex. `rdv.maison-camelia.fr`) | Liens crédibles dans les SMS, image professionnelle | **≈ 10 à 20 €/an** |
| 6 | **Saisie d'un RDV par le pro** depuis l'agenda (client qui appelle) | Aujourd'hui le pro doit passer par la page publique | Développement |
| 7 | **Écrans de réglage** (prestations, prix, horaires, employés) | Aujourd'hui ces réglages se font dans le fichier SQL | Développement |
| 8 | **Vrais comptes utilisateurs** (Supabase Auth : un accès par employé, mot de passe oublié) | Remplacer le mot de passe unique de la démo | Inclus dans Supabase (0 €) ; développement |
| 9 | **Protection anti-abus** : captcha (Cloudflare Turnstile, gratuit), limite de RDV par numéro, éventuellement code de vérification par SMS | Éviter les fausses réservations | 0 € (+ coût d'un SMS par vérification si activée) |
| 10 | **RGPD et mentions légales** : politique de confidentialité, durée de conservation des données clients, contrats de sous-traitance (Supabase, Vercel, fournisseur SMS), hébergement en Europe | Obligation légale dès les premières données réelles | 0 € avec les modèles de la CNIL ; quelques centaines d'euros si vous faites relire par un juriste |
| 11 | **Rappels à l'heure exacte** : tâche planifiée toutes les 15 min (Vercel Pro le permet) au lieu de 2 passages par jour | Précision des envois, changement d'heure été/hiver | Inclus dans Vercel Pro |
| 12 | **Plusieurs commerces sur une seule installation** (adresse ou sous-domaine par commerce, back-office) | Vendre à plusieurs clients sans multiplier les coûts | Développement ; ensuite Vercel + Supabase sont partagés entre tous les clients |
| 13 | **Suivi des erreurs et sauvegardes** (ex. Sentry, offre gratuite) + tests automatiques | Être prévenu en cas de panne | 0 € pour un petit volume |
| 14 | **Option : acompte en ligne** contre les no-shows (Stripe) | Argument de vente fort | Pas d'abonnement ; commission par paiement (environ 1,5 % + 0,25 € pour une carte européenne standard, à vérifier sur stripe.com) |
| 15 | **Option : confirmation par e-mail** en plus ou à la place du SMS | Réduire le coût des SMS | Offres gratuites de quelques milliers d'e-mails par mois chez la plupart des fournisseurs |

### Budget mensuel indicatif pour un salon

| Poste | Coût |
|---|---|
| Vercel Pro (1 membre) | ≈ 20 $ |
| Supabase Pro | ≈ 25 $ |
| SMS (300 RDV/mois) | ≈ 45 à 110 € |
| Nom de domaine | ≈ 1 à 2 € (10–20 €/an) |
| **Total** | **≈ 90 à 160 € par mois** |

Bon à savoir pour votre prix de vente : avec le chantier n°12, Vercel et Supabase (≈ 45 $/mois) sont partagés entre tous
vos clients. Le coût propre à chaque commerce devient essentiellement ses SMS, que vous pouvez refacturer.

*Tarifs indicatifs relevés en décembre 2026, hors taxes, à vérifier sur les sites des fournisseurs avant tout
engagement. Aucun de ces services n'a été souscrit.*

---

## 7. Ce qui a été vérifié

Le projet a été construit et testé de bout en bout dans un environnement Linux, avec PostgreSQL 16 et PostgREST
(le même moteur que celui que Supabase utilise). Un navigateur automatisé a joué tout le scénario. **20 vérifications sur
20 sont réussies, et aucune erreur n'apparaît dans le navigateur.**

- Réservation complète sur mobile ; le premier créneau proposé respecte le délai de 2 h.
- Un téléphone invalide est refusé.
- Une double réservation est refusée par la base de données. Deux onglets qui visent le même créneau : le second est refusé.
- La connexion pro fonctionne, et un mauvais mot de passe est refusé.
- La génération de la démo crée 398 RDV et 1 004 SMS, dont un jour complet.
- L'agenda s'affiche en vue jour et en vue semaine.
- Annulation par le pro : la personne en liste d'attente est prévenue, réserve en un clic, et la 2ᵉ personne voit « plus de place ».
- Un rendez-vous peut être déplacé, et un créneau bloqué s'affiche dans l'agenda.
- Les rappels de la veille partent (17 envoyés) ; un 2ᵉ envoi n'en renvoie aucun.
- Côté client, « Je serai là » puis l'annulation fonctionnent.
- Un client peut s'inscrire sur la liste d'attente depuis la page publique.
- Un lien invalide renvoie une page 404.
- L'adresse des rappels automatiques refuse tout appel sans le secret.
- La compilation de production (`npm run build`), la vérification TypeScript et ESLint passent sans erreur.

**Pas encore testé :** le projet n'a pas été lancé sur un vrai projet Supabase en ligne, ni sur Windows. Ce sera fait à
l'étape 2 du guide. Si un message d'erreur apparaît, le tableau « Problèmes fréquents » donne la solution.
