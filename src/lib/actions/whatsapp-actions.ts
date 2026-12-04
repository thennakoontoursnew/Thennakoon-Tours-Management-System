'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  dispatchFleetWhatsAppAlert,
  runAutomatedFleetAlertsSweep,
  type SendFleetWhatsAppAlertInput,
  type SendFleetWhatsAppAlertResult,
} from '@/lib/fleet/whatsapp-dispatch-service'

export type { SendFleetWhatsAppAlertInput, SendFleetWhatsAppAlertResult }

export async function sendFleetWhatsAppAlertAction(
  input: SendFleetWhatsAppAlertInput
): Promise<SendFleetWhatsAppAlertResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      success: false,
      waUrl: '',
      recipientPhone: '',
      recipientName: '',
      responsibleParty: input.responsibleParty || 'Company',
      message: '',
      dispatchMode: 'manual_link',
      status: 'failed',
      logId: null,
      error: 'Authentication required',
    }
  }

  const res = await dispatchFleetWhatsAppAlert(supabase, input, user.id)
  revalidatePath('/dashboard/reminders')
  revalidatePath('/dashboard/communication/whatsapp')
  revalidatePath('/dashboard/audit-logs')
  if (input.vehicleId) {
    revalidatePath(`/dashboard/vehicles/${input.vehicleId}`)
  }
  return res
}

export async function triggerFleetAlertsSweepAction() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Authentication required')
  }

  const res = await runAutomatedFleetAlertsSweep(supabase, user.id)
  revalidatePath('/dashboard/reminders')
  revalidatePath('/dashboard/communication/whatsapp')
  revalidatePath('/dashboard/audit-logs')
  revalidatePath('/dashboard')
  return res
}
