-- Allow owner/staff payment pings even when a member is not currently checked in.
-- PostgreSQL UNIQUE constraints allow multiple NULL values, so active visit deduplication stays intact.
alter table public.payment_pings alter column checkin_id drop not null;
