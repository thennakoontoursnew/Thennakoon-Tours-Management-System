-- Ensure UUID primary key default on quotation_items (and verify child item tables)
ALTER TABLE public.quotation_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.booking_vehicles ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.invoice_items ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.invoice_deductions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.booking_charges ALTER COLUMN id SET DEFAULT gen_random_uuid();

-- 1. Add source_detail for custom "Other" lead sources and allow 'ikman_lk' in crm_leads & customers
ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS source_detail TEXT;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS source_detail TEXT;

ALTER TABLE public.crm_leads DROP CONSTRAINT IF EXISTS crm_leads_source_check;
ALTER TABLE public.crm_leads ADD CONSTRAINT crm_leads_source_check CHECK (
  source = ANY (ARRAY[
    'facebook'::text,
    'instagram'::text,
    'tiktok'::text,
    'whatsapp'::text,
    'phone_call'::text,
    'website'::text,
    'google'::text,
    'ikman_lk'::text,
    'walk_in'::text,
    'referral'::text,
    'existing_customer'::text,
    'other'::text
  ])
);

ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS check_customer_source;
ALTER TABLE public.customers ADD CONSTRAINT check_customer_source CHECK (
  source IS NULL OR source = ANY (ARRAY[
    'facebook'::text,
    'instagram'::text,
    'tiktok'::text,
    'youtube'::text,
    'whatsapp'::text,
    'website'::text,
    'google'::text,
    'ikman_lk'::text,
    'referral'::text,
    'walk_in'::text,
    'travel_agent'::text,
    'hotel'::text,
    'corporate'::text,
    'other'::text
  ])
);

-- 2. Add 'airport_drop' and 'airport_pickup' to public.booking_charges CHECK constraint
ALTER TABLE public.booking_charges DROP CONSTRAINT IF EXISTS booking_charges_charge_type_check;
ALTER TABLE public.booking_charges ADD CONSTRAINT booking_charges_charge_type_check CHECK (
  charge_type = ANY (ARRAY[
    'extra_km'::text,
    'fuel_shortage'::text,
    'damage'::text,
    'late_return'::text,
    'cleaning'::text,
    'toll'::text,
    'parking'::text,
    'airport_drop'::text,
    'airport_pickup'::text,
    'other'::text
  ])
);
