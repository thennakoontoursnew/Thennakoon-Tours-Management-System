-- Add Witness 1 & Witness 2 columns to public.rental_agreements
ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS witness_1_name TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_id TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_address TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_mobile TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_name TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_id TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_address TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_mobile TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_signature_url TEXT;

-- Mirror Witness 1 & Witness 2 columns on public.rental_agreement_versions
ALTER TABLE public.rental_agreement_versions
  ADD COLUMN IF NOT EXISTS witness_1_name TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_id TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_address TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_mobile TEXT,
  ADD COLUMN IF NOT EXISTS witness_1_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_name TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_id TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_address TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_mobile TEXT,
  ADD COLUMN IF NOT EXISTS witness_2_signature_url TEXT;
