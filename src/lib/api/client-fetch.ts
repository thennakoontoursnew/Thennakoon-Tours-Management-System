export interface ApiResponsePayload {
  success?: boolean
  error?: string
  warning?: string
  [key: string]: unknown
}

async function handleApiResponse<T extends object = ApiResponsePayload>(
  response: Response
): Promise<ApiResponsePayload & T> {
  const payload = (await response.json().catch(() => ({
    success: false,
    error: `Server returned status ${response.status}`,
  }))) as ApiResponsePayload & T

  if (!response.ok && payload.success !== false) {
    return {
      ...payload,
      success: false,
      error: payload.error || `Request failed (${response.status})`,
    }
  }
  return payload
}

export async function apiRequestJson<T extends object = ApiResponsePayload>(
  url: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown>
): Promise<ApiResponsePayload & T> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return handleApiResponse<T>(res)
}

export async function apiUploadFormData<T extends object = ApiResponsePayload>(
  url: string,
  formData: FormData,
  method: 'POST' | 'PATCH' = 'POST'
): Promise<ApiResponsePayload & T> {
  const res = await fetch(url, {
    method,
    body: formData,
  })
  return handleApiResponse<T>(res)
}
