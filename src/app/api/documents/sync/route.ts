import { jsonErr, jsonOk, omitKeys, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  guessDocumentTypeFromFilename,
  type DocumentEntityType,
} from '@/lib/documents/document-types'
import { buildEntityPcloudBaseFolder, listPcloudFolderContents } from '@/lib/storage/pcloud-sync'
import { revalidatePath } from 'next/cache'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_ROLES = [
  'owner',
  'admin',
  'manager',
  'booking_staff',
  'operations_staff',
  'finance_staff',
]

function isSupportedDocumentExtension(filename: string): boolean {
  const ext = (filename.split('.').pop() || '').toLowerCase()
  return ALLOWED_DOCUMENT_EXTENSIONS.has(ext)
}

async function resolveEntityLabel(
  db: ReturnType<typeof createAdminClient>,
  entityType: DocumentEntityType,
  entityId: string
): Promise<string | null> {
  if (entityType === 'customer') {
    const { data } = await db
      .from('customers')
      .select('customer_code, full_name')
      .eq('id', entityId)
      .maybeSingle()
    return data ? data.customer_code || data.full_name || entityId : null
  }
  if (entityType === 'owner') {
    const { data } = await db
      .from('vehicle_owners')
      .select('owner_number, full_name')
      .eq('id', entityId)
      .maybeSingle()
    return data ? data.owner_number || data.full_name || entityId : null
  }
  if (entityType === 'vehicle') {
    const { data } = await db
      .from('vehicles')
      .select('registration_number, vehicle_code, vehicle_name')
      .eq('id', entityId)
      .maybeSingle()
    return data ? data.registration_number || data.vehicle_code || data.vehicle_name || entityId : null
  }
  const { data } = await db
    .from('drivers')
    .select('driver_code, full_name')
    .eq('id', entityId)
    .maybeSingle()
  return data ? data.driver_code || data.full_name || entityId : null
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({ allowedRoles: ALLOWED_ROLES })
    if (!auth.ok) return auth.response

    const parsed = await parseJsonBody(request)
    if (!parsed.ok) return parsed.response

    const entityType = String(parsed.body.entityType || '').trim() as DocumentEntityType
    const entityId = String(parsed.body.entityId || '').trim()

    if (!['customer', 'owner', 'vehicle', 'driver'].includes(entityType)) {
      return jsonErr('Invalid entityType. Expected customer, owner, vehicle, or driver.', 400)
    }
    if (!entityId) {
      return jsonErr('entityId is required.', 400)
    }

    const db = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : auth.supabase
    const folderLabel = await resolveEntityLabel(db as ReturnType<typeof createAdminClient>, entityType, entityId)
    if (!folderLabel) {
      return jsonErr(`Target ${entityType} record not found.`, 404)
    }

    const folderPath = buildEntityPcloudBaseFolder({
      entityType,
      entityFolderLabel: folderLabel,
    })
    const listRes = await listPcloudFolderContents(folderPath)
    if (!listRes.ok) {
      return jsonErr(listRes.error || 'Failed to read pCloud entity folder.', 400)
    }

    const validFiles = listRes.files.filter((file) => isSupportedDocumentExtension(file.name))

    const tableMap: Record<DocumentEntityType, { table: string; fk: string; revalidate: string }> = {
      customer: { table: 'customer_documents', fk: 'customer_id', revalidate: `/dashboard/customers/${entityId}` },
      owner: { table: 'owner_documents', fk: 'vehicle_owner_id', revalidate: '/dashboard/fleet/owners' },
      vehicle: { table: 'vehicle_documents', fk: 'vehicle_id', revalidate: `/dashboard/vehicles/${entityId}` },
      driver: { table: 'driver_documents', fk: 'driver_id', revalidate: `/dashboard/drivers/${entityId}` },
    }
    const cfg = tableMap[entityType]

    const { data: existingRows, error: existingErr } = await db
      .from(cfg.table)
      .select('*')
      .eq(cfg.fk, entityId)

    if (existingErr) {
      return jsonErr(`Failed to inspect existing ${entityType} documents: ${existingErr.message}`, 400)
    }

    const existingPaths = new Set<string>()
    const existingNames = new Set<string>()
    for (const row of existingRows || []) {
      const p = typeof row.pcloud_path === 'string' ? row.pcloud_path.toLowerCase() : ''
      const n = typeof row.file_name === 'string' ? row.file_name.toLowerCase() : ''
      if (p) existingPaths.add(p)
      if (n) existingNames.add(n)
    }

    let importedCount = 0
    const importedRecords: unknown[] = []

    for (const file of validFiles) {
      if (
        existingPaths.has(file.path.toLowerCase()) ||
        existingNames.has(file.name.toLowerCase())
      ) {
        continue
      }

      const inferredType = guessDocumentTypeFromFilename(entityType, file.name, 'other')
      const streamUrl = `/api/pcloud/file?path=${encodeURIComponent(file.path)}&fileId=${encodeURIComponent(file.fileId)}&name=${encodeURIComponent(file.name)}`

      let insertRow: Record<string, unknown>
      if (entityType === 'driver') {
        insertRow = {
          driver_id: entityId,
          document_type: inferredType,
          storage_path: `pcloud:${file.path}`,
          public_url: streamUrl,
          file_url: streamUrl,
          pcloud_path: file.path,
          file_name: file.name,
          uploaded_by: auth.user.id,
        }
      } else if (entityType === 'vehicle') {
        insertRow = {
          vehicle_id: entityId,
          document_type: inferredType,
          file_url: streamUrl,
          pcloud_path: file.path,
          file_name: file.name,
          status: 'valid',
        }
      } else if (entityType === 'owner') {
        insertRow = {
          vehicle_owner_id: entityId,
          document_type: inferredType,
          file_url: streamUrl,
          pcloud_path: file.path,
          file_name: file.name,
          created_by: auth.user.id,
        }
      } else {
        insertRow = {
          customer_id: entityId,
          document_type: inferredType,
          file_url: streamUrl,
          pcloud_path: file.path,
          file_name: file.name,
          created_by: auth.user.id,
        }
      }

      let { data: inserted, error: insertErr } = await db
        .from(cfg.table)
        .insert(insertRow)
        .select()
        .single()

      if (insertErr && /pcloud_path|file_url|file_name|PGRST204|column/i.test(insertErr.message || '')) {
        const legacyRow = omitKeys(insertRow, ['pcloud_path', 'file_name', ...(entityType === 'driver' ? ['file_url'] : [])])
        const retry = await db.from(cfg.table).insert(legacyRow).select().single()
        inserted = retry.data
        insertErr = retry.error
      }

      if (insertErr || !inserted) {
        return jsonErr(`Failed to import ${file.name}: ${insertErr?.message || 'Insert failed'}`, 400)
      }

      existingPaths.add(file.path.toLowerCase())
      existingNames.add(file.name.toLowerCase())
      importedCount += 1
      importedRecords.push(inserted)
    }

    if (importedCount > 0) {
      try {
        await auth.supabase.rpc('log_audit_action_internal', {
          p_action: 'ENTITY_DOCUMENTS_PCLOUD_SYNC',
          p_entity_type: entityType === 'owner' ? 'vehicle_owner' : entityType,
          p_entity_id: entityId,
          p_description: `Synced ${importedCount} document(s) from pCloud folder (${folderPath})`,
          p_metadata: { importedCount, totalFound: validFiles.length, folderPath },
        })
      } catch {
        // non-fatal
      }
      revalidatePath(cfg.revalidate)
    }

    return jsonOk({
      importedCount,
      totalFound: validFiles.length,
      importedRecords,
      folderPath,
    })
  } catch (err: unknown) {
    return jsonErr(
      err instanceof Error ? err.message : 'Unexpected error syncing documents from pCloud.',
      500
    )
  }
}
