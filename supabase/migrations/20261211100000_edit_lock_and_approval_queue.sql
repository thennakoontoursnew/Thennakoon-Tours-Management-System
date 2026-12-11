-- Migration: 20261211100000_edit_lock_and_approval_queue.sql
-- Purpose:
--   1. Add `public.is_owner_user(uid)` helper matching ALL active `role = 'owner'` accounts in `public.profiles`
--      (distinct from `public.is_primary_system_owner` which remains restricted to Senitha Anujaya for Settings).
--   2. Add RLS policy ensuring active `owner` accounts can read the Staff Activity Log Sheet (`public.audit_logs`).
--   3. Add one-time edit lock tracking columns (`staff_edit_count`, `last_edited_by`, `last_edited_at`) to
--      `public.vehicles`, `public.customers`, `public.vehicle_owners`, and `public.drivers`.
--   4. Create `public.edit_approval_requests` table + RLS policies for anti-fraud staff edit approval workflow.

CREATE OR REPLACE FUNCTION public.is_owner_user(uid uuid DEFAULT auth.uid())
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
      AND p.role = 'owner'
      AND p.is_active = true
  );
$$;

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS staff_edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_edited_by uuid,
  ADD COLUMN IF NOT EXISTS last_edited_at timestamptz;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS staff_edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_edited_by uuid,
  ADD COLUMN IF NOT EXISTS last_edited_at timestamptz;

ALTER TABLE public.vehicle_owners
  ADD COLUMN IF NOT EXISTS staff_edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_edited_by uuid,
  ADD COLUMN IF NOT EXISTS last_edited_at timestamptz;

ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS staff_edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_edited_by uuid,
  ADD COLUMN IF NOT EXISTS last_edited_at timestamptz;

CREATE TABLE IF NOT EXISTS public.edit_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('vehicle', 'customer', 'vehicle_owner', 'driver')),
  entity_id uuid NOT NULL,
  entity_label text,
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_by_name text,
  requested_by_role text,
  change_reason text NOT NULL,
  proposed_changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  previous_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  empty_additions jsonb DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_name text,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_edit_approval_requests_status_created
  ON public.edit_approval_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_edit_approval_requests_entity
  ON public.edit_approval_requests (entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_edit_approval_requests_requester
  ON public.edit_approval_requests (requested_by, created_at DESC);

ALTER TABLE public.edit_approval_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_logs' AND policyname = 'Active owners can view all audit logs'
  ) THEN
    CREATE POLICY "Active owners can view all audit logs"
      ON public.audit_logs
      FOR SELECT
      USING (public.is_owner_user(auth.uid()) = true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'edit_approval_requests' AND policyname = 'Staff can submit own edit approval requests'
  ) THEN
    CREATE POLICY "Staff can submit own edit approval requests"
      ON public.edit_approval_requests
      FOR INSERT
      TO authenticated
      WITH CHECK (
        public.is_user_active(auth.uid()) = true
        AND requested_by = auth.uid()
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'edit_approval_requests' AND policyname = 'Staff view own and Owners view all edit approval requests'
  ) THEN
    CREATE POLICY "Staff view own and Owners view all edit approval requests"
      ON public.edit_approval_requests
      FOR SELECT
      TO authenticated
      USING (
        public.is_owner_user(auth.uid()) = true
        OR (public.is_user_active(auth.uid()) = true AND requested_by = auth.uid())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'edit_approval_requests' AND policyname = 'Owners can approve or reject edit requests'
  ) THEN
    CREATE POLICY "Owners can approve or reject edit requests"
      ON public.edit_approval_requests
      FOR UPDATE
      TO authenticated
      USING (public.is_owner_user(auth.uid()) = true)
      WITH CHECK (public.is_owner_user(auth.uid()) = true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
