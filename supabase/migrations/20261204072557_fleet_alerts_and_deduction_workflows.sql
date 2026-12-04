-- 1. Fleet Manager WhatsApp target on company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS fleet_manager_whatsapp TEXT;

-- 2. Return damage / extra charge structured settlement fields on booking_return_checks and bookings
ALTER TABLE public.booking_return_checks
  ADD COLUMN IF NOT EXISTS damage_charges_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS total_return_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_refund_due NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS additional_balance_due NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS user_deductions_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_refund_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS additional_settlement_due NUMERIC(12,2) NOT NULL DEFAULT 0;

-- 3. Commercial Invoice security-deposit vs. return-damage settlement fields
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS deposit_deductions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS deposit_deductions_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_refund_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_excess_due NUMERIC(12,2) NOT NULL DEFAULT 0;

-- 4. Responsible party tagging and monthly owner payout deduction settlement tracking on expenses
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS responsible_party TEXT NOT NULL DEFAULT 'company',
  ADD COLUMN IF NOT EXISTS billing_month TEXT,
  ADD COLUMN IF NOT EXISTS settled_in_voucher_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS settled_deduction_expense_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'expenses_responsible_party_check'
  ) THEN
    ALTER TABLE public.expenses
      ADD CONSTRAINT expenses_responsible_party_check
      CHECK (responsible_party IN ('company', 'owner', 'customer'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_expenses_owner_deductions_lookup
  ON public.expenses (vehicle_id, responsible_party, expense_date)
  WHERE settled_in_voucher_id IS NULL;

-- 5. Optional structured deduction line items on vehicle_inspections
ALTER TABLE public.vehicle_inspections
  ADD COLUMN IF NOT EXISTS user_deductions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS responsible_party TEXT DEFAULT 'company';

-- 6. Dedicated whatsapp_logs table (complements communication_logs & audit_logs)
CREATE TABLE IF NOT EXISTS public.whatsapp_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type TEXT NOT NULL DEFAULT 'owner',
  recipient_id UUID,
  recipient_name TEXT,
  recipient_phone TEXT NOT NULL,
  alert_category TEXT NOT NULL DEFAULT 'general',
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  entity_type TEXT,
  entity_id UUID,
  message TEXT NOT NULL,
  dispatch_mode TEXT NOT NULL DEFAULT 'manual_link',
  status TEXT NOT NULL DEFAULT 'logged',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'whatsapp_logs'
      AND policyname = 'Allow authenticated staff access to whatsapp_logs'
  ) THEN
    CREATE POLICY "Allow authenticated staff access to whatsapp_logs"
      ON public.whatsapp_logs
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_created_at
  ON public.whatsapp_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_vehicle_category
  ON public.whatsapp_logs (vehicle_id, alert_category, created_at DESC);
