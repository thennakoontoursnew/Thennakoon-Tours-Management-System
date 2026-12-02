-- Enhance vehicle_inspections for agreement linking, damage notes, and photo attachments
ALTER TABLE public.vehicle_inspections
  ADD COLUMN IF NOT EXISTS agreement_id UUID REFERENCES public.rental_agreements(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS damage_notes TEXT,
  ADD COLUMN IF NOT EXISTS photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_vehicle_inspections_agreement_id
  ON public.vehicle_inspections(agreement_id);

CREATE INDEX IF NOT EXISTS idx_vehicle_inspections_vehicle_date
  ON public.vehicle_inspections(vehicle_id, inspection_date DESC);

-- Ensure vehicle_telemetry allows authenticated management/cleanup in addition to read/insert
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'vehicle_telemetry'
      AND policyname = 'Allow authenticated update delete vehicle_telemetry'
  ) THEN
    CREATE POLICY "Allow authenticated update delete vehicle_telemetry"
      ON public.vehicle_telemetry
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Ensure vehicle_gps_locations is published to supabase_realtime for live dashboard refreshes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'vehicle_gps_locations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.vehicle_gps_locations;
  END IF;
END $$;
