const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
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
) {
  const response = await fetch(base + path, {
    signal,
    cache: 'no-store',
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok)
    throw new ApiError(
      result?.message || 'The API is unavailable.',
      response.status,
      Number(response.headers.get('Retry-After')) || 60,
    )
  if (!result) throw new Error('No response')
  return result
}
