-- Multi-Division Architecture (Rent-a-Car vs Hiring / With Driver)
-- Safe, non-destructive migration: defaults all existing records to rent_a_car and existing profiles to both.

-- 1. Add business_division column + check constraint + index to transactional tables
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'crm_leads',
    'quotations',
    'bookings',
    'invoices',
    'payments',
    'receipts',
    'expenses',
    'rental_agreements'
  ];
  v_constraint TEXT;
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS business_division TEXT NOT NULL DEFAULT ''rent_a_car'';',
      v_table
    );
    v_constraint := 'check_' || v_table || '_business_division';
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = v_constraint AND conrelid = format('public.%I', v_table)::regclass
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (business_division IN (''rent_a_car'', ''hiring''));',
        v_table, v_constraint
      );
    END IF;
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I (business_division);',
      'idx_' || v_table || '_business_division', v_table
    );
  END LOOP;
END;
$$;

-- 2. Add division_access control on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS division_access TEXT NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'check_profiles_division_access'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT check_profiles_division_access
      CHECK (division_access IN ('rent_a_car', 'hiring', 'both'));
  END IF;
END;
$$;

UPDATE public.profiles
SET division_access = 'both'
WHERE division_access IS NULL OR BTRIM(division_access) = '';

-- 3. Add Hiring (W/D) Quotation metadata columns on public.quotations
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS nature_of_quotation TEXT,
  ADD COLUMN IF NOT EXISTS delivery_date_label TEXT,
  ADD COLUMN IF NOT EXISTS payment_terms TEXT,
  ADD COLUMN IF NOT EXISTS due_date DATE;

-- 4. Add configurable Hiring division prefixes, starting numbers, bank details & terms on company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS hiring_quotation_prefix TEXT DEFAULT 'W/D',
  ADD COLUMN IF NOT EXISTS hiring_quotation_start_number BIGINT DEFAULT 8120,
  ADD COLUMN IF NOT EXISTS hiring_booking_prefix TEXT DEFAULT 'HBK',
  ADD COLUMN IF NOT EXISTS hiring_invoice_prefix TEXT DEFAULT 'HINV',
  ADD COLUMN IF NOT EXISTS hiring_receipt_prefix TEXT DEFAULT 'HRCPT',
  ADD COLUMN IF NOT EXISTS hiring_agreement_prefix TEXT DEFAULT 'HAGR',
  ADD COLUMN IF NOT EXISTS hiring_expense_prefix TEXT DEFAULT 'HEXP',
  ADD COLUMN IF NOT EXISTS hiring_bank_account_name TEXT DEFAULT 'Thennakoon Tours (Pvt) Ltd',
  ADD COLUMN IF NOT EXISTS hiring_bank_name TEXT DEFAULT 'Nations Trust Bank',
  ADD COLUMN IF NOT EXISTS hiring_bank_branch TEXT DEFAULT 'Nugegoda',
  ADD COLUMN IF NOT EXISTS hiring_bank_account_number TEXT DEFAULT '100530013843',
  ADD COLUMN IF NOT EXISTS hiring_bank_swift_code TEXT DEFAULT 'NTBCLKLX',
  ADD COLUMN IF NOT EXISTS hiring_whatsapp_number TEXT DEFAULT '+94 777273820',
  ADD COLUMN IF NOT EXISTS hiring_default_quotation_terms TEXT DEFAULT E'Above rates are With Driver & Fuel.\nRate given to the itinerary given. If changing the itinerary prices subjected to change.\nKilometers will be calculated garage to garage basis. (Nugegoda)\nAll Vehicles are fully insured.\nIn case of a break-down a substitute vehicle will be provided Island-Wide 24 Hours.\nAbove rates are excluding Tax, Highway, Paging, parking and entrance fee.\nAbove rates subject to change prevailing fuel fluctuations.\nResponsible, Professional & well-mannered English speaking Drivers.\nThis quotation valid 24 hours only\nExtra mileage and extra hours should be settled at the end of the hire.\nFull payment required to settle before the hire\nWhatsApp the payment slip to +94 777273820 as the reference.';

UPDATE public.company_settings
SET hiring_quotation_prefix = COALESCE(NULLIF(BTRIM(hiring_quotation_prefix), ''), 'W/D'),
    hiring_quotation_start_number = COALESCE(hiring_quotation_start_number, 8120),
    hiring_booking_prefix = COALESCE(NULLIF(BTRIM(hiring_booking_prefix), ''), 'HBK'),
    hiring_invoice_prefix = COALESCE(NULLIF(BTRIM(hiring_invoice_prefix), ''), 'HINV'),
    hiring_receipt_prefix = COALESCE(NULLIF(BTRIM(hiring_receipt_prefix), ''), 'HRCPT'),
    hiring_agreement_prefix = COALESCE(NULLIF(BTRIM(hiring_agreement_prefix), ''), 'HAGR'),
    hiring_expense_prefix = COALESCE(NULLIF(BTRIM(hiring_expense_prefix), ''), 'HEXP'),
    hiring_bank_account_name = COALESCE(NULLIF(BTRIM(hiring_bank_account_name), ''), 'Thennakoon Tours (Pvt) Ltd'),
    hiring_bank_name = COALESCE(NULLIF(BTRIM(hiring_bank_name), ''), 'Nations Trust Bank'),
    hiring_bank_branch = COALESCE(NULLIF(BTRIM(hiring_bank_branch), ''), 'Nugegoda'),
    hiring_bank_account_number = COALESCE(NULLIF(BTRIM(hiring_bank_account_number), ''), '100530013843'),
    hiring_bank_swift_code = COALESCE(NULLIF(BTRIM(hiring_bank_swift_code), ''), 'NTBCLKLX'),
    hiring_whatsapp_number = COALESCE(NULLIF(BTRIM(hiring_whatsapp_number), ''), '+94 777273820');

