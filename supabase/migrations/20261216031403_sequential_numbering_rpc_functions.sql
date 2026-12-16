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
  v_next_val BIGINT;
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'p_entity_key is required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('doc_seq:' || v_key));

  SELECT cfg.prefix, cfg.include_year, cfg.pad_length
  INTO v_prefix, v_include_year, v_pad
  FROM public.resolve_document_sequence_config(v_key, p_prefix, p_include_year, p_pad_length) cfg;

  INSERT INTO public.number_counters (document_type, prefix, last_value, padding, include_year, last_year, allow_manual_edit)
  VALUES (v_key, v_prefix, 0, v_pad, v_include_year, v_year, v_key = 'invoice')
  ON CONFLICT (document_type) DO NOTHING;

  SELECT last_value INTO v_counter_val
  FROM public.number_counters
  WHERE document_type = v_key
  FOR UPDATE;

  v_table_max := public.get_entity_max_sequence(v_key, v_prefix, v_include_year);
  v_next_val := GREATEST(COALESCE(v_counter_val, 0), COALESCE(v_table_max, 0)) + 1;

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
  v_next_val := GREATEST(COALESCE(v_counter_val, 0), COALESCE(v_table_max, 0)) + 1;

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

CREATE OR REPLACE FUNCTION public.sync_document_number_counter(
  p_entity_key TEXT,
  p_assigned_number TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_key TEXT := public.canonical_sequence_key(p_entity_key);
  v_prefix TEXT;
  v_include_year BOOLEAN;
  v_pad INTEGER;
  v_year INTEGER := public.get_colombo_year();
  v_val BIGINT;
BEGIN
  IF v_key = '' OR p_assigned_number IS NULL OR BTRIM(p_assigned_number) = '' OR p_assigned_number ILIKE '%DEMO%' THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('doc_seq:' || v_key));

  SELECT cfg.prefix, cfg.include_year, cfg.pad_length
  INTO v_prefix, v_include_year, v_pad
  FROM public.resolve_document_sequence_config(v_key) cfg;

  v_val := public.extract_sequence_digits(p_assigned_number, v_prefix, v_include_year);
  IF v_val <= 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.number_counters (document_type, prefix, last_value, padding, include_year, last_year, allow_manual_edit)
  VALUES (v_key, v_prefix, v_val, v_pad, v_include_year, v_year, v_key = 'invoice')
  ON CONFLICT (document_type) DO UPDATE
  SET last_value = GREATEST(public.number_counters.last_value, EXCLUDED.last_value),
      prefix = EXCLUDED.prefix,
      padding = EXCLUDED.padding,
      include_year = EXCLUDED.include_year,
      last_year = v_year,
      updated_at = NOW();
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

  v_max := public.get_entity_max_sequence(v_key, v_prefix, v_include_year);

  INSERT INTO public.number_counters (document_type, prefix, last_value, padding, include_year, last_year, allow_manual_edit)
  VALUES (v_key, v_prefix, v_max, v_pad, v_include_year, public.get_colombo_year(), v_key = 'invoice')
  ON CONFLICT (document_type) DO UPDATE
  SET last_value = v_max,
      prefix = EXCLUDED.prefix,
      padding = EXCLUDED.padding,
      include_year = EXCLUDED.include_year,
      updated_at = NOW();

  RETURN v_max;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_invoice_counter(p_invoice_number TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.sync_document_number_counter('invoice', p_invoice_number);
END;
$$;
