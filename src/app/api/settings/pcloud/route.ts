import { jsonErr, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import { savePcloudSessionToken, testPcloudConnection } from '@/lib/storage/pcloud-sync'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'

const OWNER_ONLY_MSG =
  'Forbidden: only Senitha Anujaya (Owner) is authorized to configure Cloud Backup settings.'

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({
      requirePrimaryOwner: true,
      forbiddenMessage: OWNER_ONLY_MSG,
    })
    if (!auth.ok) return auth.response

    const parsedBody = await parseJsonBody(request)
    if (!parsedBody.ok) return parsedBody.response

    const body = parsedBody.body
    const action = typeof body.action === 'string' ? body.action : 'test'

    const result =
      action === 'save_token'
        ? await savePcloudSessionToken(String(body.token || ''))
        : await testPcloudConnection(typeof body.code === 'string' ? body.code : undefined)

    if (result.ok) {
      revalidatePath('/dashboard/settings')
    }

    return NextResponse.json(result, { status: result.ok ? 200 : 400 })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error configuring pCloud.', 500)
  }
}
