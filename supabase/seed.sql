-- =============================================================================
-- FloorCheck Demo Seed: Iron Yard Talamban (Cebu City, Philippines)
-- Run AFTER 0001_init_floorcheck.sql in Supabase SQL Editor.
-- Creates 1 gym, 1 owner, 1 staff, and 8 members spanning:
--   paid, grace (Day 2), pending_verification, overdue (Day 6 & Day 14, plus NULL)
-- Note: Password for all demo accounts is: FloorCheck2026!
-- =============================================================================

do $$
declare
  v_gym_id uuid := '11111111-1111-4111-8111-111111111111';
  v_today date := (now() at time zone 'Asia/Manila')::date;

  -- User UUIDs
  v_owner_id uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  v_staff_id uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  v_m1 uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_m2 uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
  v_m3 uuid := 'bbbbbbbb-0000-4000-8000-000000000003';
  v_m4 uuid := 'bbbbbbbb-0000-4000-8000-000000000004';
  v_m5 uuid := 'bbbbbbbb-0000-4000-8000-000000000005';
  v_m6 uuid := 'bbbbbbbb-0000-4000-8000-000000000006';
  v_m7 uuid := 'bbbbbbbb-0000-4000-8000-000000000007';
  v_m8 uuid := 'bbbbbbbb-0000-4000-8000-000000000008';

  -- Membership UUIDs
  v_mem_owner uuid := 'cccccccc-0000-4000-8000-000000000001';
  v_mem_staff uuid := 'cccccccc-0000-4000-8000-000000000002';
  v_mem1 uuid := 'dddddddd-0000-4000-8000-000000000001';
  v_mem2 uuid := 'dddddddd-0000-4000-8000-000000000002';
  v_mem3 uuid := 'dddddddd-0000-4000-8000-000000000003';
  v_mem4 uuid := 'dddddddd-0000-4000-8000-000000000004';
  v_mem5 uuid := 'dddddddd-0000-4000-8000-000000000005';
  v_mem6 uuid := 'dddddddd-0000-4000-8000-000000000006';
  v_mem7 uuid := 'dddddddd-0000-4000-8000-000000000007';
  v_mem8 uuid := 'dddddddd-0000-4000-8000-000000000008';
