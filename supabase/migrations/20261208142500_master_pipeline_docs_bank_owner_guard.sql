-- Master Pipeline, Documents, Bank Details, Utility Bills & Primary Owner Settings Guard Migration

-- 1. Bank details on customers and vehicle_owners
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS bank_branch TEXT,
  ADD COLUMN IF NOT EXISTS account_holder_name TEXT,
  ADD COLUMN IF NOT EXISTS account_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_swift_or_notes TEXT;

ALTER TABLE public.vehicle_owners
  ADD COLUMN IF NOT EXISTS account_holder_name TEXT,
  ADD COLUMN IF NOT EXISTS account_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_swift_or_notes TEXT;

UPDATE public.vehicle_owners
SET
  account_holder_name = COALESCE(NULLIF(trim(account_holder_name), ''), bank_account_name),
  account_number = COALESCE(NULLIF(trim(account_number), ''), bank_account_number)
WHERE account_holder_name IS NULL OR account_number IS NULL;

-- 2. Note metadata columns and vehicle_notes / booking_notes tables
ALTER TABLE public.customer_notes
  ADD COLUMN IF NOT EXISTS note_type TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS is_important BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.vehicle_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  note_type TEXT NOT NULL DEFAULT 'general',
  is_important BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_notes_vehicle_id ON public.vehicle_notes(vehicle_id);
ALTER TABLE public.vehicle_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage vehicle notes" ON public.vehicle_notes;
CREATE POLICY "Staff manage vehicle notes"
  ON public.vehicle_notes
  FOR ALL
  USING (public.is_user_active(auth.uid()) = true)
  WITH CHECK (public.is_user_active(auth.uid()) = true);

CREATE TABLE IF NOT EXISTS public.booking_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  note_type TEXT NOT NULL DEFAULT 'general',
  is_important BOOLEAN NOT NULL DEFAULT false,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_notes_booking_id ON public.booking_notes(booking_id);
ALTER TABLE public.booking_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage booking notes" ON public.booking_notes;
CREATE POLICY "Staff manage booking notes"
  ON public.booking_notes
  FOR ALL
  USING (public.is_user_active(auth.uid()) = true)
  WITH CHECK (public.is_user_active(auth.uid()) = true);

-- 3. Unified document columns, utility bill types, and owner_documents table
ALTER TABLE public.customer_documents
  ADD COLUMN IF NOT EXISTS pcloud_path TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT;

ALTER TABLE public.vehicle_documents
  ADD COLUMN IF NOT EXISTS pcloud_path TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT;

ALTER TABLE public.driver_documents
  ADD COLUMN IF NOT EXISTS pcloud_path TEXT,
  ADD COLUMN IF NOT EXISTS file_url TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

UPDATE public.driver_documents
SET file_url = COALESCE(file_url, public_url)
WHERE file_url IS NULL AND public_url IS NOT NULL;

ALTER TABLE public.customer_documents DROP CONSTRAINT IF EXISTS customer_documents_document_type_check;
ALTER TABLE public.customer_documents
  ADD CONSTRAINT customer_documents_document_type_check
  CHECK (document_type = ANY (ARRAY[
    'nic_front', 'nic_back', 'passport', 'driving_license', 'driving_license_front', 'driving_license_back',
    'company_registration', 'authorization_letter', 'water_bill', 'electricity_bill',
    'insurance', 'revenue_license', 'registration', 'emission_test', 'fitness_certificate', 'lease_finance',
    'police_clearance', 'medical_certificate', 'profile_photo', 'owner_agreement_copy', 'other'
  ]));

ALTER TABLE public.vehicle_documents DROP CONSTRAINT IF EXISTS vehicle_documents_document_type_check;
ALTER TABLE public.vehicle_documents
  ADD CONSTRAINT vehicle_documents_document_type_check
  CHECK (document_type = ANY (ARRAY[
    'nic_front', 'nic_back', 'passport', 'driving_license', 'driving_license_front', 'driving_license_back',
    'company_registration', 'authorization_letter', 'water_bill', 'electricity_bill',
    'insurance', 'revenue_license', 'registration', 'emission_test', 'fitness_certificate', 'lease_finance',
    'police_clearance', 'medical_certificate', 'profile_photo', 'owner_agreement_copy', 'other'
  ]));

ALTER TABLE public.driver_documents DROP CONSTRAINT IF EXISTS check_document_type;
ALTER TABLE public.driver_documents DROP CONSTRAINT IF EXISTS driver_documents_document_type_check;
ALTER TABLE public.driver_documents
  ADD CONSTRAINT driver_documents_document_type_check
  CHECK (document_type = ANY (ARRAY[
    'nic_front', 'nic_back', 'passport', 'driving_license', 'driving_license_front', 'driving_license_back',
    'company_registration', 'authorization_letter', 'water_bill', 'electricity_bill',
    'insurance', 'revenue_license', 'registration', 'emission_test', 'fitness_certificate', 'lease_finance',
    'police_clearance', 'medical_certificate', 'profile_photo', 'owner_agreement_copy', 'other'
  ]));

CREATE TABLE IF NOT EXISTS public.owner_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_owner_id UUID NOT NULL REFERENCES public.vehicle_owners(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type = ANY (ARRAY[
    'nic_front', 'nic_back', 'passport', 'driving_license', 'driving_license_front', 'driving_license_back',
    'company_registration', 'authorization_letter', 'water_bill', 'electricity_bill',
    'insurance', 'revenue_license', 'registration', 'emission_test', 'fitness_certificate', 'lease_finance',
    'police_clearance', 'medical_certificate', 'profile_photo', 'owner_agreement_copy', 'other'
  ])),
  document_number TEXT,
  issue_date DATE,
  expiry_date DATE,
  file_url TEXT,
  pcloud_path TEXT,
  file_name TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_owner_documents_owner_id ON public.owner_documents(vehicle_owner_id);
