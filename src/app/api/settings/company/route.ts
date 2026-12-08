import { NextResponse } from 'next/server'
import { saveCompanySettings } from '@/app/(dashboard)/dashboard/settings/settings-actions'
import { jsonErr, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'

/**
 * Authenticates exclusively Senitha Anujaya (Primary System Owner)
 * and persists company settings via JSON.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({
      requirePrimaryOwner: true,
      forbiddenMessage: 'Forbidden: only Senitha Anujaya (Owner) is authorized to edit Company Settings.',
    })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const result = await saveCompanySettings(parsedBody.body)

    if (!result?.success) {
      return jsonErr(result?.error || 'Failed to save company settings.', 400)
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred while saving settings.'
    console.error('[POST /api/settings/company] Unexpected error:', err)
    return jsonErr(message, 500)
  }
}
