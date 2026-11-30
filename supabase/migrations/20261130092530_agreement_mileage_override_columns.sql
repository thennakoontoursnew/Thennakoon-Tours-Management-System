-- Migration: agreement_mileage_override_columns
-- Purpose: Store per-agreement mileage quota, daily KM limit, and extra KM charge overrides
--          on rental_agreements and owner_agreements without mutating master vehicles rows.

ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS monthly_km_quota INTEGER,
  ADD COLUMN IF NOT EXISTS allowed_km_per_day NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS extra_km_charge NUMERIC(12, 2);

ALTER TABLE public.owner_agreements
  ADD COLUMN IF NOT EXISTS monthly_km_quota INTEGER,
  ADD COLUMN IF NOT EXISTS allowed_km_per_day NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS extra_km_charge NUMERIC(12, 2);
