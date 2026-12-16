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
  v_key TEXT := LOWER(BTRIM(COALESCE(p_entity_key, '')));
  v_prefix TEXT := NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(p_prefix, ''))), '-+$', ''), '');
  v_include_year BOOLEAN := COALESCE(p_include_year, true);
  v_pad INTEGER := GREATEST(1, LEAST(12, COALESCE(p_pad_length, 6)));
  v_cs_qt TEXT;
  v_cs_bk TEXT;
  v_cs_inv TEXT;
  v_cs_rcpt TEXT;
  v_cs_agr TEXT;
BEGIN
  SELECT
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.quotation_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.booking_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.invoice_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.receipt_prefix, ''))), '-+$', ''), ''),
    NULLIF(REGEXP_REPLACE(UPPER(BTRIM(COALESCE(cs.agreement_prefix, ''))), '-+$', ''), '')
  INTO v_cs_qt, v_cs_bk, v_cs_inv, v_cs_rcpt, v_cs_agr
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
  ELSIF v_key IN ('quotation', 'quotations') THEN
    prefix := COALESCE(v_prefix, v_cs_qt, 'QT');
    include_year := true;
  ELSIF v_key IN ('booking', 'bookings') THEN
    prefix := COALESCE(v_prefix, v_cs_bk, 'BK');
    include_year := true;
  ELSIF v_key IN ('invoice', 'invoices') THEN
    prefix := COALESCE(v_prefix, v_cs_inv, 'INV');
    IF prefix = 'TT-IN' THEN prefix := 'INV'; END IF;
    include_year := true;
  ELSIF v_key IN ('receipt', 'receipts') THEN
    prefix := COALESCE(v_prefix, v_cs_rcpt, 'RCPT');
    include_year := true;
  ELSIF v_key IN ('payment', 'payments') THEN
    prefix := COALESCE(v_prefix, 'PAY');
    include_year := true;
  ELSIF v_key IN ('rental_agreement', 'rental_agreements', 'agreement') THEN
    prefix := COALESCE(v_prefix, v_cs_agr, 'AGR');
    include_year := true;
  ELSIF v_key IN ('owner_agreement', 'owner_agreements') THEN
    prefix := COALESCE(v_prefix, 'OWN-AGR');
    include_year := true;
  ELSIF v_key IN ('agreement_extension', 'agreement_extensions', 'extension') THEN
    prefix := COALESCE(v_prefix, 'EXT');
    include_year := true;
  ELSIF v_key IN ('expense', 'expenses', 'voucher') THEN
    prefix := COALESCE(v_prefix, 'EXP');
    include_year := true;
  ELSIF v_key IN ('lead', 'leads', 'crm_lead') THEN
    prefix := COALESCE(v_prefix, 'LD');
    include_year := true;
  ELSIF v_key IN ('maintenance', 'maintenance_task', 'maintenance_tasks') THEN
    prefix := COALESCE(v_prefix, 'MNT');
    include_year := true;
  ELSIF v_key IN ('inspection', 'vehicle_inspection', 'vehicle_inspections') THEN
    prefix := COALESCE(v_prefix, 'INS');
    include_year := true;
  ELSIF v_key IN ('damage', 'vehicle_damage', 'vehicle_damage_records') THEN
    prefix := COALESCE(v_prefix, 'DMG');
    include_year := true;
  ELSIF v_key IN ('reminder', 'reminders') THEN
    prefix := COALESCE(v_prefix, 'REM');
    include_year := true;
  ELSIF v_key IN ('owner_payout', 'owner_payouts', 'settlement') THEN
    prefix := COALESCE(v_prefix, 'SET');
    include_year := true;
  ELSIF v_key IN ('owner_statement', 'owner_statements', 'statement') THEN
    prefix := COALESCE(v_prefix, 'STM');
    include_year := true;
  ELSIF v_key IN ('self_booking', 'customer_self_bookings') THEN
    prefix := COALESCE(v_prefix, 'SBR');
    include_year := true;
  ELSIF v_key IN ('marketing_content', 'content') THEN
    prefix := COALESCE(v_prefix, 'CNT');
    include_year := true;
  ELSIF v_key IN ('marketing_campaign', 'campaign') THEN
    prefix := COALESCE(v_prefix, 'CMP');
    include_year := true;
  ELSIF v_key IN ('marketing_offer', 'offer') THEN
    prefix := COALESCE(v_prefix, 'OFF');
    include_year := true;
  ELSIF v_key IN ('ai_report', 'ai_reports') THEN
    prefix := COALESCE(v_prefix, 'AIR');
    include_year := true;
  ELSIF v_key IN ('ai_insight', 'ai_insights') THEN
    prefix := COALESCE(v_prefix, 'AII');
    include_year := true;
  ELSIF v_key IN ('ai_forecast', 'ai_forecasts') THEN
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
  v_key TEXT := LOWER(BTRIM(COALESCE(p_entity_key, '')));
  v_max BIGINT := 0;
