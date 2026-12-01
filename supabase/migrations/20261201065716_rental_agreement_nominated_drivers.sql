-- Migration: rental_agreement_nominated_drivers
-- Applied on remote Supabase project qgwflawpaxiqzjjztjvd (version 20261201065716)
-- Purpose: Store repeatable Permitted / Additional Drivers array ({ name, license_number })
--          per User Agreement on rental_agreements and rental_agreement_versions.

ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS nominated_drivers JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.rental_agreement_versions
  ADD COLUMN IF NOT EXISTS nominated_drivers JSONB NOT NULL DEFAULT '[]'::jsonb;
