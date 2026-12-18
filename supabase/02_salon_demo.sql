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
