import { jsonErr, jsonOk, omitKeys, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { createAdminClient } from '@/lib/supabase/admin'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ALLOWED_DOCUMENT_TYPES,
  isSupportedDocumentFile,
  MAX_DOCUMENT_FILE_BYTES,
  type DocumentEntityType,
} from '@/lib/documents/document-types'
import { buildEntityPcloudLocation, mirrorFileToPcloud } from '@/lib/storage/pcloud-sync'
import { revalidatePath } from 'next/cache'

const ALLOWED_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
]

function cleanText(val: unknown): string | null {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return trimmed.length > 0 ? trimmed : null
}

function cleanDate(val: unknown): string | null {
  if (typeof val !== 'string') return null
  const trimmed = val.trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

function getStorageClient(fallbackSupabase: SupabaseClient): SupabaseClient {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : fallbackSupabase
}

async function resolveEntityFolderLabel(
  supabase: ReturnType<typeof createAdminClient>,
  entityType: DocumentEntityType,
  entityId: string
): Promise<string> {
  if (entityType === 'customer') {
    const { data } = await supabase
      .from('customers')
      .select('customer_code, full_name')
      .eq('id', entityId)
      .maybeSingle()
    return data?.customer_code || data?.full_name || entityId
  }
  if (entityType === 'owner') {
    const { data } = await supabase
      .from('vehicle_owners')
      .select('owner_number, full_name')
      .eq('id', entityId)
      .maybeSingle()
    return data?.owner_number || data?.full_name || entityId
  }
  if (entityType === 'vehicle') {
    const { data } = await supabase
      .from('vehicles')
      .select('registration_number, vehicle_code, vehicle_name')
      .eq('id', entityId)
      .maybeSingle()
    return data?.registration_number || data?.vehicle_code || data?.vehicle_name || entityId
  }
  const { data } = await supabase
    .from('drivers')
    .select('driver_code, full_name')
    .eq('id', entityId)
    .maybeSingle()
  return data?.driver_code || data?.full_name || entityId
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: ALLOWED_ROLES })
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const entityType = url.searchParams.get('entityType') as DocumentEntityType | null
    const entityId = url.searchParams.get('entityId')?.trim()

    if (!entityType || !entityId) {
      return jsonErr('entityType and entityId query parameters are required.', 400)
    }

    const { supabase } = auth
    const tableMap: Record<DocumentEntityType, { table: string; fk: string }> = {
      customer: { table: 'customer_documents', fk: 'customer_id' },
      owner: { table: 'owner_documents', fk: 'vehicle_owner_id' },
      vehicle: { table: 'vehicle_documents', fk: 'vehicle_id' },
      driver: { table: 'driver_documents', fk: 'driver_id' },
    }

    const cfg = tableMap[entityType]
    if (!cfg) {
      return jsonErr(`Unsupported entityType "${entityType}".`, 400)
    }

    const { data, error } = await supabase
      .from(cfg.table)
      .select('*')
      .eq(cfg.fk, entityId)
      .order('created_at', { ascending: false })

    if (error) {
      return jsonErr(`Failed to fetch documents: ${error.message}`, 400)
    }

    return jsonOk({ data: data || [] })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected error fetching documents.', 500)
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: ALLOWED_ROLES })
    if (!auth.ok) return auth.response

    const { supabase, user } = auth
    const contentType = request.headers.get('content-type') || ''

    let entityType: DocumentEntityType = 'customer'
    let entityId = ''
    let documentType = 'other'
    let documentNumber: string | null = null
    let issueDate: string | null = null
    let expiryDate: string | null = null
    let provider: string | null = null
    let notes: string | null = null
    let uploadedFile: File | null = null

    if (contentType.includes('multipart/form-data')) {
      const fd = await request.formData()
      entityType = String(fd.get('entityType') || 'customer') as DocumentEntityType
      entityId = String(fd.get('entityId') || '').trim()
      documentType = String(fd.get('document_type') || 'other').trim()
      documentNumber = cleanText(fd.get('document_number'))
      issueDate = cleanDate(fd.get('issue_date'))
      expiryDate = cleanDate(fd.get('expiry_date'))
      provider = cleanText(fd.get('provider'))
      notes = cleanText(fd.get('notes'))
      const rawFile = fd.get('file')
      if (rawFile && typeof rawFile !== 'string') {
        uploadedFile = rawFile
      }
    } else {
      const parsedBody = await parseJsonBody(request)
      if (!parsedBody.ok) return parsedBody.response
      const body = parsedBody.body
      entityType = String(body.entityType || 'customer') as DocumentEntityType
      entityId = String(body.entityId || '').trim()
      documentType = String(body.document_type || 'other').trim()
      documentNumber = cleanText(body.document_number)
      issueDate = cleanDate(body.issue_date)
      expiryDate = cleanDate(body.expiry_date)
      provider = cleanText(body.provider)
      notes = cleanText(body.notes)
    }

    if (!['customer', 'owner', 'vehicle', 'driver'].includes(entityType)) {
      return jsonErr(`Unsupported entityType "${entityType}".`, 400)
    }
    if (!entityId) {
      return jsonErr('Target entityId is required.', 400)
    }

    const normalizedDocType = ALLOWED_DOCUMENT_TYPES.has(documentType) ? documentType : 'other'

    if (issueDate && expiryDate && expiryDate < issueDate) {
      return jsonErr('Expiry Date cannot be earlier than Issue Date.', 400)
    }
    if (entityType === 'vehicle' && !expiryDate && !uploadedFile) {
      return jsonErr('Expiry Date or an uploaded file is required for vehicle documents.', 400)
    }
    if (entityType === 'driver' && !uploadedFile) {
      return jsonErr('Please attach a valid PDF or image file for driver documents.', 400)
    }

    let publicUrl: string | null = null
    let storagePath: string | null = null
    let pcloudPath: string | null = null
    let originalFileName: string | null = null
    let pcloudSynced = false
    let pcloudWarning: string | null = null

    const storageClient = getStorageClient(supabase)

    if (uploadedFile) {
      if (!isSupportedDocumentFile(uploadedFile)) {
        return jsonErr('Unsupported file type. Allowed formats: JPG, PNG, WEBP, HEIC, and PDF.', 400)
      }
      if (uploadedFile.size > MAX_DOCUMENT_FILE_BYTES) {
        return jsonErr('File size exceeds maximum 10 MB limit.', 400)
      }

      const arrayBuffer = await uploadedFile.arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      originalFileName = uploadedFile.name || `${normalizedDocType}.bin`
      const ext = (originalFileName.split('.').pop() || 'bin').toLowerCase()

      const entityLabel = await resolveEntityFolderLabel(
        storageClient as ReturnType<typeof createAdminClient>,
        entityType,
        entityId
      )

      const pcloudTarget = buildEntityPcloudLocation({
        entityType,
        entityFolderLabel: entityLabel,
        documentType: normalizedDocType,
        originalFilename: originalFileName,
      })

      const targetBucket = entityType === 'driver' ? 'driver-documents' : 'entity-documents'
      storagePath = `${entityType}s/${entityId}/${normalizedDocType}_${Date.now()}.${ext}`

      if (targetBucket === 'entity-documents' && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
          await (storageClient as ReturnType<typeof createAdminClient>).storage.createBucket(
            'entity-documents',
            { public: true }
          )
        } catch {}
      }

      let uploadRes = await storageClient.storage
        .from(targetBucket)
        .upload(storagePath, buffer, {
          contentType: uploadedFile.type || 'application/octet-stream',
          upsert: true,
        })

      // Fallback to entity-documents bucket or supabase user client if private bucket rejects
      if (uploadRes.error && targetBucket === 'driver-documents') {
        storagePath = `drivers/${entityId}/${normalizedDocType}_${Date.now()}.${ext}`
        uploadRes = await storageClient.storage
          .from('entity-documents')
          .upload(storagePath, buffer, {
            contentType: uploadedFile.type || 'application/octet-stream',
            upsert: true,
          })
        if (!uploadRes.error) {
          const { data: pub } = storageClient.storage.from('entity-documents').getPublicUrl(storagePath)
          publicUrl = pub?.publicUrl || null
        }
      } else if (!uploadRes.error) {
        if (targetBucket === 'driver-documents') {
          const { data: signedData } = await storageClient.storage
            .from('driver-documents')
            .createSignedUrl(storagePath, 60 * 60 * 24 * 365)
          publicUrl = signedData?.signedUrl || null
        } else {
          const { data: pub } = storageClient.storage
            .from('entity-documents')
            .getPublicUrl(storagePath)
          publicUrl = pub?.publicUrl || null
        }
      }

      if (uploadRes.error) {
        return jsonErr(`Storage upload failed: ${uploadRes.error.message}`, 400)
      }

      // Upload directly into organized per-entity pCloud folder
      const mirrorRes = await mirrorFileToPcloud({
        buffer,
        filename: pcloudTarget.filename,
        subfolder: pcloudTarget.subfolder,
        contentType: uploadedFile.type || undefined,
      })

      if (mirrorRes.synced && mirrorRes.path) {
        pcloudSynced = true
        pcloudPath = mirrorRes.path
      } else {
        pcloudPath = pcloudTarget.expectedPath
        pcloudWarning = mirrorRes.error || 'Saved in primary storage; pCloud sync is pending verification.'
      }
    }

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    if (entityType === 'customer') {
      const insertRow: Record<string, unknown> = {
        customer_id: entityId,
        document_type: normalizedDocType,
        document_number: documentNumber,
        issue_date: issueDate,
        expiry_date: expiryDate,
        file_url: publicUrl,
        pcloud_path: pcloudPath,
        file_name: originalFileName,
        notes,
        created_by: user.id,
      }

      let { data: inserted, error } = await db
        .from('customer_documents')
        .insert(insertRow)
        .select()
        .single()

      if (error && /pcloud_path|file_name|PGRST204|column/i.test(error.message || '')) {
        const legacyRow = omitKeys(insertRow, ['pcloud_path', 'file_name'])
        const retry = await db.from('customer_documents').insert(legacyRow).select().single()
        inserted = retry.data
        error = retry.error
      }

      if (error) {
        return jsonErr(`Failed to save customer document: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'CUSTOMER_DOCUMENT_ADDED',
        p_entity_type: 'customer',
        p_entity_id: entityId,
        p_description: `Added customer document (${normalizedDocType})${pcloudPath ? ` -> ${pcloudPath}` : ''}`,
        p_metadata: { document_type: normalizedDocType, pcloud_path: pcloudPath, file_url: publicUrl },
      })

      revalidatePath(`/dashboard/customers/${entityId}`)
      return jsonOk({ data: inserted, pcloudSynced, pcloudPath, warning: pcloudWarning }, 201)
    }

    if (entityType === 'owner') {
      const { data: inserted, error } = await db
        .from('owner_documents')
        .insert({
          vehicle_owner_id: entityId,
          document_type: normalizedDocType,
          document_number: documentNumber,
          issue_date: issueDate,
          expiry_date: expiryDate,
          file_url: publicUrl,
          pcloud_path: pcloudPath,
          file_name: originalFileName,
          notes,
          created_by: user.id,
        })
        .select()
        .single()

      if (error) {
        return jsonErr(`Failed to save vehicle owner document: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'OWNER_DOCUMENT_ADDED',
        p_entity_type: 'vehicle_owner',
        p_entity_id: entityId,
        p_description: `Added owner document (${normalizedDocType})${pcloudPath ? ` -> ${pcloudPath}` : ''}`,
        p_metadata: { document_type: normalizedDocType, pcloud_path: pcloudPath, file_url: publicUrl },
      })

      revalidatePath('/dashboard/fleet/owners')
      return jsonOk({ data: inserted, pcloudSynced, pcloudPath, warning: pcloudWarning }, 201)
    }

    if (entityType === 'vehicle') {
      const insertRow: Record<string, unknown> = {
        vehicle_id: entityId,
        document_type: normalizedDocType,
        document_number: documentNumber,
        issue_date: issueDate,
        expiry_date: expiryDate,
        provider,
        notes,
        file_url: publicUrl,
        pcloud_path: pcloudPath,
        file_name: originalFileName,
        status: 'valid',
      }

      let { data: inserted, error } = await db
        .from('vehicle_documents')
        .insert(insertRow)
        .select()
        .single()

      if (error && /pcloud_path|file_name|PGRST204|column/i.test(error.message || '')) {
        const legacyRow = omitKeys(insertRow, ['pcloud_path', 'file_name'])
        const retry = await db.from('vehicle_documents').insert(legacyRow).select().single()
        inserted = retry.data
        error = retry.error
      }

      if (error) {
        return jsonErr(`Failed to save vehicle document: ${error.message}`, 400)
      }

      await supabase.rpc('log_audit_action_internal', {
        p_action: 'VEHICLE_DOCUMENT_ADDED',
        p_entity_type: 'vehicle',
        p_entity_id: entityId,
        p_description: `Added vehicle document (${normalizedDocType})${pcloudPath ? ` -> ${pcloudPath}` : ''}`,
        p_metadata: { document_type: normalizedDocType, pcloud_path: pcloudPath, expiry_date: expiryDate },
      })

      revalidatePath(`/dashboard/vehicles/${entityId}`)
      revalidatePath('/dashboard/reminders')
      return jsonOk({ data: inserted, pcloudSynced, pcloudPath, warning: pcloudWarning }, 201)
    }

    // Driver document
    const driverRow: Record<string, unknown> = {
      driver_id: entityId,
      document_type: normalizedDocType,
      storage_path: storagePath || `manual/${entityId}/${Date.now()}`,
      public_url: publicUrl,
      file_url: publicUrl,
      pcloud_path: pcloudPath,
      file_name: originalFileName,
      expiry_date: expiryDate,
      notes,
      uploaded_by: user.id,
    }

    let { data: inserted, error } = await db
      .from('driver_documents')
      .insert(driverRow)
      .select()
      .single()

    if (error && /pcloud_path|file_url|notes|PGRST204|column/i.test(error.message || '')) {
      const legacyDriverRow = omitKeys(driverRow, ['pcloud_path', 'file_url', 'notes'])
      const retry = await db.from('driver_documents').insert(legacyDriverRow).select().single()
      inserted = retry.data
      error = retry.error
    }

    if (error) {
      return jsonErr(`Failed to save driver document: ${error.message}`, 400)
    }

    await supabase.rpc('log_audit_action_internal', {
      p_action: 'DRIVER_DOCUMENT_ADDED',
      p_entity_type: 'driver',
      p_entity_id: entityId,
      p_description: `Added driver document (${normalizedDocType})${pcloudPath ? ` -> ${pcloudPath}` : ''}`,
      p_metadata: { document_type: normalizedDocType, pcloud_path: pcloudPath, file_url: publicUrl },
    })

    revalidatePath(`/dashboard/drivers/${entityId}`)
    return jsonOk({ data: inserted, pcloudSynced, pcloudPath, warning: pcloudWarning }, 201)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error uploading document.', 500)
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: ALLOWED_ROLES })
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const entityType = url.searchParams.get('entityType') as DocumentEntityType | null
    const id = url.searchParams.get('id')?.trim()
    const storagePath = url.searchParams.get('storagePath')?.trim()

    if (!entityType || !id) {
      return jsonErr('entityType and id are required.', 400)
    }

    const tableMap: Record<DocumentEntityType, string> = {
      customer: 'customer_documents',
      owner: 'owner_documents',
      vehicle: 'vehicle_documents',
      driver: 'driver_documents',
    }
    const table = tableMap[entityType]
    if (!table) {
      return jsonErr(`Unsupported entityType "${entityType}".`, 400)
    }

    const client = getStorageClient(auth.supabase)
    if (storagePath) {
      await client.storage.from(entityType === 'driver' ? 'driver-documents' : 'entity-documents').remove([storagePath]).catch(() => {})
      await client.storage.from('entity-documents').remove([storagePath]).catch(() => {})
    }

    const { error } = await client.from(table).delete().eq('id', id)
    if (error) {
      return jsonErr(`Failed to delete document: ${error.message}`, 400)
    }

    return jsonOk({ deletedId: id })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Failed to delete document.', 500)
  }
}
