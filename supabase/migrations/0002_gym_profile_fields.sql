-- Add customizable Gym Profile fields for the Owner dashboard & header greeting.
alter table public.gyms
  add column if not exists owner_name text default 'Owner',
  add column if not exists location text,
  add column if not exists student_monthly_php numeric(10, 2) default 500.00 check (student_monthly_php is null or student_monthly_php > 0);
