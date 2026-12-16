'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

export interface ReminderActionResult {
  success: boolean
  error?: string
  snoozedUntil?: string
  log?: Record<string, unknown>
}

export async function createManualReminderAction(reminderData: {
  reminder_type?: string
  entity_type?: string
  entity_id?: string | null
  title: string
  message?: string
  priority?: string
  due_at?: string
  assigned_to?: string | null
  metadata?: Record<string, unknown>
}): Promise<ReminderActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const title = reminderData.title?.trim()
    if (!title) {
      return { success: false, error: 'Reminder title is required.' }
    }

    const validPriorities = new Set(['low', 'normal', 'high', 'critical'])
    const rawPriority = (reminderData.priority || '').trim().toLowerCase() || 'normal'
    if (!validPriorities.has(rawPriority)) {
      return { success: false, error: 'Priority: expected one of low, normal, high, or critical.' }
    }

    const { data: newReminder, error } = await supabase
      .from('reminders')
      .insert({
        reminder_type: reminderData.reminder_type?.trim() || 'general',
        entity_type: reminderData.entity_type?.trim() || 'general',
        entity_id: reminderData.entity_id?.trim() || null,
        title,
        message: reminderData.message?.trim() || title,
        priority: rawPriority,
        due_at: reminderData.due_at?.trim() || new Date().toISOString(),
        status: 'pending',
        assigned_to: reminderData.assigned_to?.trim() || user.id,
        source: 'manual',
        metadata: reminderData.metadata || {},
        created_by: user.id,
      })
      .select('id, reminder_number')
      .single()

    if (error || !newReminder) {
      return { success: false, error: `Failed to create reminder: ${error?.message || 'Unknown error'}` }
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'REMINDER_CREATED',
      p_entity_type: 'reminder',
      p_entity_id: newReminder.id,
      p_description: `Created reminder ${newReminder.reminder_number}: ${title}`,
      p_metadata: { reminder_number: newReminder.reminder_number, reminder_type: reminderData.reminder_type || 'general' },
    })

    revalidatePath('/dashboard/reminders')
    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create reminder.',
    }
  }
}

export async function markReminderCompleteAction(reminderId: string): Promise<ReminderActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { error } = await supabase
      .from('reminders')
      .update({
        status: 'completed',
        snoozed_until: null,
        completed_by: user.id,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', reminderId)

    if (error) {
      return { success: false, error: `Failed to complete reminder: ${error.message}` }
    }

    revalidatePath('/dashboard/reminders')
    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to complete reminder.',
    }
  }
}

export async function snoozeReminderAction(reminderId: string, days = 3): Promise<ReminderActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const snoozeMs = Math.max(1, days) * 24 * 60 * 60 * 1000
    const snoozeDate = new Date(Date.now() + snoozeMs).toISOString()

    const { error } = await supabase
      .from('reminders')
      .update({
        status: 'snoozed',
        snoozed_until: snoozeDate,
        due_at: snoozeDate,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reminderId)

    if (error) {
      return { success: false, error: `Failed to snooze reminder: ${error.message}` }
    }

    revalidatePath('/dashboard/reminders')
    revalidatePath('/dashboard')
    return { success: true, snoozedUntil: snoozeDate }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to snooze reminder.',
    }
  }
}

export async function dismissReminderAction(reminderId: string): Promise<ReminderActionResult> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
      return { success: false, error: 'Your session expired. Please sign in again.' }
    }

    const { error } = await supabase
      .from('reminders')
      .update({
        status: 'dismissed',
        dismissed_by: user.id,
        dismissed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', reminderId)

    if (error) {
      return { success: false, error: `Failed to dismiss reminder: ${error.message}` }
    }

    revalidatePath('/dashboard/reminders')
    revalidatePath('/dashboard')
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to dismiss reminder.',
    }
  }
}

export async function logCommunicationAction(logData: {
  channel?: string
  recipient_type?: string
  recipient_id?: string | null
  recipient_address: string
  template_key?: string | null
  subject?: string | null
  message: string
  entity_type?: string | null
  entity_id?: string | null
  status?: string
  metadata?: Record<string, unknown>
}) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    const { data: inserted, error } = await supabase
      .from('communication_logs')
      .insert({
        channel: logData.channel || 'whatsapp',
        recipient_type: logData.recipient_type || 'customer',
        recipient_id: logData.recipient_id || null,
        recipient_address: logData.recipient_address,
        template_key: logData.template_key || null,
        subject: logData.subject || null,
        message: logData.message,
        entity_type: logData.entity_type || null,
        entity_id: logData.entity_id || null,
        status: logData.status || 'opened',
        opened_at: new Date().toISOString(),
        metadata: logData.metadata || {},
        created_by: user?.id || null,
      })
      .select()
      .single()

    if (error) {
      console.error('Failed to record communication log:', error)
      return { success: false, error: error.message }
    }

    revalidatePath('/dashboard/communication/whatsapp')
    revalidatePath('/dashboard/communication/sms')
    revalidatePath('/dashboard/reminders')
    return { success: true, log: inserted }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record communication log.',
    }
  }
}
