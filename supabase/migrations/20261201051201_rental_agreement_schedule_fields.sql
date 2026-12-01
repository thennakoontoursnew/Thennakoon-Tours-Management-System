-- Migration: rental_agreement_schedule_fields
-- Applied on remote Supabase project qgwflawpaxiqzjjztjvd (version 20261201051201)
-- Purpose: Add explicit schedule fields on rental_agreements and backfill blank
--          user_agreement master template schedule section with merge tags.

ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS lessee_alt_phone TEXT,
  ADD COLUMN IF NOT EXISTS odometer_reading INTEGER,
  ADD COLUMN IF NOT EXISTS payment_due_date TEXT,
  ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_location TEXT,
  ADD COLUMN IF NOT EXISTS pickup_fee NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pickup_within_business_hours BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(12,2) DEFAULT 0;

ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS inventory_remarks TEXT DEFAULT 'Refer delivery and return note';

ALTER TABLE public.rental_agreements
  ALTER COLUMN inventory_remarks SET DEFAULT 'Refer delivery and return note';

-- Populate unparameterized legacy Schedule section in user_agreement master template if still blank
UPDATE public.document_templates
SET sections_json = (
  SELECT jsonb_agg(
    CASE
      WHEN COALESCE(elem->>'title', '') ~* '^(?:the\s+)?(?:schedule|shedule)\b'
           AND COALESCE(elem->>'body', '') NOT LIKE '%{{%'
      THEN jsonb_build_object(
        'id', COALESCE(elem->>'id', 'sec_user_schedule'),
        'order', COALESCE((elem->>'order')::int, 20),
        'title', 'SCHEDULE TO AGREEMENT',
        'is_schedule', true,
        'body', '<ul>' ||
          '<li><b>Lessee Name &amp; Surname:</b> {{lessee_name}}</li>' ||
          '<li><b>NIC Number:</b> {{lessee_nic}}</li>' ||
          '<li><b>D/L Number:</b> {{lessee_dl_number}}</li>' ||
          '<li><b>Mobile number:</b> {{lessee_phone}}</li>' ||
          '<li><b>Fixed Line / Relative:</b> {{lessee_alt_phone}}</li>' ||
          '<li><b>E-mail address:</b> {{lessee_email}}</li>' ||
          '<li><b>Registered post address:</b> {{lessee_address}}</li>' ||
          '<li><b>License &amp; Insurance of vehicle:</b> Received at delivery, Signature ………………</li>' ||
          '<li><b>Make &amp; Model:</b> {{vehicle_make_model}}</li>' ||
          '<li><b>Registration No:</b> {{vehicle_reg_no}}</li>' ||
          '<li><b>Color:</b> {{vehicle_color}}</li>' ||
          '<li><b>Fuel Type:</b> {{vehicle_fuel_type}}</li>' ||
          '<li><b>Odometer Reading:</b> {{odometer_reading}}</li>' ||
          '<li><b>Monthly Rental:</b> {{monthly_rate}}</li>' ||
          '<li><b>Payment Due Date:</b> {{payment_due_date}}</li>' ||
          '<li><b>Daily Rental Fee:</b> {{daily_rate}}</li>' ||
          '<li><b>Security Deposit:</b> {{security_deposit}}</li>' ||
          '<li><b>Period:</b> {{rental_period}}</li>' ||
          '<li><b>Extra Mileage Fee:</b> {{extra_km_charge}}</li>' ||
          '<li><b>Deliver Fee:</b> {{delivery_fee}} | To: {{delivery_location}}</li>' ||
          '<li><b>Pick up fee:</b> {{pickup_fee}} | {{pickup_window}}</li>' ||
          '<li><b>Advance:</b> {{advance_paid}}</li>' ||
          '<li><b>Return Date:</b> {{end_date}}</li>' ||
          '<li><b>Inventory Remarks:</b> {{inventory_remarks}}</li>' ||
          '</ul>'
      )
      ELSE elem
    END
  )
  FROM jsonb_array_elements(sections_json) AS elem
),
updated_at = NOW()
WHERE document_type = 'user_agreement'
  AND jsonb_typeof(sections_json) = 'array';
