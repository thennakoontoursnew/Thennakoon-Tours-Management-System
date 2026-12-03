import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { uploadSignatureFileOnServer } from '@/lib/storage/signature-server-upload'

/** Authenticates active staff users and stores an uploaded signature image via JSON response. */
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

    const formData = await request.formData()
    const file = formData.get('signature_file') as File | null
    const folder = formData.get('entity_folder')?.toString() || 'entities'
    const entityId = formData.get('entity_id')?.toString() || user.id

    const result = await uploadSignatureFileOnServer({
      supabase,
      file,
      folder,
      entityId,
    })

    if (!result.success || !result.signatureUrl) {
      return NextResponse.json(
        { success: false, error: result.error || 'Failed to upload signature.' },
        { status: 400 }
      )
    }

    return NextResponse.json({ success: true, signatureUrl: result.signatureUrl })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected signature upload error.'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
