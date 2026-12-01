-- Add staff NIC and Address columns to public.profiles for Lessor execution auto-fill
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS nic TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT;

-- Add execution & signatory columns to public.rental_agreements
ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS lessor_officer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lessor_officer_name TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_nic TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_designation TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_address TEXT,
  ADD COLUMN IF NOT EXISTS lessor_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS include_lessor_signature BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS lessee_1_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS lessee_2_signature_url TEXT;

-- Mirror execution & signatory columns on public.rental_agreement_versions for immutable revision history
ALTER TABLE public.rental_agreement_versions
  ADD COLUMN IF NOT EXISTS lessor_officer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lessor_officer_name TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_nic TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_designation TEXT,
  ADD COLUMN IF NOT EXISTS lessor_officer_address TEXT,
  ADD COLUMN IF NOT EXISTS lessor_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS include_lessor_signature BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS lessee_1_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS lessee_2_signature_url TEXT;