-- 5. Update sequence helper functions to support Rent-a-Car & Hiring cleanly (including prefixes like W/D)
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
  v_escaped_prefix TEXT;
  v_match TEXT;
BEGIN
  IF v_code = '' OR v_code ILIKE '%DEMO%' THEN
    RETURN 0;
  END IF;

  IF p_include_year THEN
    v_match := substring(v_code FROM '^[A-Za-z0-9_/-]+-[0-9]{4}-([0-9]{1,12})$');
    RETURN COALESCE(v_match::BIGINT, 0);
  ELSE
    IF v_clean_prefix <> '' THEN
      v_escaped_prefix := REGEXP_REPLACE(v_clean_prefix, '([.*+?^${}()|\[\]\\])', '\\\1', 'g');
      v_match := substring(v_code FROM ('^' || v_escaped_prefix || '-([0-9]{1,12})$'));
    ELSE
      v_match := substring(v_code FROM '^[A-Za-z0-9_/]+-([0-9]{1,12})$');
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
    WHEN 'hiring_quotations' THEN 'hiring_quotation'
    WHEN 'bookings' THEN 'booking'
    WHEN 'hiring_bookings' THEN 'hiring_booking'
    WHEN 'invoices' THEN 'invoice'
    WHEN 'hiring_invoices' THEN 'hiring_invoice'
    WHEN 'receipts' THEN 'receipt'
    WHEN 'hiring_receipts' THEN 'hiring_receipt'
    WHEN 'payments' THEN 'payment'
    WHEN 'hiring_payments' THEN 'hiring_payment'
    WHEN 'rental_agreements' THEN 'rental_agreement'
    WHEN 'agreement' THEN 'rental_agreement'
    WHEN 'hiring_agreements' THEN 'hiring_agreement'
    WHEN 'hiring_rental_agreement' THEN 'hiring_agreement'
    WHEN 'owner_agreements' THEN 'owner_agreement'
    WHEN 'agreement_extensions' THEN 'agreement_extension'
    WHEN 'extension' THEN 'agreement_extension'
    WHEN 'expenses' THEN 'expense'
    WHEN 'voucher' THEN 'expense'
    WHEN 'hiring_expenses' THEN 'hiring_expense'
    WHEN 'hiring_voucher' THEN 'hiring_expense'
    WHEN 'customers' THEN 'customer'
    WHEN 'vehicles' THEN 'vehicle'
    WHEN 'drivers' THEN 'driver'
    WHEN 'vehicle_owners' THEN 'vehicle_owner'
    WHEN 'owner' THEN 'vehicle_owner'
    WHEN 'leads' THEN 'lead'
    WHEN 'crm_lead' THEN 'lead'
    WHEN 'hiring_leads' THEN 'hiring_lead'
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

CREATE OR REPLACE FUNCTION public.get_entity_min_sequence_base(p_entity_key TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_start BIGINT;
BEGIN
  IF v_key = 'hiring_quotation' THEN
    SELECT GREATEST(1, COALESCE(hiring_quotation_start_number, 8120))
    INTO v_start
    FROM public.company_settings
    LIMIT 1;
    RETURN GREATEST(0, COALESCE(v_start, 8120) - 1);
  END IF;
  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_document_sequence_config(
  p_entity_key TEXT,
  p_prefix TEXT DEFAULT NULL,
  p_include_year BOOLEAN DEFAULT true,
  p_pad_length INTEGER DEFAULT 6
)
RETURNS TABLE(prefix TEXT, include_year BOOLEAN, pad_length INTEGER)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_prefix TEXT := NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(p_prefix, ''))), '-+$', ''), '');
  v_include_year BOOLEAN := COALESCE(p_include_year, true);
  v_pad INTEGER := GREATEST(1, LEAST(12, COALESCE(p_pad_length, 6)));
  v_cs_qt TEXT;
  v_cs_bk TEXT;
  v_cs_inv TEXT;
  v_cs_rcpt TEXT;
  v_cs_agr TEXT;
  v_cs_hqt TEXT;
  v_cs_hbk TEXT;
  v_cs_hinv TEXT;
  v_cs_hrcpt TEXT;
  v_cs_hagr TEXT;
  v_cs_hexp TEXT;
