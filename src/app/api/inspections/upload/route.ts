import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { schedulePcloudMirror } from '@/lib/storage/pcloud-sync'

export const runtime = 'nodejs'

/** Uploads a vehicle inspection condition photo to Supabase Storage and mirrors it to pCloud. */
export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 })
    }

    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const vehicleId = (formData.get('vehicleId') as string | null) || 'onboarding'

    if (!file || file.size === 0) {
      return NextResponse.json({ success: false, error: 'No image file provided.' }, { status: 400 })
    }
    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ success: false, error: 'Only image files are supported.' }, { status: 400 })
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ success: false, error: 'Image size must be less than 10MB.' }, { status: 400 })
    }

    const fileExt = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '') || 'jpg'
    const fileName = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${fileExt}`
    const storagePath = `inspections/${vehicleId}/${fileName}`

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const storageClient = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase

    const { error: uploadError } = await storageClient.storage
      .from('vehicle-images')
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      })

    if (uploadError) {
      return NextResponse.json(
        { success: false, error: `Photo upload failed: ${uploadError.message}` },
        { status: 500 }
      )
    }

    const {
      data: { publicUrl },
    } = storageClient.storage.from('vehicle-images').getPublicUrl(storagePath)

    schedulePcloudMirror({
      buffer,
      filename: fileName,
      subfolder: `Inspections/${vehicleId}`,
      contentType: file.type,
    })

    return NextResponse.json({
      success: true,
      url: publicUrl,
      name: file.name,
      storagePath,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected error uploading inspection photo.'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
