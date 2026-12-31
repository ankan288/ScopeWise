export const base = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '')
export function retrySeconds(header: string | null, now = Date.now()) {
  const value = header?.trim()
  if (!value) return 60
  const seconds = /^\d+$/.test(value) ? Number(value) :
    value.endsWith('GMT') ? Math.ceil((Date.parse(value) - now) / 1000) : NaN
  return Number.isSafeInteger(seconds) ? Math.max(1, seconds) : 60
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

// A queued job can wait ten minutes and then run under a 90-second lease.
export const jobTimeout = 12 * 60_000
type Pending = { key: string; job?: string; expires: number }
const pending = new Map<string, Pending>()

function remember(id: string, item?: Pending) {
  if (item) pending.set(id, item)
  else pending.delete(id)
  if (id.startsWith('memory:')) return
  try {
    if (item) sessionStorage.setItem(id, JSON.stringify(item))
    else sessionStorage.removeItem(id)
  } catch { /* Private browsing can disable storage. */ }
}

async function queuedRequest(path: string, signal: AbortSignal, body: unknown, owner: string) {
  // Only an opaque fingerprint and random IDs survive a refresh.
  const identity = JSON.stringify([base, owner, path, body])
  const hash = await crypto.subtle?.digest('SHA-256', new TextEncoder().encode(identity))
  const id = hash ? 'scopewise:job:' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
    : 'memory:' + identity
  for (const [key, entry] of pending) if (entry.expires <= Date.now()) remember(key)
  let item = pending.get(id)
  if (hash) {
    try { item ??= JSON.parse(sessionStorage.getItem(id) || 'null') } catch { /* memory fallback */ }
  }
  if (!item || item.expires <= Date.now() || !/^[a-f0-9]{32}$/.test(item.key)) {
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
    item = { key, expires: Date.now() + jobTimeout }
    remember(id, item)
  }
  const payload = path === '/v1/analyze' ? { ...body as object, request_id: item.key } : body
  const options = { signal, cache: 'no-store' as const, credentials: 'include' as const }
  while (true) {
    const polling = !!item.job && /^[a-f0-9]{32}$/.test(item.job)
    const transport = typeof AbortSignal.any === 'function'
      ? {...options, signal: AbortSignal.any([signal, AbortSignal.timeout(30000)])} : options
    const response = polling
      ? await fetch(base + '/v1/jobs/' + item.job, transport)
      : await fetch(base + path, { ...transport, method: 'POST', body: JSON.stringify(payload),
          headers: { 'Content-Type': 'application/json', Prefer: 'respond-async', 'Idempotency-Key': item.key } })
    const result = await response.json().catch(() => null)
    if (response.status === 202) {
      if (!/^[a-f0-9]{32}$/.test(result?.job_id) || (polling && result.job_id !== item.job))
        throw new ApiError('Invalid analysis queue response.', 503)
      if (!polling) {
        item.job = result.job_id
        item.expires = Date.now() + 15 * 60_000
        remember(id, item)
      }
      await pause(signal, 1000)
      continue
    }
    if (!response.ok) {
      // A lost queue record cannot be polled again. Offer local review and
      // let an explicit retry create a new request.
      if (polling && [404,410].includes(response.status)) {
        remember(id)
        throw new ApiError('The analysis expired. Your message is still available.', 503)
      }
      if (response.status === 401)
        throw new ApiError('Your session expired. Copy your message before signing in again.', 401)
      // Retain the job across transport and gateway failures. Terminal jobs may be rerun.
      if (response.headers.get('X-Job-Complete') === '1' || [400, 404, 409, 413, 422].includes(response.status))
        remember(id)
      throw new ApiError(result?.message || 'Analysis interrupted. Retry to reconnect.', response.status,
        retrySeconds(response.headers.get('Retry-After')))
    }
    if (!result || (path === '/v1/analyze' && result.request_id !== item.key))
      throw new ApiError('Invalid analysis result. Retry to reconnect.', 503)
    remember(id)
    return result
  }
}

export async function request(
  path: string,
  signal: AbortSignal,
  body?: unknown,
  method = body ? 'POST' : 'GET',
  owner = '',
) {
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = 'application/json'
  const queued = method === 'POST' && ['/v1/analyze', '/v1/impact'].includes(path)
  if (queued) return queuedRequest(path, signal, body, owner)
  const keyed = method === 'POST' && (path === '/v1/projects' || /^\/v1\/portal\/[^/]+\/respond$/.test(path))
  const serialized = body ? JSON.stringify(body) : undefined
  const identity = keyed ? path + ':' + serialized : ''
  if (keyed) headers['Idempotency-Key'] = requestKey(identity)

  const response = await fetch(base + path, {
    signal: typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, AbortSignal.timeout(45000)])
      : signal,
    cache: 'no-store',
    credentials: 'include',
    method,
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(body ? { body: serialized } : {}),
  })
  const result = await response.json().catch(() => null)
  // Keep keys for network errors and uncertain server-side outcomes.
  if (keyed && ((response.ok && result) ||
      (response.status >= 400 && response.status < 500 && response.status !== 429)))
    pendingKeys.delete(identity)
  if (!response.ok)
    throw new ApiError(
      result?.message || 'The API is unavailable.',
      response.status,
      retrySeconds(response.headers.get('Retry-After')),
    )
  if (!result)
    throw new Error(
      'No JSON from ScopeWise. Check the API address and deployment.',
    )
  return result
}