BEGIN
  SELECT
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.quotation_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.booking_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.invoice_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.receipt_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.agreement_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_quotation_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_booking_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_invoice_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_receipt_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_agreement_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.hiring_expense_prefix, ''))), '-+$', ''), '')
  INTO
    v_cs_qt, v_cs_bk, v_cs_inv, v_cs_rcpt, v_cs_agr,
    v_cs_hqt, v_cs_hbk, v_cs_hinv, v_cs_hrcpt, v_cs_hagr, v_cs_hexp
  FROM public.company_settings cs
  LIMIT 1;

  IF v_key IN ('customer', 'customers') THEN
    prefix := COALESCE(v_prefix, 'CUS');
    include_year := CASE WHEN p_prefix IS NOT NULL AND p_include_year IS NOT NULL THEN p_include_year ELSE false END;
  ELSIF v_key IN ('vehicle', 'vehicles') THEN
    prefix := COALESCE(v_prefix, 'VEH');
    include_year := CASE WHEN p_prefix IS NOT NULL AND p_include_year IS NOT NULL THEN p_include_year ELSE false END;
  ELSIF v_key IN ('driver', 'drivers') THEN
    prefix := COALESCE(v_prefix, 'DRV');
    include_year := CASE WHEN p_prefix IS NOT NULL AND p_include_year IS NOT NULL THEN p_include_year ELSE false END;
  ELSIF v_key IN ('vehicle_owner', 'vehicle_owners', 'owner') THEN
    prefix := COALESCE(v_prefix, 'OWN');
    include_year := CASE WHEN p_prefix IS NOT NULL AND p_include_year IS NOT NULL THEN p_include_year ELSE false END;
  ELSIF v_key = 'quotation' THEN
    prefix := COALESCE(v_prefix, v_cs_qt, 'QT');
    include_year := true;
  ELSIF v_key = 'hiring_quotation' THEN
    prefix := COALESCE(v_prefix, v_cs_hqt, 'W/D');
    include_year := false;
    v_pad := 4;
  ELSIF v_key = 'booking' THEN
    prefix := COALESCE(v_prefix, v_cs_bk, 'BK');
    include_year := true;
  ELSIF v_key = 'hiring_booking' THEN
    prefix := COALESCE(v_prefix, v_cs_hbk, 'HBK');
    include_year := true;
  ELSIF v_key = 'invoice' THEN
    prefix := COALESCE(v_prefix, v_cs_inv, 'INV');
    IF prefix = 'TT-IN' THEN prefix := 'INV'; END IF;
    include_year := true;
  ELSIF v_key = 'hiring_invoice' THEN
    prefix := COALESCE(v_prefix, v_cs_hinv, 'HINV');
    include_year := true;
  ELSIF v_key = 'receipt' THEN
    prefix := COALESCE(v_prefix, v_cs_rcpt, 'RCPT');
    include_year := true;
  ELSIF v_key = 'hiring_receipt' THEN
    prefix := COALESCE(v_prefix, v_cs_hrcpt, 'HRCPT');
    include_year := true;
  ELSIF v_key = 'payment' THEN
    prefix := COALESCE(v_prefix, 'PAY');
    include_year := true;
  ELSIF v_key = 'hiring_payment' THEN
    prefix := COALESCE(v_prefix, 'HPAY');
    include_year := true;
  ELSIF v_key = 'rental_agreement' THEN
    prefix := COALESCE(v_prefix, v_cs_agr, 'AGR');
    include_year := true;
  ELSIF v_key = 'hiring_agreement' THEN
    prefix := COALESCE(v_prefix, v_cs_hagr, 'HAGR');
    include_year := true;
  ELSIF v_key = 'owner_agreement' THEN
    prefix := COALESCE(v_prefix, 'OWN-AGR');
    include_year := true;
  ELSIF v_key = 'agreement_extension' THEN
    prefix := COALESCE(v_prefix, 'EXT');
    include_year := true;
  ELSIF v_key = 'expense' THEN
    prefix := COALESCE(v_prefix, 'EXP');
    include_year := true;
  ELSIF v_key = 'hiring_expense' THEN
    prefix := COALESCE(v_prefix, v_cs_hexp, 'HEXP');
    include_year := true;
  ELSIF v_key = 'lead' THEN
    prefix := COALESCE(v_prefix, 'LD');
    include_year := true;
  ELSIF v_key = 'hiring_lead' THEN
    prefix := COALESCE(v_prefix, 'HLD');
    include_year := true;
  ELSIF v_key = 'maintenance' THEN
    prefix := COALESCE(v_prefix, 'MNT');
    include_year := true;
  ELSIF v_key = 'inspection' THEN
    prefix := COALESCE(v_prefix, 'INS');
    include_year := true;
  ELSIF v_key = 'damage' THEN
    prefix := COALESCE(v_prefix, 'DMG');
    include_year := true;
  ELSIF v_key = 'reminder' THEN
    prefix := COALESCE(v_prefix, 'REM');
    include_year := true;
  ELSIF v_key = 'owner_payout' THEN
    prefix := COALESCE(v_prefix, 'SET');
    include_year := true;
  ELSIF v_key = 'owner_statement' THEN
    prefix := COALESCE(v_prefix, 'STM');
    include_year := true;
  ELSIF v_key = 'self_booking' THEN
    prefix := COALESCE(v_prefix, 'SBR');
    include_year := true;
  ELSIF v_key = 'marketing_content' THEN
    prefix := COALESCE(v_prefix, 'CNT');
    include_year := true;
  ELSIF v_key = 'marketing_campaign' THEN
    prefix := COALESCE(v_prefix, 'CMP');
    include_year := true;
  ELSIF v_key = 'marketing_offer' THEN
    prefix := COALESCE(v_prefix, 'OFF');
    include_year := true;
  ELSIF v_key = 'ai_report' THEN
    prefix := COALESCE(v_prefix, 'AIR');
    include_year := true;
  ELSIF v_key = 'ai_insight' THEN
    prefix := COALESCE(v_prefix, 'AII');
    include_year := true;
  ELSIF v_key = 'ai_forecast' THEN
    prefix := COALESCE(v_prefix, 'FCT');
    include_year := true;
  ELSE
    prefix := COALESCE(v_prefix, UPPER(LEFT(REGEXP_REPLACE(v_key, '[^a-zA-Z0-9]+', '', 'g'), 6)), 'DOC');
    include_year := v_include_year;
  END IF;

  pad_length := v_pad;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_entity_max_sequence(
  p_entity_key TEXT,
  p_prefix TEXT DEFAULT NULL,
  p_include_year BOOLEAN DEFAULT true
)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_max BIGINT := 0;
BEGIN
  IF v_key = 'quotation' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(quotation_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.quotations
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND quotation_number IS NOT NULL AND quotation_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_quotation' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(quotation_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.quotations
    WHERE business_division = 'hiring'
      AND quotation_number IS NOT NULL AND quotation_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'booking' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(booking_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.bookings
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND booking_number IS NOT NULL AND booking_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_booking' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(booking_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.bookings
    WHERE business_division = 'hiring'
      AND booking_number IS NOT NULL AND booking_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'invoice' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(invoice_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.invoices
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND invoice_number IS NOT NULL AND invoice_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_invoice' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(invoice_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.invoices
    WHERE business_division = 'hiring'
      AND invoice_number IS NOT NULL AND invoice_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'receipt' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(receipt_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.receipts
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND receipt_number IS NOT NULL AND receipt_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_receipt' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(receipt_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.receipts
    WHERE business_division = 'hiring'
      AND receipt_number IS NOT NULL AND receipt_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'payment' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(payment_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.payments
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND payment_number IS NOT NULL AND payment_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_payment' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(payment_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.payments
    WHERE business_division = 'hiring'
      AND payment_number IS NOT NULL AND payment_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'rental_agreement' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(agreement_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.rental_agreements
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND agreement_number IS NOT NULL AND agreement_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_agreement' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(agreement_number, p_prefix, p_include_year)), 0) INTO v_max
    FROM public.rental_agreements
    WHERE business_division = 'hiring'
      AND agreement_number IS NOT NULL AND agreement_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'owner_agreement' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(agreement_number, p_prefix, true)), 0) INTO v_max FROM public.owner_agreements WHERE agreement_number IS NOT NULL AND agreement_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'agreement_extension' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(extension_number, p_prefix, true)), 0) INTO v_max FROM public.agreement_extensions WHERE extension_number IS NOT NULL AND extension_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'expense' THEN
    SELECT COALESCE(MAX(GREATEST(
      public.extract_sequence_digits(expense_number, p_prefix, p_include_year),
      public.extract_sequence_digits(voucher_number, p_prefix, p_include_year)
    )), 0) INTO v_max
    FROM public.expenses
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND ((expense_number IS NOT NULL AND expense_number NOT ILIKE '%DEMO%')
        OR (voucher_number IS NOT NULL AND voucher_number NOT ILIKE '%DEMO%'));
  ELSIF v_key = 'hiring_expense' THEN
    SELECT COALESCE(MAX(GREATEST(
      public.extract_sequence_digits(expense_number, p_prefix, p_include_year),
      public.extract_sequence_digits(voucher_number, p_prefix, p_include_year)
    )), 0) INTO v_max
    FROM public.expenses
    WHERE business_division = 'hiring'
      AND ((expense_number IS NOT NULL AND expense_number NOT ILIKE '%DEMO%')
        OR (voucher_number IS NOT NULL AND voucher_number NOT ILIKE '%DEMO%'));
  ELSIF v_key = 'customer' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(customer_code, COALESCE(p_prefix, 'CUS'), false)), 0) INTO v_max FROM public.customers WHERE customer_code IS NOT NULL AND customer_code NOT ILIKE '%DEMO%';
  ELSIF v_key = 'vehicle' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(vehicle_code, COALESCE(p_prefix, 'VEH'), false)), 0) INTO v_max FROM public.vehicles WHERE vehicle_code IS NOT NULL AND vehicle_code NOT ILIKE '%DEMO%';
  ELSIF v_key = 'driver' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(driver_code, COALESCE(p_prefix, 'DRV'), false)), 0) INTO v_max FROM public.drivers WHERE driver_code IS NOT NULL AND driver_code NOT ILIKE '%DEMO%';
  ELSIF v_key = 'vehicle_owner' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(owner_number, COALESCE(p_prefix, 'OWN'), false)), 0) INTO v_max FROM public.vehicle_owners WHERE owner_number IS NOT NULL AND owner_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'lead' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(lead_number, p_prefix, true)), 0) INTO v_max
    FROM public.crm_leads
    WHERE COALESCE(business_division, 'rent_a_car') = 'rent_a_car'
      AND lead_number IS NOT NULL AND lead_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'hiring_lead' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(lead_number, p_prefix, true)), 0) INTO v_max
    FROM public.crm_leads
    WHERE business_division = 'hiring'
      AND lead_number IS NOT NULL AND lead_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'maintenance' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(task_number, p_prefix, true)), 0) INTO v_max FROM public.maintenance_tasks WHERE task_number IS NOT NULL AND task_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'inspection' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(inspection_number, p_prefix, true)), 0) INTO v_max FROM public.vehicle_inspections WHERE inspection_number IS NOT NULL AND inspection_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'damage' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(damage_number, p_prefix, true)), 0) INTO v_max FROM public.vehicle_damage_records WHERE damage_number IS NOT NULL AND damage_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'reminder' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(reminder_number, 'REM', true)), 0) INTO v_max FROM public.reminders WHERE reminder_number ~ '^REM-[0-9]{4}-[0-9]+$' AND reminder_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'owner_payout' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(payout_number, p_prefix, true)), 0) INTO v_max FROM public.owner_payouts WHERE payout_number IS NOT NULL AND payout_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'owner_statement' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(statement_number, p_prefix, true)), 0) INTO v_max FROM public.owner_statements WHERE statement_number IS NOT NULL AND statement_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'self_booking' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(request_number, p_prefix, true)), 0) INTO v_max FROM public.customer_self_bookings WHERE request_number IS NOT NULL AND request_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'marketing_content' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(content_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_content WHERE content_number IS NOT NULL AND content_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'marketing_campaign' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(campaign_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_campaigns WHERE campaign_number IS NOT NULL AND campaign_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'marketing_offer' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(offer_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_offers WHERE offer_number IS NOT NULL AND offer_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'ai_report' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(report_number, p_prefix, true)), 0) INTO v_max FROM public.ai_generated_reports WHERE report_number IS NOT NULL AND report_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'ai_insight' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(insight_number, p_prefix, true)), 0) INTO v_max FROM public.ai_insights WHERE insight_number IS NOT NULL AND insight_number NOT ILIKE '%DEMO%';
  ELSIF v_key = 'ai_forecast' THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(forecast_number, p_prefix, true)), 0) INTO v_max FROM public.ai_forecasts WHERE forecast_number IS NOT NULL AND forecast_number NOT ILIKE '%DEMO%';
  END IF;

  RETURN COALESCE(v_max, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_document_number(
  p_entity_key TEXT,
  p_prefix TEXT DEFAULT NULL,
  p_include_year BOOLEAN DEFAULT true,
  p_pad_length INTEGER DEFAULT 6,
  p_target_year INTEGER DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_prefix TEXT;
  v_include_year BOOLEAN;
  v_pad INTEGER;
  v_year INTEGER := COALESCE(p_target_year, public.get_colombo_year());
  v_table_max BIGINT := 0;
  v_counter_val BIGINT := 0;
  v_min_base BIGINT := 0;
  v_next_val BIGINT;
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'p_entity_key is required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('doc_seq:' || v_key));

  SELECT cfg.prefix, cfg.include_year, cfg.pad_length
  INTO v_prefix, v_include_year, v_pad
  FROM public.resolve_document_sequence_config(v_key, p_prefix, p_include_year, p_pad_length) cfg;

  v_min_base := public.get_entity_min_sequence_base(v_key);

  INSERT INTO public.number_counters (document_type, prefix, last_value, padding, include_year, last_year, allow_manual_edit)
  VALUES (v_key, v_prefix, v_min_base, v_pad, v_include_year, v_year, v_key IN ('invoice', 'hiring_invoice'))
  ON CONFLICT (document_type) DO NOTHING;

  SELECT last_value INTO v_counter_val
  FROM public.number_counters
  WHERE document_type = v_key
  FOR UPDATE;

  v_table_max := public.get_entity_max_sequence(v_key, v_prefix, v_include_year);
  v_next_val := GREATEST(COALESCE(v_counter_val, 0), COALESCE(v_table_max, 0), COALESCE(v_min_base, 0)) + 1;

  UPDATE public.number_counters
  SET prefix = v_prefix,
      last_value = v_next_val,
      padding = v_pad,
      include_year = v_include_year,
      last_year = v_year,
      updated_at = NOW()
  WHERE document_type = v_key;

  IF v_include_year THEN
    RETURN v_prefix || '-' || v_year::TEXT || '-' || LPAD(v_next_val::TEXT, v_pad, '0');
  ELSE
    RETURN v_prefix || '-' || LPAD(v_next_val::TEXT, v_pad, '0');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.preview_next_document_number(
  p_entity_key TEXT,
  p_prefix TEXT DEFAULT NULL,
  p_include_year BOOLEAN DEFAULT true,
  p_pad_length INTEGER DEFAULT 6,
  p_target_year INTEGER DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_prefix TEXT;
  v_include_year BOOLEAN;
  v_pad INTEGER;
  v_year INTEGER := COALESCE(p_target_year, public.get_colombo_year());
  v_counter_val BIGINT := 0;
  v_table_max BIGINT := 0;
  v_min_base BIGINT := 0;
  v_next_val BIGINT;
BEGIN
  IF v_key = '' THEN
    RETURN '';
  END IF;

  SELECT cfg.prefix, cfg.include_year, cfg.pad_length
  INTO v_prefix, v_include_year, v_pad
  FROM public.resolve_document_sequence_config(v_key, p_prefix, p_include_year, p_pad_length) cfg;

  SELECT COALESCE(last_value, 0) INTO v_counter_val
  FROM public.number_counters
  WHERE document_type = v_key;

  v_table_max := public.get_entity_max_sequence(v_key, v_prefix, v_include_year);
  v_min_base := public.get_entity_min_sequence_base(v_key);
  v_next_val := GREATEST(COALESCE(v_counter_val, 0), COALESCE(v_table_max, 0), COALESCE(v_min_base, 0)) + 1;

  IF v_include_year THEN
    RETURN v_prefix || '-' || v_year::TEXT || '-' || LPAD(v_next_val::TEXT, v_pad, '0');
  ELSE
    RETURN v_prefix || '-' || LPAD(v_next_val::TEXT, v_pad, '0');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.preview_all_document_numbers(p_target_year INTEGER DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_year INTEGER := COALESCE(p_target_year, public.get_colombo_year());
BEGIN
  RETURN jsonb_build_object(
    'colomboYear', v_year,
    'quotationNumber', public.preview_next_document_number('quotation', NULL, true, 6, v_year),
    'bookingNumber', public.preview_next_document_number('booking', NULL, true, 6, v_year),
    'invoiceNumber', public.preview_next_document_number('invoice', NULL, true, 6, v_year),
    'receiptNumber', public.preview_next_document_number('receipt', NULL, true, 6, v_year),
    'paymentNumber', public.preview_next_document_number('payment', NULL, true, 6, v_year),
    'agreementNumber', public.preview_next_document_number('rental_agreement', NULL, true, 6, v_year),
    'hiringQuotationNumber', public.preview_next_document_number('hiring_quotation', NULL, false, 4, v_year),
    'hiringBookingNumber', public.preview_next_document_number('hiring_booking', NULL, true, 6, v_year),
    'hiringInvoiceNumber', public.preview_next_document_number('hiring_invoice', NULL, true, 6, v_year),
    'hiringReceiptNumber', public.preview_next_document_number('hiring_receipt', NULL, true, 6, v_year),
    'hiringPaymentNumber', public.preview_next_document_number('hiring_payment', NULL, true, 6, v_year),
    'hiringAgreementNumber', public.preview_next_document_number('hiring_agreement', NULL, true, 6, v_year),
    'hiringExpenseNumber', public.preview_next_document_number('hiring_expense', NULL, true, 6, v_year),
    'hiringLeadNumber', public.preview_next_document_number('hiring_lead', NULL, true, 6, v_year),
    'ownerAgreementNumber', public.preview_next_document_number('owner_agreement', NULL, true, 6, v_year),
    'extensionNumber', public.preview_next_document_number('agreement_extension', NULL, true, 6, v_year),
    'expenseNumber', public.preview_next_document_number('expense', NULL, true, 6, v_year),
    'leadNumber', public.preview_next_document_number('lead', NULL, true, 6, v_year),
    'maintenanceNumber', public.preview_next_document_number('maintenance', NULL, true, 6, v_year),
    'inspectionNumber', public.preview_next_document_number('inspection', NULL, true, 6, v_year),
    'damageNumber', public.preview_next_document_number('damage', NULL, true, 6, v_year),
    'customerCode', public.preview_next_document_number('customer', 'CUS', false, 6, v_year),
    'vehicleCode', public.preview_next_document_number('vehicle', 'VEH', false, 6, v_year),
    'driverCode', public.preview_next_document_number('driver', 'DRV', false, 6, v_year),
    'ownerCode', public.preview_next_document_number('vehicle_owner', 'OWN', false, 6, v_year)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resync_document_counter(p_entity_key TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_prefix TEXT;
  v_include_year BOOLEAN;
  v_pad INTEGER;
  v_max BIGINT := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('doc_seq:' || v_key));

  SELECT cfg.prefix, cfg.include_year, cfg.pad_length
  INTO v_prefix, v_include_year, v_pad
  FROM public.resolve_document_sequence_config(v_key) cfg;

  v_max := GREATEST(
    public.get_entity_max_sequence(v_key, v_prefix, v_include_year),
    public.get_entity_min_sequence_base(v_key)
  );

  INSERT INTO public.number_counters (document_type, prefix, last_value, padding, include_year, last_year, allow_manual_edit)
  VALUES (v_key, v_prefix, v_max, v_pad, v_include_year, public.get_colombo_year(), v_key IN ('invoice', 'hiring_invoice'))
  ON CONFLICT (document_type) DO UPDATE
  SET last_value = v_max,
      prefix = EXCLUDED.prefix,
      padding = EXCLUDED.padding,
      include_year = EXCLUDED.include_year,
      updated_at = NOW();

  RETURN v_max;
END;
$$;

CREATE OR REPLACE FUNCTION public.resync_all_document_counters()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_keys TEXT[] := ARRAY[
    'quotation', 'hiring_quotation',
    'booking', 'hiring_booking',
    'invoice', 'hiring_invoice',
    'receipt', 'hiring_receipt',
    'payment', 'hiring_payment',
    'rental_agreement', 'hiring_agreement',
    'owner_agreement', 'agreement_extension',
    'expense', 'hiring_expense',
    'lead', 'hiring_lead',
    'customer', 'vehicle', 'driver', 'vehicle_owner',
    'maintenance', 'inspection', 'damage', 'reminder',
    'owner_payout', 'owner_statement', 'self_booking',
    'marketing_content', 'marketing_campaign', 'marketing_offer',
    'ai_report', 'ai_insight', 'ai_forecast'
  ];
  v_k TEXT;
BEGIN
  FOREACH v_k IN ARRAY v_keys LOOP
    PERFORM public.resync_document_counter(v_k);
  END LOOP;
END;
$$;

-- 6. Replace column DEFAULTS that previously ignored business_division with '' + BEFORE INSERT division triggers
ALTER TABLE public.crm_leads ALTER COLUMN lead_number SET DEFAULT '';
ALTER TABLE public.quotations ALTER COLUMN quotation_number SET DEFAULT '';
ALTER TABLE public.bookings ALTER COLUMN booking_number SET DEFAULT '';
ALTER TABLE public.invoices ALTER COLUMN invoice_number SET DEFAULT '';
ALTER TABLE public.payments ALTER COLUMN payment_number SET DEFAULT '';
ALTER TABLE public.receipts ALTER COLUMN receipt_number SET DEFAULT '';
ALTER TABLE public.expenses ALTER COLUMN expense_number SET DEFAULT '';
ALTER TABLE public.rental_agreements ALTER COLUMN agreement_number SET DEFAULT '';

DROP FUNCTION IF EXISTS public.generate_next_quotation_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_booking_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_invoice_number();
DROP FUNCTION IF EXISTS public.generate_next_invoice_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_receipt_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_payment_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_agreement_number(INTEGER);
DROP FUNCTION IF EXISTS public.generate_next_expense_number();
DROP FUNCTION IF EXISTS public.generate_lead_number();

CREATE OR REPLACE FUNCTION public.generate_next_quotation_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_quotation', NULL, false, 4, target_year);
  END IF;
  RETURN public.generate_next_document_number('quotation', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_booking_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_booking', NULL, true, 6, target_year);
  END IF;
  RETURN public.generate_next_document_number('booking', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_invoice_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_invoice', NULL, true, 6, target_year);
  END IF;
  RETURN public.generate_next_document_number('invoice', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_receipt_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_receipt', NULL, true, 6, target_year);
  END IF;
  RETURN public.generate_next_document_number('receipt', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_payment_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_payment', NULL, true, 6, target_year);
  END IF;
  RETURN public.generate_next_document_number('payment', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_agreement_number(
  target_year INTEGER DEFAULT NULL,
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_agreement', NULL, true, 6, target_year);
  END IF;
  RETURN public.generate_next_document_number('rental_agreement', NULL, true, 6, target_year);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_expense_number(
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_expense', NULL, true, 6, NULL);
  END IF;
  RETURN public.generate_next_document_number('expense', NULL, true, 6, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_lead_number(
  p_division TEXT DEFAULT 'rent_a_car'
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF LOWER(COALESCE(BTRIM(p_division), 'rent_a_car')) = 'hiring' THEN
    RETURN public.generate_next_document_number('hiring_lead', NULL, true, 6, NULL);
  END IF;
  RETURN public.generate_next_document_number('lead', NULL, true, 6, NULL);
END;
$$;

-- 7. Division-aware BEFORE INSERT number triggers for all 8 transactional tables
CREATE OR REPLACE FUNCTION public.trg_assign_division_lead_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_lead' ELSE 'lead' END;
BEGIN
  IF NEW.lead_number IS NULL OR BTRIM(NEW.lead_number) = '' THEN
    NEW.lead_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.lead_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_crm_leads_assign_number
  BEFORE INSERT ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_lead_number();

CREATE OR REPLACE FUNCTION public.trg_assign_division_quotation_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_is_hiring BOOLEAN := COALESCE(NEW.business_division, 'rent_a_car') = 'hiring';
BEGIN
  IF NEW.quotation_number IS NULL OR BTRIM(NEW.quotation_number) = '' THEN
    IF v_is_hiring THEN
      NEW.quotation_number := public.generate_next_document_number('hiring_quotation', NULL, false, 4, NULL);
    ELSE
      NEW.quotation_number := public.generate_next_document_number('quotation', NULL, true, 6, NULL);
    END IF;
  ELSE
    PERFORM public.sync_document_number_counter(
      CASE WHEN v_is_hiring THEN 'hiring_quotation' ELSE 'quotation' END,
      NEW.quotation_number
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_quotations_assign_number
  BEFORE INSERT ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_quotation_number();

CREATE OR REPLACE FUNCTION public.trg_assign_division_booking_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_booking' ELSE 'booking' END;
BEGIN
  IF NEW.booking_number IS NULL OR BTRIM(NEW.booking_number) = '' THEN
    NEW.booking_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.booking_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_bookings_assign_number
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_booking_number();

CREATE OR REPLACE FUNCTION public.trg_sync_invoice_number_on_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_invoice' ELSE 'invoice' END;
BEGIN
  IF NEW.invoice_number IS NULL OR BTRIM(NEW.invoice_number) = '' THEN
    NEW.invoice_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.invoice_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_invoices_sync_number
  BEFORE INSERT ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_invoice_number_on_insert();

CREATE OR REPLACE FUNCTION public.trg_assign_division_payment_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_payment' ELSE 'payment' END;
BEGIN
  IF NEW.payment_number IS NULL OR BTRIM(NEW.payment_number) = '' THEN
    NEW.payment_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.payment_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_payments_assign_number
  BEFORE INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_payment_number();

CREATE OR REPLACE FUNCTION public.trg_assign_division_receipt_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_receipt' ELSE 'receipt' END;
BEGIN
  IF NEW.receipt_number IS NULL OR BTRIM(NEW.receipt_number) = '' THEN
    NEW.receipt_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.receipt_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_receipts_assign_number
  BEFORE INSERT ON public.receipts
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_receipt_number();

CREATE OR REPLACE FUNCTION public.trg_sync_expense_voucher_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_expense' ELSE 'expense' END;
BEGIN
  IF NEW.expense_number IS NULL OR BTRIM(NEW.expense_number) = '' THEN
    NEW.expense_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.expense_number);
  END IF;
  IF NEW.voucher_number IS NULL OR BTRIM(NEW.voucher_number) = '' THEN
    NEW.voucher_number := NEW.expense_number;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_expenses_sync_voucher_number
  BEFORE INSERT ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_expense_voucher_number();

CREATE OR REPLACE FUNCTION public.trg_assign_division_agreement_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_key TEXT := CASE WHEN COALESCE(NEW.business_division, 'rent_a_car') = 'hiring' THEN 'hiring_agreement' ELSE 'rental_agreement' END;
BEGIN
  IF NEW.agreement_number IS NULL OR BTRIM(NEW.agreement_number) = '' THEN
    NEW.agreement_number := public.generate_next_document_number(v_key, NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter(v_key, NEW.agreement_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_rental_agreements_assign_number
  BEFORE INSERT ON public.rental_agreements
  FOR EACH ROW EXECUTE FUNCTION public.trg_assign_division_agreement_number();

-- 8. Update convert_quotation_to_booking_rpc to propagate business_division and use division booking counter
CREATE OR REPLACE FUNCTION public.convert_quotation_to_booking_rpc(p_quotation_id uuid, p_user_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_qt RECORD;
    v_cust RECORD;
    v_existing_booking_id UUID;
    v_existing_booking_num TEXT;
    v_item RECORD;
    v_start_at TIMESTAMPTZ;
    v_end_at TIMESTAMPTZ;
    v_booking_id UUID;
    v_booking_number TEXT;
    v_division TEXT;
    v_avail RECORD;
    v_item_count INTEGER := 0;
    v_veh_name TEXT;
    v_year INTEGER;
    v_result JSONB;
BEGIN
    SELECT * INTO v_qt FROM public.quotations WHERE id = p_quotation_id;
    IF v_qt.id IS NULL THEN
        RAISE EXCEPTION 'Quotation not found.';
    END IF;

    IF COALESCE(v_qt.is_archived, false) THEN
        RAISE EXCEPTION 'Archived quotation cannot be converted to booking.';
    END IF;

    IF v_qt.status != 'accepted' THEN
        RAISE EXCEPTION 'Quotation must be accepted before conversion.';
    END IF;

    v_division := COALESCE(NULLIF(LOWER(BTRIM(v_qt.business_division)), ''), 'rent_a_car');

    SELECT id, booking_number INTO v_existing_booking_id, v_existing_booking_num
    FROM public.bookings
    WHERE quotation_id = p_quotation_id AND status NOT IN ('cancelled', 'no_show')
    LIMIT 1;

    IF v_existing_booking_id IS NOT NULL THEN
        RAISE EXCEPTION 'This quotation has already been converted to booking %', v_existing_booking_num;
    END IF;

    SELECT * INTO v_cust FROM public.customers WHERE id = v_qt.customer_id;
    IF v_cust.id IS NULL THEN
        RAISE EXCEPTION 'Customer record for this quotation was not found.';
    END IF;

    SELECT COUNT(*) INTO v_item_count FROM public.quotation_items WHERE quotation_id = p_quotation_id;
    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Quotation has no vehicle items to convert.';
    END IF;

    v_start_at := (v_qt.rental_start_date::TEXT || ' 00:00:00')::TIMESTAMPTZ;
    v_end_at := (v_qt.rental_end_date::TEXT || ' 23:59:59')::TIMESTAMPTZ;

    FOR v_item IN SELECT * FROM public.quotation_items WHERE quotation_id = p_quotation_id LOOP
        IF v_item.vehicle_id IS NOT NULL THEN
            SELECT vehicle_name INTO v_veh_name FROM public.vehicles WHERE id = v_item.vehicle_id;

            SELECT * INTO v_avail FROM public.check_vehicle_availability(
                v_item.vehicle_id,
                v_start_at,
                v_end_at,
                NULL
            );

            IF v_avail.is_available = false THEN
                RAISE EXCEPTION 'Vehicle % is unavailable for the selected dates (% to %). %',
                    COALESCE(v_veh_name, 'selected'),
                    v_qt.rental_start_date,
                    v_qt.rental_end_date,
                    COALESCE(v_avail.conflict_reason, '');
            END IF;
        END IF;
    END LOOP;

    v_year := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Colombo'))::INTEGER;
    v_booking_number := public.generate_next_booking_number(v_year, v_division);

    INSERT INTO public.bookings (
        booking_number,
        business_division,
        quotation_id,
        customer_id,
        booking_date,
        rental_start_at,
        rental_end_at,
        pickup_location,
        dropoff_location,
        destination,
        passenger_count,
        purpose,
        currency,
        exchange_rate,
        subtotal,
        discount_amount,
        tax_amount,
        refundable_deposit,
        grand_total,
        advance_required,
        advance_paid,
        balance_due,
        status,
        notes,
        created_by,
        updated_by
    ) VALUES (
        v_booking_number,
        v_division,
        v_qt.id,
        v_qt.customer_id,
        CURRENT_DATE,
        v_start_at,
        v_end_at,
        v_qt.pickup_location,
        v_qt.dropoff_location,
        v_qt.destination,
        v_qt.passenger_count,
        v_qt.purpose,
        COALESCE(v_qt.currency, 'LKR'),
        COALESCE(v_qt.exchange_rate, 1.0000),
        v_qt.subtotal,
        v_qt.discount_amount,
        v_qt.tax_amount,
        v_qt.refundable_deposit,
        v_qt.grand_total,
        v_qt.refundable_deposit,
        0,
        v_qt.grand_total,
        'confirmed',
        v_qt.notes,
        COALESCE(p_user_id, auth.uid(), v_qt.created_by),
        COALESCE(p_user_id, auth.uid(), v_qt.updated_by)
    ) RETURNING id INTO v_booking_id;

    FOR v_item IN SELECT * FROM public.quotation_items WHERE quotation_id = p_quotation_id LOOP
        IF v_item.vehicle_id IS NOT NULL THEN
            INSERT INTO public.booking_vehicles (
                booking_id,
                vehicle_id,
                rental_start_at,
                rental_end_at,
                vehicle_rate,
                driver_charge,
                deposit_amount,
                allowed_km,
                extra_km_charge,
                status
            ) VALUES (
                v_booking_id,
                v_item.vehicle_id,
                v_start_at,
                v_end_at,
                v_item.unit_rate,
                v_item.driver_charge,
                v_item.deposit_amount,
                v_item.allowed_km,
                v_item.extra_km_charge,
                'reserved'
            );
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'audit_logs') THEN
        INSERT INTO public.audit_logs (
            user_id, action, entity_type, entity_id, description, metadata
        ) VALUES (
            COALESCE(p_user_id, auth.uid()),
            'CONVERT_QUOTATION_TO_BOOKING',
            'booking',
            v_booking_id,
            'Converted quotation ' || v_qt.quotation_number || ' to booking ' || v_booking_number,
            jsonb_build_object(
                'quotation_id', v_qt.id,
                'quotation_number', v_qt.quotation_number,
                'booking_number', v_booking_number,
                'business_division', v_division,
                'currency', COALESCE(v_qt.currency, 'LKR'),
                'exchange_rate', COALESCE(v_qt.exchange_rate, 1.0000),
                'grand_total', v_qt.grand_total
            )
        );
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'document_activity_logs') THEN
        INSERT INTO public.document_activity_logs (
            document_type, document_id, action, previous_status, new_status, change_summary, metadata, user_id
        ) VALUES (
            'quotation',
            v_qt.id,
            'converted_to_booking',
            'accepted',
            'converted',
            'Converted quotation ' || v_qt.quotation_number || ' to booking ' || v_booking_number,
            jsonb_build_object(
                'booking_id', v_booking_id,
                'booking_number', v_booking_number,
                'business_division', v_division,
                'currency', COALESCE(v_qt.currency, 'LKR'),
                'exchange_rate', COALESCE(v_qt.exchange_rate, 1.0000)
            ),
            COALESCE(p_user_id, auth.uid())
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'booking_id', v_booking_id,
        'booking_number', v_booking_number,
        'business_division', v_division,
        'currency', COALESCE(v_qt.currency, 'LKR'),
        'exchange_rate', COALESCE(v_qt.exchange_rate, 1.0000)
    );
EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$;

SELECT public.resync_all_document_counters();

GRANT EXECUTE ON FUNCTION public.get_entity_min_sequence_base(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_quotation_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_booking_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_invoice_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_receipt_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_payment_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_agreement_number(INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_expense_number(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_lead_number(TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
