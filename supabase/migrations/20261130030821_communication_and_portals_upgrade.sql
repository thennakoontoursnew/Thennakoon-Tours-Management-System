-- Migration: 20261130030821_communication_and_portals_upgrade.sql
-- Purpose: Add snoozed status & snoozed_until to reminders, allow 'owner' in communication_logs recipient_type,
--          add optional SMS Gateway config columns to company_settings, and seed Sri Lankan WhatsApp & SMS templates.

-- 1. Support Snoozed Reminders
ALTER TABLE public.reminders
  ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ;

ALTER TABLE public.reminders
  DROP CONSTRAINT IF EXISTS reminders_status_check;

ALTER TABLE public.reminders
  ADD CONSTRAINT reminders_status_check
  CHECK (status IN ('pending', 'due', 'overdue', 'snoozed', 'completed', 'dismissed', 'cancelled'));

-- 2. Allow 'owner' (vehicle owner partners) in communication_logs recipient_type
ALTER TABLE public.communication_logs
  DROP CONSTRAINT IF EXISTS communication_logs_recipient_type_check;

ALTER TABLE public.communication_logs
  ADD CONSTRAINT communication_logs_recipient_type_check
  CHECK (recipient_type IN ('customer', 'lead', 'driver', 'owner', 'staff', 'other'));

-- 3. Add SMS Gateway Readiness Fields to company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS sms_gateway_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sms_gateway_provider TEXT DEFAULT 'custom_http',
  ADD COLUMN IF NOT EXISTS sms_sender_id TEXT DEFAULT 'Thennakoon',
  ADD COLUMN IF NOT EXISTS sms_api_url TEXT,
  ADD COLUMN IF NOT EXISTS sms_api_key TEXT;

-- 4. Seed Sri Lankan Rental WhatsApp & SMS Templates (Idempotent)
INSERT INTO public.communication_templates (template_key, template_name, channel, message_body, is_active)
VALUES
  (
    'vehicle_handover_ready',
    'Vehicle Handover Ready',
    'whatsapp',
    'Ayubowan {{name}}, your reserved vehicle ({{vehicle_no}}) with Thennakoon Tours (Pvt) Ltd is inspected, fueled, and ready for handover for {{dates}}. Please bring your NIC/Passport and original Driving License. Any questions, reach us anytime!',
    true
  ),
  (
    'agreement_renewal_notice',
    'Agreement Renewal Notice',
    'whatsapp',
    'Dear {{name}}, this is a gentle reminder from Thennakoon Tours regarding the agreement for vehicle {{vehicle_no}} (Term: {{dates}}). Kindly let us know if you wish to extend or renew the agreement (Renewal Charge: {{amount}}).',
    true
  ),
  (
    'owner_settlement_ready',
    'Owner Monthly Settlement Ready',
    'whatsapp',
    'Dear {{name}}, your monthly vehicle owner rental settlement of {{amount}} for vehicle {{vehicle_no}} ({{dates}}) has been prepared by Thennakoon Tours (Pvt) Ltd. Bank remittance advice will follow shortly.',
    true
  ),
  (
    'sms_booking_confirmation',
    'SMS: Booking Confirmation',
    'sms',
    'Thennakoon Tours: Dear {{name}}, your booking for vehicle {{vehicle_no}} ({{dates}}) is confirmed. Advance/Total: {{amount}}. Hotline: +94 112 823 723.',
    true
  ),
  (
    'sms_vehicle_handover',
    'SMS: Vehicle Handover Ready',
    'sms',
    'Thennakoon Tours: Dear {{name}}, vehicle {{vehicle_no}} is ready for pickup/handover ({{dates}}). Kindly present valid ID & Driving License.',
    true
  ),
  (
    'sms_payment_reminder',
    'SMS: Payment / Invoice Reminder',
    'sms',
    'Thennakoon Tours: Gentle reminder to {{name}} - balance {{amount}} for vehicle {{vehicle_no}} ({{dates}}) is due. Please send slip to WhatsApp +94 777 474 938.',
    true
  ),
  (
    'sms_agreement_renewal',
    'SMS: Agreement Renewal Alert',
    'sms',
    'Thennakoon Tours: Dear {{name}}, your agreement for {{vehicle_no}} ends {{dates}}. Reply or call +94 112 823 723 for renewal/extension.',
    true
  ),
  (
    'sms_owner_settlement',
    'SMS: Owner Settlement Ready',
    'sms',
    'Thennakoon Tours: Dear {{name}}, monthly owner payout {{amount}} for {{vehicle_no}} ({{dates}}) is processed. Thank you for partnering with us.',
    true
  )
ON CONFLICT (template_key) DO NOTHING;