ALTER TABLE public.owner_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage owner documents" ON public.owner_documents;
CREATE POLICY "Staff manage owner documents"
  ON public.owner_documents
  FOR ALL
  USING (public.is_user_active(auth.uid()) = true)
  WITH CHECK (public.is_user_active(auth.uid()) = true);

-- 4. Storage bucket and policies for unified entity documents
INSERT INTO storage.buckets (id, name, public)
VALUES ('entity-documents', 'entity-documents', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read entity-documents" ON storage.objects;
CREATE POLICY "Public read entity-documents"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'entity-documents');

DROP POLICY IF EXISTS "Active staff write entity-documents" ON storage.objects;
CREATE POLICY "Active staff write entity-documents"
  ON storage.objects FOR ALL
  USING (bucket_id = 'entity-documents' AND auth.uid() IS NOT NULL AND public.is_user_active(auth.uid()) = true)
  WITH CHECK (bucket_id = 'entity-documents' AND auth.uid() IS NOT NULL AND public.is_user_active(auth.uid()) = true);

DROP POLICY IF EXISTS "Active staff manage driver-documents" ON storage.objects;
CREATE POLICY "Active staff manage driver-documents"
  ON storage.objects FOR ALL
  USING (bucket_id = 'driver-documents' AND auth.uid() IS NOT NULL AND public.is_user_active(auth.uid()) = true)
  WITH CHECK (bucket_id = 'driver-documents' AND auth.uid() IS NOT NULL AND public.is_user_active(auth.uid()) = true);

-- 5. Exclusive Senitha Anujaya OWNER guard function and strict RLS on settings & templates
CREATE OR REPLACE FUNCTION public.is_primary_system_owner(uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = COALESCE(uid, auth.uid())
      AND p.is_active = true
      AND p.role = 'owner'
      AND (
        p.id = 'c48edc5f-886b-4efc-975c-c5005ad3ce80'::uuid
        OR lower(coalesce(p.email, '')) = 'anujaya@thennakoontours.com'
        OR lower(trim(coalesce(p.full_name, ''))) = 'senitha anujaya'
      )
  );
$$;

DROP POLICY IF EXISTS "Allow all access to company_settings for authenticated users" ON public.company_settings;
DROP POLICY IF EXISTS "Only owner can update company settings" ON public.company_settings;
DROP POLICY IF EXISTS "Primary owner write company_settings" ON public.company_settings;
DROP POLICY IF EXISTS "Primary owner insert company_settings" ON public.company_settings;
DROP POLICY IF EXISTS "Primary owner update company_settings" ON public.company_settings;
DROP POLICY IF EXISTS "Primary owner delete company_settings" ON public.company_settings;

CREATE POLICY "Primary owner insert company_settings"
  ON public.company_settings FOR INSERT
  WITH CHECK (public.is_primary_system_owner(auth.uid()));

CREATE POLICY "Primary owner update company_settings"
  ON public.company_settings FOR UPDATE
  USING (public.is_primary_system_owner(auth.uid()))
  WITH CHECK (public.is_primary_system_owner(auth.uid()));

CREATE POLICY "Primary owner delete company_settings"
  ON public.company_settings FOR DELETE
  USING (public.is_primary_system_owner(auth.uid()));

DROP POLICY IF EXISTS "system_settings_policy" ON public.system_settings;
DROP POLICY IF EXISTS "Active users read system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "Primary owner write system_settings" ON public.system_settings;

CREATE POLICY "Active users read system_settings"
  ON public.system_settings FOR SELECT
  USING (public.is_user_active(auth.uid()) = true);

CREATE POLICY "Primary owner write system_settings"
  ON public.system_settings FOR ALL
  USING (public.is_primary_system_owner(auth.uid()))
  WITH CHECK (public.is_primary_system_owner(auth.uid()));

DROP POLICY IF EXISTS "Document templates policy" ON public.document_templates;
DROP POLICY IF EXISTS "Document templates select policy" ON public.document_templates;
DROP POLICY IF EXISTS "Document templates write policy" ON public.document_templates;
DROP POLICY IF EXISTS "Active users select document_templates" ON public.document_templates;
DROP POLICY IF EXISTS "Primary owner insert document_templates" ON public.document_templates;
DROP POLICY IF EXISTS "Primary owner update document_templates" ON public.document_templates;
DROP POLICY IF EXISTS "Primary owner delete document_templates" ON public.document_templates;

CREATE POLICY "Active users select document_templates"
  ON public.document_templates FOR SELECT
  USING (public.is_user_active(auth.uid()) = true);

CREATE POLICY "Primary owner insert document_templates"
  ON public.document_templates FOR INSERT
  WITH CHECK (public.is_primary_system_owner(auth.uid()));

CREATE POLICY "Primary owner update document_templates"
  ON public.document_templates FOR UPDATE
  USING (public.is_primary_system_owner(auth.uid()))
  WITH CHECK (public.is_primary_system_owner(auth.uid()));

CREATE POLICY "Primary owner delete document_templates"
  ON public.document_templates FOR DELETE
  USING (public.is_primary_system_owner(auth.uid()));

NOTIFY pgrst, 'reload schema';
