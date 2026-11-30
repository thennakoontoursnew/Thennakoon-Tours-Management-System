-- Migration: payments_allocation_and_receipt_sync
-- Purpose: Add payment_number, payment_for, allocation_label, agreement/extension links,
--          receipt payment_reason, and comprehensive authenticated staff RLS policies.

CREATE SEQUENCE IF NOT EXISTS public.payment_number_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_next_payment_number(
  target_year INTEGER DEFAULT (EXTRACT(YEAR FROM CURRENT_DATE))::INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  next_val BIGINT;
BEGIN
  next_val := nextval('public.payment_number_seq');
  RETURN 'PAY-' || target_year::TEXT || '-' || lpad(next_val::TEXT, 6, '0');
END;
$$;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_number TEXT DEFAULT public.generate_next_payment_number(),
  ADD COLUMN IF NOT EXISTS payment_for TEXT NOT NULL DEFAULT 'invoice',
  ADD COLUMN IF NOT EXISTS allocation_label TEXT,
  ADD COLUMN IF NOT EXISTS agreement_id UUID REFERENCES public.rental_agreements(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS extension_id UUID REFERENCES public.agreement_extensions(id) ON DELETE SET NULL;

UPDATE public.payments
SET payment_number = public.generate_next_payment_number(EXTRACT(YEAR FROM COALESCE(payment_date, created_at, NOW()))::INTEGER)
WHERE payment_number IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payments_payment_number_key'
      AND conrelid = 'public.payments'::regclass
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT payments_payment_number_key UNIQUE (payment_number);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'check_payments_payment_for'
      AND conrelid = 'public.payments'::regclass
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT check_payments_payment_for
      CHECK (payment_for IN ('invoice', 'booking_advance', 'security_deposit', 'agreement_extension', 'extra_charges', 'other'));
  END IF;
END
$$;

ALTER TABLE public.receipts
  ADD COLUMN IF NOT EXISTS payment_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_payment_for ON public.payments(payment_for);
CREATE INDEX IF NOT EXISTS idx_payments_customer_id ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_date ON public.payments(payment_date DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'payments' AND policyname = 'payments_staff_access'
  ) THEN
    CREATE POLICY payments_staff_access
      ON public.payments
      FOR ALL
      TO authenticated
      USING (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      )
      WITH CHECK (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'receipts' AND policyname = 'receipts_staff_access'
  ) THEN
    CREATE POLICY receipts_staff_access
      ON public.receipts
      FOR ALL
      TO authenticated
      USING (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      )
      WITH CHECK (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'invoices' AND policyname = 'invoices_admin_access'
  ) THEN
    CREATE POLICY invoices_admin_access
      ON public.invoices
      FOR ALL
      TO authenticated
      USING (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      )
      WITH CHECK (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'bookings' AND policyname = 'bookings_admin_access'
  ) THEN
    CREATE POLICY bookings_admin_access
      ON public.bookings
      FOR ALL
      TO authenticated
      USING (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      )
      WITH CHECK (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'refundable_deposits' AND policyname = 'refundable_deposits_staff_access'
  ) THEN
    CREATE POLICY refundable_deposits_staff_access
      ON public.refundable_deposits
      FOR ALL
      TO authenticated
      USING (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      )
      WITH CHECK (
        public.is_user_active(auth.uid()) AND
        public.get_user_role(auth.uid()) IN ('owner', 'admin', 'manager', 'finance_staff', 'booking_staff', 'operations_staff')
      );
  END IF;
END
$$;
