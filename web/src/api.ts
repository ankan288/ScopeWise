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

// Reuse a logical request key after a transport failure. Do not persist private
// client text in localStorage, and do not reuse keys after confirmed completion.
const pendingKeys = new Map<string, { key: string; expires: number }>()
function requestKey(identity: string) {
  const now = Date.now()
  for (const [id, entry] of pendingKeys) if (entry.expires <= now) pendingKeys.delete(id)
  const existing = pendingKeys.get(identity)
  if (existing) return existing.key
  if (pendingKeys.size >= 64) {
    const oldest = pendingKeys.keys().next().value
    if (oldest !== undefined) pendingKeys.delete(oldest)
  }
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  pendingKeys.set(identity, { key, expires: now + 24 * 60 * 60 * 1000 })
  return key
}

function pause(signal: AbortSignal, ms: number) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const cancel = () => { clearTimeout(timer); signal.removeEventListener('abort', cancel); reject(signal.reason) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve() }, ms)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function request(
  path: string,
  signal: AbortSignal,
  body?: unknown,
  method = body ? 'POST' : 'GET',
) {
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = 'application/json'
  const queued = method === 'POST' && ['/v1/analyze', '/v1/impact'].includes(path)
  const keyed = method === 'POST' && (queued || path === '/v1/projects' || /^\/v1\/portal\/[^/]+\/respond$/.test(path))
  const serialized = body ? JSON.stringify(body) : undefined
  const identity = keyed ? path + ':' + serialized : ''
  if (keyed) headers['Idempotency-Key'] = requestKey(identity)
  if (queued) headers['Prefer'] = 'respond-async'

  let response = await fetch(base + path, {
    signal,
    cache: 'no-store',
    credentials: 'include',
    method,
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(body ? { body: serialized } : {}),
  })
  let result = await response.json().catch(() => null)
  if (queued && response.status === 202) {
    if (typeof result?.job_id !== 'string' || !/^[a-f0-9]{32}$/.test(result.job_id))
      throw new ApiError('Invalid analysis queue response.', 503)
    const poll = base + '/v1/jobs/' + result.job_id
    while (response.status === 202) {
      await pause(signal, 1000)
      response = await fetch(poll, { signal, cache: 'no-store', credentials: 'include' })
      result = await response.json().catch(() => null)
    }
  }
  // Keep keys for network errors and uncertain server-side outcomes.
  // A completed AI job (including failure) must be retryable with a fresh key.
  if (keyed && ((queued && response.status !== 202) || (response.ok && result) ||
      (response.status >= 400 && response.status < 500 && response.status !== 429)))
    pendingKeys.delete(identity)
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
