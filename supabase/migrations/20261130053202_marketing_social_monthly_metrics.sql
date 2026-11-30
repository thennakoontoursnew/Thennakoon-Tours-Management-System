-- Migration: marketing_social_monthly_metrics
-- Purpose: Create social_media_monthly_metrics table for monthly per-platform tracking,
--          MoM growth analysis, and printable executive Social Media reports.

CREATE TABLE IF NOT EXISTS public.social_media_monthly_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_month TEXT NOT NULL CHECK (report_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  platform TEXT NOT NULL CHECK (platform IN ('Facebook', 'Instagram', 'TikTok', 'YouTube', 'LinkedIn')),
  reach_views INTEGER NOT NULL DEFAULT 0,
  engagements INTEGER NOT NULL DEFAULT 0,
  new_followers INTEGER NOT NULL DEFAULT 0,
  total_followers INTEGER NOT NULL DEFAULT 0,
  inquiries_generated INTEGER NOT NULL DEFAULT 0,
  ad_spend_lkr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  top_performing_post TEXT,
  next_month_action_plan TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_social_media_monthly_metrics_month_platform UNIQUE (report_month, platform)
);

CREATE INDEX IF NOT EXISTS idx_social_media_monthly_metrics_month
  ON public.social_media_monthly_metrics (report_month DESC);

ALTER TABLE public.social_media_monthly_metrics ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'social_media_monthly_metrics'
      AND policyname = 'social_media_monthly_metrics_policy'
  ) THEN
    CREATE POLICY social_media_monthly_metrics_policy
      ON public.social_media_monthly_metrics
      FOR ALL
      TO public
      USING (auth.uid() IS NOT NULL)
      WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
END
$$;
