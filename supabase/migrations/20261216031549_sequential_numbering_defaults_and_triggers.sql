CREATE OR REPLACE FUNCTION public.resync_all_document_counters()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_keys TEXT[] := ARRAY[
    'quotation', 'booking', 'invoice', 'receipt', 'payment',
    'rental_agreement', 'owner_agreement', 'agreement_extension', 'expense',
    'customer', 'vehicle', 'driver', 'vehicle_owner', 'lead',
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

ALTER TABLE public.invoices ALTER COLUMN invoice_number SET DEFAULT public.generate_next_document_number('invoice', NULL, true, 6, NULL);
ALTER TABLE public.owner_agreements ALTER COLUMN agreement_number SET DEFAULT public.generate_next_owner_agreement_number();
ALTER TABLE public.vehicle_owners ALTER COLUMN owner_number SET DEFAULT public.generate_next_owner_number();
ALTER TABLE public.expenses ALTER COLUMN expense_number SET DEFAULT public.generate_next_expense_number();
ALTER TABLE public.maintenance_tasks ALTER COLUMN task_number SET DEFAULT public.generate_next_maintenance_number();
ALTER TABLE public.vehicle_inspections ALTER COLUMN inspection_number SET DEFAULT public.generate_next_inspection_number();
ALTER TABLE public.vehicle_damage_records ALTER COLUMN damage_number SET DEFAULT public.generate_next_damage_number();
ALTER TABLE public.reminders ALTER COLUMN reminder_number SET DEFAULT public.generate_next_reminder_number();
ALTER TABLE public.owner_payouts ALTER COLUMN payout_number SET DEFAULT public.generate_next_payout_number();
ALTER TABLE public.owner_statements ALTER COLUMN statement_number SET DEFAULT public.generate_next_statement_number();
ALTER TABLE public.customer_self_bookings ALTER COLUMN request_number SET DEFAULT public.generate_next_self_booking_number();
ALTER TABLE public.marketing_content ALTER COLUMN content_number SET DEFAULT public.generate_next_document_number('marketing_content', 'CNT', true, 6, NULL);
ALTER TABLE public.marketing_campaigns ALTER COLUMN campaign_number SET DEFAULT public.generate_next_document_number('marketing_campaign', 'CMP', true, 6, NULL);
ALTER TABLE public.marketing_offers ALTER COLUMN offer_number SET DEFAULT public.generate_next_document_number('marketing_offer', 'OFF', true, 6, NULL);

CREATE OR REPLACE FUNCTION public.trg_sync_expense_voucher_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.expense_number IS NULL OR BTRIM(NEW.expense_number) = '' THEN
    NEW.expense_number := public.generate_next_document_number('expense', 'EXP', true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter('expense', NEW.expense_number);
  END IF;
  IF NEW.voucher_number IS NULL OR BTRIM(NEW.voucher_number) = '' THEN
    NEW.voucher_number := NEW.expense_number;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_expenses_sync_voucher_number
  BEFORE INSERT ON public.expenses
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_expense_voucher_number();

CREATE OR REPLACE FUNCTION public.trg_sync_invoice_number_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.invoice_number IS NULL OR BTRIM(NEW.invoice_number) = '' THEN
    NEW.invoice_number := public.generate_next_document_number('invoice', NULL, true, 6, NULL);
  ELSE
    PERFORM public.sync_document_number_counter('invoice', NEW.invoice_number);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_invoices_sync_number
  BEFORE INSERT ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_invoice_number_on_insert();

SELECT public.resync_all_document_counters();

GRANT EXECUTE ON FUNCTION public.get_colombo_year() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.extract_sequence_digits(TEXT, TEXT, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_document_sequence_config(TEXT, TEXT, BOOLEAN, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_entity_max_sequence(TEXT, TEXT, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.canonical_sequence_key(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_document_number(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preview_next_document_number(TEXT, TEXT, BOOLEAN, INTEGER, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preview_all_document_numbers(INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_document_number_counter(TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resync_document_counter(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resync_all_document_counters() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_invoice_counter(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_owner_agreement_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_extension_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_expense_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_owner_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_owner_number_v2() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_maintenance_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_inspection_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_damage_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_reminder_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_payout_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_settlement_number_v2() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_statement_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_self_booking_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_next_invoice_number() TO authenticated, service_role;