BEGIN
  IF v_key IN ('quotation', 'quotations') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(quotation_number, p_prefix, true)), 0) INTO v_max FROM public.quotations WHERE quotation_number IS NOT NULL AND quotation_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('booking', 'bookings') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(booking_number, p_prefix, true)), 0) INTO v_max FROM public.bookings WHERE booking_number IS NOT NULL AND booking_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('invoice', 'invoices') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(invoice_number, p_prefix, true)), 0) INTO v_max FROM public.invoices WHERE invoice_number IS NOT NULL AND invoice_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('receipt', 'receipts') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(receipt_number, p_prefix, true)), 0) INTO v_max FROM public.receipts WHERE receipt_number IS NOT NULL AND receipt_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('payment', 'payments') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(payment_number, p_prefix, true)), 0) INTO v_max FROM public.payments WHERE payment_number IS NOT NULL AND payment_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('rental_agreement', 'rental_agreements', 'agreement') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(agreement_number, p_prefix, true)), 0) INTO v_max FROM public.rental_agreements WHERE agreement_number IS NOT NULL AND agreement_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('owner_agreement', 'owner_agreements') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(agreement_number, p_prefix, true)), 0) INTO v_max FROM public.owner_agreements WHERE agreement_number IS NOT NULL AND agreement_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('agreement_extension', 'agreement_extensions', 'extension') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(extension_number, p_prefix, true)), 0) INTO v_max FROM public.agreement_extensions WHERE extension_number IS NOT NULL AND extension_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('expense', 'expenses', 'voucher') THEN
    SELECT COALESCE(MAX(GREATEST(
      public.extract_sequence_digits(expense_number, p_prefix, true),
      public.extract_sequence_digits(voucher_number, p_prefix, true)
    )), 0) INTO v_max
    FROM public.expenses
    WHERE (expense_number IS NOT NULL AND expense_number NOT ILIKE '%DEMO%')
       OR (voucher_number IS NOT NULL AND voucher_number NOT ILIKE '%DEMO%');
  ELSIF v_key IN ('customer', 'customers') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(customer_code, COALESCE(p_prefix, 'CUS'), false)), 0) INTO v_max FROM public.customers WHERE customer_code IS NOT NULL AND customer_code NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('vehicle', 'vehicles') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(vehicle_code, COALESCE(p_prefix, 'VEH'), false)), 0) INTO v_max FROM public.vehicles WHERE vehicle_code IS NOT NULL AND vehicle_code NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('driver', 'drivers') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(driver_code, COALESCE(p_prefix, 'DRV'), false)), 0) INTO v_max FROM public.drivers WHERE driver_code IS NOT NULL AND driver_code NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('vehicle_owner', 'vehicle_owners', 'owner') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(owner_number, COALESCE(p_prefix, 'OWN'), false)), 0) INTO v_max FROM public.vehicle_owners WHERE owner_number IS NOT NULL AND owner_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('lead', 'leads', 'crm_lead') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(lead_number, p_prefix, true)), 0) INTO v_max FROM public.crm_leads WHERE lead_number IS NOT NULL AND lead_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('maintenance', 'maintenance_task', 'maintenance_tasks') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(task_number, p_prefix, true)), 0) INTO v_max FROM public.maintenance_tasks WHERE task_number IS NOT NULL AND task_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('inspection', 'vehicle_inspection', 'vehicle_inspections') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(inspection_number, p_prefix, true)), 0) INTO v_max FROM public.vehicle_inspections WHERE inspection_number IS NOT NULL AND inspection_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('damage', 'vehicle_damage', 'vehicle_damage_records') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(damage_number, p_prefix, true)), 0) INTO v_max FROM public.vehicle_damage_records WHERE damage_number IS NOT NULL AND damage_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('reminder', 'reminders') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(reminder_number, 'REM', true)), 0) INTO v_max FROM public.reminders WHERE reminder_number ~ '^REM-[0-9]{4}-[0-9]+$' AND reminder_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('owner_payout', 'owner_payouts', 'settlement') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(payout_number, p_prefix, true)), 0) INTO v_max FROM public.owner_payouts WHERE payout_number IS NOT NULL AND payout_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('owner_statement', 'owner_statements', 'statement') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(statement_number, p_prefix, true)), 0) INTO v_max FROM public.owner_statements WHERE statement_number IS NOT NULL AND statement_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('self_booking', 'customer_self_bookings') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(request_number, p_prefix, true)), 0) INTO v_max FROM public.customer_self_bookings WHERE request_number IS NOT NULL AND request_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('marketing_content', 'content') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(content_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_content WHERE content_number IS NOT NULL AND content_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('marketing_campaign', 'campaign') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(campaign_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_campaigns WHERE campaign_number IS NOT NULL AND campaign_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('marketing_offer', 'offer') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(offer_number, p_prefix, true)), 0) INTO v_max FROM public.marketing_offers WHERE offer_number IS NOT NULL AND offer_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('ai_report', 'ai_reports') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(report_number, p_prefix, true)), 0) INTO v_max FROM public.ai_generated_reports WHERE report_number IS NOT NULL AND report_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('ai_insight', 'ai_insights') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(insight_number, p_prefix, true)), 0) INTO v_max FROM public.ai_insights WHERE insight_number IS NOT NULL AND insight_number NOT ILIKE '%DEMO%';
  ELSIF v_key IN ('ai_forecast', 'ai_forecasts') THEN
    SELECT COALESCE(MAX(public.extract_sequence_digits(forecast_number, p_prefix, true)), 0) INTO v_max FROM public.ai_forecasts WHERE forecast_number IS NOT NULL AND forecast_number NOT ILIKE '%DEMO%';
  ELSE
    v_max := 0;
  END IF;

  RETURN COALESCE(v_max, 0);
END;
$$;
