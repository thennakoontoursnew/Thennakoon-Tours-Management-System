import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { mirrorFileToPcloud } from '@/lib/storage/pcloud-sync'

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024 // 20 MB

const PDF_CATEGORIES = new Map<string, string>([
  ['invoices', 'Invoices'],
  ['invoice', 'Invoices'],
  ['receipts', 'Receipts'],
  ['receipt', 'Receipts'],
  ['quotations', 'Quotations'],
  ['quotation', 'Quotations'],
  ['bookings', 'Bookings'],
  ['booking', 'Bookings'],
  ['agreements/user', 'Agreements/User'],
  ['user-agreement', 'Agreements/User'],
  ['user_agreement', 'Agreements/User'],
  ['agreements/owner', 'Agreements/Owner'],
  ['owner-agreement', 'Agreements/Owner'],
  ['owner_agreement', 'Agreements/Owner'],
  ['vouchers', 'Vouchers'],
  ['voucher', 'Vouchers'],
  ['owner_vouchers', 'Vouchers'],
  ['owner-vouchers', 'Vouchers'],
  ['reports', 'Reports'],
  ['report', 'Reports'],
])

const DIVISION_SCOPED_CATEGORIES = new Set<string>([
  'Invoices',
  'Receipts',
  'Quotations',
  'Bookings',
  'Agreements/User',
  'Vouchers',
  'Reports',
])

function resolveDivisionSegment(rawDivision?: string | null): 'Rent_a_Car' | 'Hiring' | 'Overall' | null {
  const clean = String(rawDivision || '').trim().toLowerCase()
  if (clean === 'hiring' || clean === 'with_driver' || clean === 'wd' || clean === 'w/d') {
    return 'Hiring'
  }
  if (clean === 'rent_a_car' || clean === 'self_drive' || clean === 'rental') {
    return 'Rent_a_Car'
  }
  if (clean === 'overall' || clean === 'combined' || clean === 'all') {
    return 'Overall'
  }
  return null
}

function resolveTargetSubfolder(
  subfolder?: string | null,
  category?: string | null,
  businessDivision?: string | null
): string {
  const normalizedCategory = category?.trim().toLowerCase() || ''
  if (normalizedCategory && PDF_CATEGORIES.has(normalizedCategory)) {
    const baseCategory = PDF_CATEGORIES.get(normalizedCategory) as string
    if (DIVISION_SCOPED_CATEGORIES.has(baseCategory)) {
      const divSeg = resolveDivisionSegment(businessDivision)
      if (baseCategory === 'Reports') {
        if (divSeg === 'Hiring') return 'Hiring/Reports'
        if (divSeg === 'Rent_a_Car') return 'Rent_a_Car/Reports'
        return 'Reports'
      }
      const effectiveDiv = divSeg === 'Hiring' ? 'Hiring' : 'Rent_a_Car'
      return `${effectiveDiv}/${baseCategory}`
    }
    return baseCategory
  }
  if (subfolder && subfolder.trim().length > 0) {
    return subfolder.trim()
  }
  return 'Documents'
}

/**
 * Authenticated endpoint for mirroring generated PDFs (`Invoices`, `Receipts`, `Quotations`,
 * `Agreements/User`, `Agreements/Owner`, `Vouchers`) or uploaded files directly under `PCLOUD_ROOT_FOLDER`.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('is_active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.is_active) {
      return NextResponse.json({ success: false, error: 'Unauthorized account.' }, { status: 403 })
    }

    const contentTypeHeader = request.headers.get('content-type') || ''
    let buffer: Buffer | null = null
    let filename = ''
    let subfolder = ''
    let fileContentType = 'application/pdf'

    if (contentTypeHeader.includes('application/json')) {
      const body = (await request.json().catch(() => null)) as {
        base64?: string
        filename?: string
        subfolder?: string
        category?: string
        business_division?: string
        businessDivision?: string
        contentType?: string
      } | null

      if (!body?.base64 || !body?.filename) {
        return NextResponse.json(
          { success: false, error: 'Missing required base64 or filename fields.' },
          { status: 400 }
        )
      }

      const rawBase64 = body.base64.includes(',') ? body.base64.split(',').pop() || '' : body.base64
      buffer = Buffer.from(rawBase64, 'base64')
      filename = body.filename.trim()
      subfolder = resolveTargetSubfolder(
        body.subfolder,
        body.category,
        body.business_division || body.businessDivision || null
      )
      fileContentType = body.contentType || 'application/pdf'
    } else {
      const formData = await request.formData()
      const file = formData.get('file') as File | null
      const category = formData.get('category')?.toString() || null
      const rawSubfolder = formData.get('subfolder')?.toString() || null
      const businessDivision =
        formData.get('business_division')?.toString() ||
        formData.get('businessDivision')?.toString() ||
        null
      const explicitFilename = formData.get('filename')?.toString()?.trim() || ''

      if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
        return NextResponse.json({ success: false, error: 'Missing archive file.' }, { status: 400 })
      }

      buffer = Buffer.from(await file.arrayBuffer())
      filename = explicitFilename || file.name || `document-${Date.now()}.pdf`
      subfolder = resolveTargetSubfolder(rawSubfolder, category, businessDivision)
      fileContentType = formData.get('content_type')?.toString() || file.type || 'application/pdf'
    }

    if (!buffer || buffer.byteLength === 0) {
      return NextResponse.json({ success: false, error: 'Archive file is empty.' }, { status: 400 })
    }

    if (buffer.byteLength > MAX_ARCHIVE_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Archive file exceeds 20MB limit.' },
        { status: 400 }
      )
    }

    const result = await mirrorFileToPcloud({
      buffer,
      filename,
      subfolder,
      contentType: fileContentType,
    })

    return NextResponse.json({
      success: result.synced,
      ...result,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected pCloud archive error.'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
