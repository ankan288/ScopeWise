const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
const TOKEN_KEY = 'scopewise_auth_token'

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setAuthToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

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
  const token = getAuthToken()
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`

  const response = await fetch(base + path, {
    signal,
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
