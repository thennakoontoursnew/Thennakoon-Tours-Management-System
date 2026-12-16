CREATE OR REPLACE FUNCTION public.generate_next_quotation_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('quotation', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_booking_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('booking', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_invoice_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('invoice', NULL, true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_invoice_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('invoice', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_receipt_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('receipt', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_payment_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('payment', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_agreement_number(target_year INTEGER DEFAULT NULL)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('rental_agreement', NULL, true, 6, target_year); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_owner_agreement_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('owner_agreement', 'OWN-AGR', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_extension_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('agreement_extension', 'EXT', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_expense_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('expense', 'EXP', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_customer_code()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('customer', 'CUS', false, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_vehicle_code()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('vehicle', 'VEH', false, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_driver_code()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('driver', 'DRV', false, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_owner_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('vehicle_owner', 'OWN', false, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_owner_number_v2()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('vehicle_owner', 'OWN', false, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_lead_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('lead', 'LD', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_maintenance_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('maintenance', 'MNT', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_inspection_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('inspection', 'INS', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_damage_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('damage', 'DMG', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_reminder_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('reminder', 'REM', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_payout_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('owner_payout', 'SET', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_settlement_number_v2()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('owner_payout', 'SET', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_statement_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('owner_statement', 'STM', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_self_booking_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('self_booking', 'SBR', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_ai_report_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('ai_report', 'AIR', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_ai_insight_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('ai_insight', 'AII', true, 6, NULL); END;
$$;

CREATE OR REPLACE FUNCTION public.generate_next_ai_forecast_number()
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN RETURN public.generate_next_document_number('ai_forecast', 'FCT', true, 6, NULL); END;
$$;
