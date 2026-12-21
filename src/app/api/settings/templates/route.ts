import { jsonErr, jsonOk, parseJsonBody, requireAuthenticatedUser } from '@/lib/api/route-helpers'
import {
  resetDocumentTemplateToDefault,
  updateDocumentTemplate,
} from '@/app/(dashboard)/dashboard/document-templates/template-actions'

const OWNER_ONLY_MSG =
  'Forbidden: only Senitha Anujaya (Owner) is authorized to edit Document Settings & Templates.'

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
    const action = typeof body.action === 'string' ? body.action : 'update'
    const documentType = typeof body.documentType === 'string' ? body.documentType.trim() : ''

    if (!documentType) {
      return jsonErr('documentType is required.', 400)
    }

    if (action === 'reset') {
      const res = await resetDocumentTemplateToDefault(documentType)
      if (!res.success) {
        return jsonErr(res.error || 'Failed to reset document template.', 400)
      }
      const tmpl = 'template' in res ? res.template : undefined
      return jsonOk({ template: tmpl, data: tmpl })
    }

    const values = (body.values && typeof body.values === 'object' ? body.values : body) as Parameters<
      typeof updateDocumentTemplate
    >[1]
    const res = await updateDocumentTemplate(documentType, values)
    if (!res.success) {
      return jsonErr(res.error || 'Failed to update document template.', 400)
    }

    return jsonOk({
      documentType,
      template: 'template' in res ? res.template : undefined,
    })
  } catch (err: unknown) {
    return jsonErr(err instanceof Error ? err.message : 'Unexpected server error saving document template.', 500)
  }
}
