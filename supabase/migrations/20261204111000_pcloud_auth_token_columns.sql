-- Persist verified long-lived pCloud direct-auth session token and resolved data center region
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS pcloud_auth_token TEXT,
  ADD COLUMN IF NOT EXISTS pcloud_verified_region TEXT;
