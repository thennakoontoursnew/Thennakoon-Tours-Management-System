-- Migration: Per-Vehicle Photo & Video Media Hub stored directly in pCloud
-- Categories:
--   raw_photo         -> Photos_Original
--   watermarked_photo -> Photos_Watermarked
--   raw_video         -> Videos_Raw
--   edited_video      -> Videos_Edited

CREATE TABLE IF NOT EXISTS public.vehicle_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  media_category TEXT NOT NULL CHECK (
    media_category IN ('raw_photo', 'watermarked_photo', 'raw_video', 'edited_video')
  ),
  file_name TEXT NOT NULL,
  mime_type TEXT,
  file_size BIGINT,
  pcloud_file_id TEXT,
  pcloud_path TEXT NOT NULL,
  pcloud_public_link TEXT,
  caption TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_media_vehicle_category
  ON public.vehicle_media (vehicle_id, media_category, created_at DESC);

ALTER TABLE public.vehicle_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vehicle_media_staff_select ON public.vehicle_media;
CREATE POLICY vehicle_media_staff_select
  ON public.vehicle_media FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS vehicle_media_staff_insert ON public.vehicle_media;
CREATE POLICY vehicle_media_staff_insert
  ON public.vehicle_media FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS vehicle_media_staff_update ON public.vehicle_media;
CREATE POLICY vehicle_media_staff_update
  ON public.vehicle_media FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS vehicle_media_staff_delete ON public.vehicle_media;
CREATE POLICY vehicle_media_staff_delete
  ON public.vehicle_media FOR DELETE
  USING (auth.uid() IS NOT NULL);

NOTIFY pgrst, 'reload schema';
