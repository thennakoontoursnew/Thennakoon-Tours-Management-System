-- Core Atomic Sequential Numbering & Year-Only Rollover (Asia/Colombo)

ALTER TABLE public.number_counters
  ADD COLUMN IF NOT EXISTS include_year BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS last_year INTEGER;

UPDATE public.company_settings
SET invoice_prefix = 'INV',
    booking_prefix = COALESCE(NULLIF(BTRIM(booking_prefix), ''), 'BK'),
    agreement_prefix = COALESCE(NULLIF(BTRIM(agreement_prefix), ''), 'AGR'),
    quotation_prefix = COALESCE(NULLIF(BTRIM(quotation_prefix), ''), 'QT'),
    receipt_prefix = COALESCE(NULLIF(BTRIM(receipt_prefix), ''), 'RCPT'),
    updated_at = NOW()
WHERE invoice_prefix IS NULL
   OR BTRIM(invoice_prefix) = ''
   OR BTRIM(invoice_prefix) = 'TT-IN-';

CREATE OR REPLACE FUNCTION public.get_colombo_year()
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Colombo'))::INTEGER;
$$;

CREATE OR REPLACE FUNCTION public.extract_sequence_digits(
  p_code TEXT,
  p_prefix TEXT,
  p_include_year BOOLEAN
)
RETURNS BIGINT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code TEXT := BTRIM(COALESCE(p_code, ''));
  v_clean_prefix TEXT := REGEXP_REPLACE(BTRIM(COALESCE(p_prefix, '')), '-+$', '');
  v_match TEXT;
BEGIN
  IF v_code = '' OR v_code ILIKE '%DEMO%' THEN
    RETURN 0;
  END IF;

  IF p_include_year THEN
    v_match := substring(v_code FROM '^[A-Za-z0-9_-]+-[0-9]{4}-([0-9]{1,12})$');
    RETURN COALESCE(v_match::BIGINT, 0);
  ELSE
    IF v_clean_prefix <> '' THEN
      v_match := substring(v_code FROM ('^' || REGEXP_REPLACE(v_clean_prefix, '([.*+?^${}()|\[\]\\])', '\\\1', 'g') || '-([0-9]{1,12})$'));
    ELSE
      v_match := substring(v_code FROM '^[A-Za-z]+-([0-9]{1,12})$');
    END IF;
    RETURN COALESCE(v_match::BIGINT, 0);
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.canonical_sequence_key(p_entity_key TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE LOWER(BTRIM(COALESCE(p_entity_key, '')))
    WHEN 'quotations' THEN 'quotation'
    WHEN 'bookings' THEN 'booking'
    WHEN 'invoices' THEN 'invoice'
    WHEN 'receipts' THEN 'receipt'
    WHEN 'payments' THEN 'payment'
    WHEN 'rental_agreements' THEN 'rental_agreement'
    WHEN 'agreement' THEN 'rental_agreement'
    WHEN 'owner_agreements' THEN 'owner_agreement'
    WHEN 'agreement_extensions' THEN 'agreement_extension'
    WHEN 'extension' THEN 'agreement_extension'
    WHEN 'expenses' THEN 'expense'
    WHEN 'voucher' THEN 'expense'
    WHEN 'customers' THEN 'customer'
    WHEN 'vehicles' THEN 'vehicle'
    WHEN 'drivers' THEN 'driver'
    WHEN 'vehicle_owners' THEN 'vehicle_owner'
    WHEN 'owner' THEN 'vehicle_owner'
    WHEN 'leads' THEN 'lead'
    WHEN 'crm_lead' THEN 'lead'
    WHEN 'maintenance_task' THEN 'maintenance'
    WHEN 'maintenance_tasks' THEN 'maintenance'
    WHEN 'vehicle_inspection' THEN 'inspection'
    WHEN 'vehicle_inspections' THEN 'inspection'
    WHEN 'vehicle_damage' THEN 'damage'
    WHEN 'vehicle_damage_records' THEN 'damage'
    WHEN 'reminders' THEN 'reminder'
    WHEN 'owner_payouts' THEN 'owner_payout'
    WHEN 'settlement' THEN 'owner_payout'
    WHEN 'owner_statements' THEN 'owner_statement'
    WHEN 'statement' THEN 'owner_statement'
    WHEN 'customer_self_bookings' THEN 'self_booking'
    WHEN 'content' THEN 'marketing_content'
    WHEN 'campaign' THEN 'marketing_campaign'
    WHEN 'offer' THEN 'marketing_offer'
    WHEN 'ai_reports' THEN 'ai_report'
    WHEN 'ai_insights' THEN 'ai_insight'
    WHEN 'ai_forecasts' THEN 'ai_forecast'
    ELSE LOWER(BTRIM(COALESCE(p_entity_key, '')))
  END;
$$;
