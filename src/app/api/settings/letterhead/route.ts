import { jsonErr, jsonOk, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  removeCompanyLetterheadAction,
  removeCompanySealAction,
  uploadCompanyLetterheadAction,
  uploadCompanySealAction,
} from '@/app/(dashboard)/dashboard/settings/settings-actions'

const OWNER_ONLY_MSG =
  'Forbidden: only Senitha Anujaya (Owner) is authorized to modify Company Letterhead & Seal settings.'

export async function POST(request: Request) {
  try {
    const auth = await requireAuthenticatedUser({
      requirePrimaryOwner: true,
      forbiddenMessage: OWNER_ONLY_MSG,
    })
    if (!auth.ok) return auth.response

    const contentType = request.headers.get('content-type') || ''
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const kind = String(formData.get('kind') || 'letterhead')
      const res =
        kind === 'seal'
          ? await uploadCompanySealAction(formData)
          : await uploadCompanyLetterheadAction(formData)
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({ url: res.url })
    }

    const body = (await request.json().catch(() => null)) as { action?: string; kind?: string } | null
    if (body?.action === 'remove') {
      const res =
        body.kind === 'seal' ? await removeCompanySealAction() : await removeCompanyLetterheadAction()
      if ('error' in res && res.error) return jsonErr(String(res.error), 400)
      return jsonOk({})
    }

    return jsonErr('Invalid letterhead request payload.', 400)
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error updating letterhead.', 500)
  }
}
