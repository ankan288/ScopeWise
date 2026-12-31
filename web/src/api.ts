export const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export class ApiError extends Error {
  constructor(
    message: string,
    public code: number,
    public wait = 0,
  ) {
    super(message)
  }
}

export async function request(
  path: string,
  signal: AbortSignal,
  body?: unknown,
  method = body ? 'POST' : 'GET',
) {
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = 'application/json'

  const response = await fetch(base + path, {
    signal: typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(45000)])
      : signal,
    cache: 'no-store',
    credentials: 'include',
    method,
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok)
    throw new ApiError(
      result?.message || 'The API is unavailable.',
      response.status,
      Number(response.headers.get('Retry-After')) || 60,
    )
  if (!result)
    throw new Error(
      'No JSON from ScopeWise. Check the API address and deployment.',
    )
  return result
}
