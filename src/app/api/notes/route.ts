import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { revalidatePath } from 'next/cache'

type NoteEntityType = 'customer' | 'driver' | 'vehicle' | 'booking'

const ALLOWED_NOTE_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
]

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: ALLOWED_NOTE_ROLES })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const entityType = String(body.entityType || 'customer') as NoteEntityType
    const entityId = typeof body.entityId === 'string' ? body.entityId.trim() : ''
    const rawNote = typeof body.note === 'string' ? body.note.trim() : ''
    const noteType = typeof body.note_type === 'string' && body.note_type.trim() ? body.note_type.trim() : 'general'
    const isImportant = Boolean(body.is_important)

    if (!entityId) {
      return jsonErr('Target entityId is required.', 400)
    }
    if (!rawNote) {
      return jsonErr('Note content cannot be empty.', 400)
    }

    const { supabase, user } = auth

    if (entityType === 'customer') {
      let { data: inserted, error } = await supabase
        .from('customer_notes')
        .insert({
          customer_id: entityId,
          note: rawNote,
          note_type: noteType,
          is_important: isImportant,
          created_by: user.id,
        })
        .select()
        .single()

      // Defensive fallback if note_type / is_important columns are not yet present in schema cache
      if (error && /note_type|is_important|PGRST204|column/i.test(error.message || '')) {
        const prefixParts: string[] = []
        if (isImportant) prefixParts.push('[IMPORTANT]')
        if (noteType !== 'general') prefixParts.push(`[${noteType.toUpperCase()}]`)
        const formatted = prefixParts.length > 0 ? `${prefixParts.join(' ')} ${rawNote}` : rawNote
        const retry = await supabase
          .from('customer_notes')
          .insert({
            customer_id: entityId,
            note: formatted,
            created_by: user.id,
          })
          .select()
          .single()
        inserted = retry.data
        error = retry.error
      }

      if (error) {
        return jsonErr(`Failed to save customer note: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'CUSTOMER_NOTE_ADDED',
        p_entity_type: 'customer',
        p_entity_id: entityId,
        p_description: `Added ${noteType} note (${isImportant ? 'Important' : 'Normal'}): ${rawNote.slice(0, 60)}`,
        p_metadata: { note_type: noteType, is_important: isImportant },
      })

      revalidatePath(`/dashboard/customers/${entityId}`)
      return jsonOk({ data: inserted }, 201)
    }

    if (entityType === 'driver') {
      const { data: inserted, error } = await supabase
        .from('driver_notes')
        .insert({
          driver_id: entityId,
          note: rawNote,
          note_type: noteType,
          is_important: isImportant,
          created_by: user.id,
        })
        .select()
        .single()

      if (error) {
        return jsonErr(`Failed to save driver note: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'DRIVER_NOTE_ADDED',
        p_entity_type: 'driver',
        p_entity_id: entityId,
        p_description: `Added ${noteType} driver note: ${rawNote.slice(0, 60)}`,
        p_metadata: { note_type: noteType, is_important: isImportant },
      })

      revalidatePath(`/dashboard/drivers/${entityId}`)
      return jsonOk({ data: inserted }, 201)
    }

    if (entityType === 'vehicle') {
      const { data: inserted, error } = await supabase
        .from('vehicle_notes')
        .insert({
          vehicle_id: entityId,
          note: rawNote,
          note_type: noteType,
          is_important: isImportant,
          created_by: user.id,
        })
        .select()
        .single()

      if (error) {
        return jsonErr(`Failed to save vehicle note: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'VEHICLE_NOTE_ADDED',
        p_entity_type: 'vehicle',
        p_entity_id: entityId,
        p_description: `Added ${noteType} vehicle note: ${rawNote.slice(0, 60)}`,
        p_metadata: { note_type: noteType, is_important: isImportant },
      })

      revalidatePath(`/dashboard/vehicles/${entityId}`)
      return jsonOk({ data: inserted }, 201)
    }

    if (entityType === 'booking') {
      const { data: inserted, error } = await supabase
        .from('booking_notes')
        .insert({
          booking_id: entityId,
          note: rawNote,
          note_type: noteType,
          is_important: isImportant,
          created_by: user.id,
        })
        .select()
        .single()

      if (error) {
        return jsonErr(`Failed to save booking note: ${error.message}`, 400)
      }

      await supabase.from('document_activity_logs').insert({
        document_type: 'booking',
        document_id: entityId,
        action: 'BOOKING_NOTE_ADDED',
        change_summary: `Added ${noteType} note${isImportant ? ' [IMPORTANT]' : ''}: ${rawNote.slice(0, 60)}`,
        user_id: user.id,
      })

      revalidatePath(`/dashboard/bookings/${entityId}`)
      return jsonOk({ data: inserted }, 201)
    }

    return jsonErr(`Unsupported note entityType "${entityType}".`, 400)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected error saving note.', 500)
  }
}