begin
  -- 1. Gym
  insert into public.gyms (
    id, slug, name, address, grace_days, floor_expiry_minutes,
    default_monthly_php, gcash_account_name, gcash_number,
    optional_lat, optional_lng, optional_max_meters
  )
  values (
    v_gym_id,
    'iron-yard-talamban',
    'Iron Yard Talamban',
    'Gov. M. Cuenco Ave, Talamban, Cebu City',
    3,
    150,
    650.00,
    'IRON YARD TALAMBAN',
    '0917 555 0148',
    10.3712,
    123.9136,
    250
  )
  on conflict (slug) do nothing;

  -- 2. Auth users (demo passwords hashed with bcrypt)
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values
    (v_owner_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@ironyard.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Ramon Villamor","nickname":"Kuya Mon"}'::jsonb, now(), now()),
    (v_staff_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'staff@ironyard.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Jessa Caballes","nickname":"Ate Jessa"}'::jsonb, now(), now()),
    (v_m1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'paolo@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Paolo Mendoza","nickname":"Pao"}'::jsonb, now(), now()),
    (v_m2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'karla@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Karla Abella","nickname":"Karls"}'::jsonb, now(), now()),
    (v_m3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'miguel@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Miguel Tan","nickname":"Miggy"}'::jsonb, now(), now()),
    (v_m4, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bea@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Bea Laborte","nickname":"Bea"}'::jsonb, now(), now()),
    (v_m5, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'jomar@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Jomar Quijano","nickname":"Jomar"}'::jsonb, now(), now()),
    (v_m6, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nicole@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Nicole Uy","nickname":"Nic"}'::jsonb, now(), now()),
    (v_m7, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'kyle@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Kyle Bacalso","nickname":"Kyle"}'::jsonb, now(), now()),
    (v_m8, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dana@demo.ph', crypt('FloorCheck2026!', gen_salt('bf')), now(), '{"full_name":"Dana Ortega","nickname":"Dana"}'::jsonb, now(), now())
  on conflict (id) do nothing;

  -- 3. Update profiles with privacy acceptance
  update public.profiles
  set privacy_accepted_at = now(),
      privacy_version = '2026-01'
  where id in (v_owner_id, v_staff_id, v_m1, v_m2, v_m3, v_m4, v_m5, v_m6, v_m7, v_m8);

  -- 4. Memberships
  insert into public.gym_memberships (id, gym_id, user_id, role, status, member_code, plan_name, monthly_amount_php, paid_through_date)
  values
    (v_mem_owner, v_gym_id, v_owner_id, 'owner', 'active', 'IYT-OWN1', 'Owner', 0, v_today + 365),
    (v_mem_staff, v_gym_id, v_staff_id, 'staff', 'active', 'IYT-STF1', 'Staff', 0, v_today + 365),
    -- Overdue Day 14
    (v_mem1, v_gym_id, v_m1, 'member', 'active', 'IYT-101', 'Monthly Unli', 650, v_today - 14),
    -- Overdue Day 6
    (v_mem2, v_gym_id, v_m2, 'member', 'active', 'IYT-102', 'Monthly Unli', 650, v_today - 6),
    -- Unpaid (NULL paid_through_date -> 999)
    (v_mem3, v_gym_id, v_m3, 'member', 'active', 'IYT-103', 'Student Monthly', 500, null),
    -- Grace Day 2
    (v_mem4, v_gym_id, v_m4, 'member', 'active', 'IYT-104', 'Monthly Unli', 650, v_today - 2),
    -- Pending verification (GCash ref submitted)
    (v_mem5, v_gym_id, v_m5, 'member', 'active', 'IYT-105', 'Monthly Unli', 650, v_today - 5),
    -- Paid members
    (v_mem6, v_gym_id, v_m6, 'member', 'active', 'IYT-106', 'Monthly Unli', 650, v_today + 18),
    (v_mem7, v_gym_id, v_m7, 'member', 'active', 'IYT-107', 'Student Monthly', 500, v_today + 9),
    (v_mem8, v_gym_id, v_m8, 'member', 'active', 'IYT-108', 'Monthly Unli', 650, v_today + 24)
  on conflict (gym_id, user_id) do nothing;

  -- 5. Pending GCash proof for Jomar (makes standing -> pending_verification)
  insert into public.payment_records (
    id, gym_id, membership_id, amount_php, months_covered, method,
    raw_ref, normalized_ref, verification_status, notes, logged_by
  )
  values (
    'eeeeeeee-0000-4000-8000-000000000001',
    v_gym_id, v_mem5, 650.00, 1, 'gcash',
    'GC-9041-8821-33', 'GC9041882133', 'pending_verification',
    'Sent via GCash during warm-up', v_m5
  )
  on conflict (id) do nothing;

  -- 6. Active floor check-ins right now (expires in 150 min)
  insert into public.floor_checkins (
    id, gym_id, membership_id, checked_in_at, captured_at, expires_at,
    source, checked_in_by, standing_snapshot, overdue_days_snapshot, client_event_id
  )
  values
    ('ffffffff-0000-4000-8000-000000000001', v_gym_id, v_mem1, now() - interval '42 min', now() - interval '42 min', now() + interval '108 min', 'qr_scan', v_m1, 'overdue', 14, '00000000-0000-4000-9000-000000000001'),
    ('ffffffff-0000-4000-8000-000000000002', v_gym_id, v_mem2, now() - interval '35 min', now() - interval '35 min', now() + interval '115 min', 'qr_scan', v_m2, 'overdue', 6, '00000000-0000-4000-9000-000000000002'),
    ('ffffffff-0000-4000-8000-000000000003', v_gym_id, v_mem3, now() - interval '18 min', now() - interval '18 min', now() + interval '132 min', 'staff_manual', v_staff_id, 'overdue', 999, '00000000-0000-4000-9000-000000000003'),
    ('ffffffff-0000-4000-8000-000000000004', v_gym_id, v_mem4, now() - interval '55 min', now() - interval '55 min', now() + interval '95 min', 'qr_scan', v_m4, 'grace', 2, '00000000-0000-4000-9000-000000000004'),
    ('ffffffff-0000-4000-8000-000000000005', v_gym_id, v_mem5, now() - interval '25 min', now() - interval '25 min', now() + interval '125 min', 'qr_scan', v_m5, 'pending_verification', 5, '00000000-0000-4000-9000-000000000005'),
    ('ffffffff-0000-4000-8000-000000000006', v_gym_id, v_mem6, now() - interval '60 min', now() - interval '60 min', now() + interval '90 min', 'qr_scan', v_m6, 'paid', 0, '00000000-0000-4000-9000-000000000006'),
    ('ffffffff-0000-4000-8000-000000000007', v_gym_id, v_mem7, now() - interval '12 min', now() - interval '12 min', now() + interval '138 min', 'qr_scan', v_m7, 'paid', 0, '00000000-0000-4000-9000-000000000007')
  on conflict (client_event_id) do nothing;

  -- 7. Sample audit log
  insert into public.audit_logs (gym_id, actor_id, action, target_type, target_id, metadata)
  values (
    v_gym_id, v_staff_id, 'checkin.staff_manual', 'gym_memberships', v_mem3::text,
    jsonb_build_object('note', 'Front desk fallback check-in during Globe fiber dip')
  );
end $$;
