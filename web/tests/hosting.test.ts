import { test } from 'node:test'
import assert from 'node:assert/strict'

test('API and health routes precede the React fallback', async () => {
  process.env.RENDER_API_ORIGIN = 'https://example.onrender.com/'
  const { config, hosting } = await import('../vercel.mjs')
  assert.deepEqual(config.rewrites.map(r => r.destination), [
    'https://example.onrender.com/v1/:path*',
    'https://example.onrender.com/health',
    'https://example.onrender.com/ready',
    'https://example.onrender.com/live',
    '/index.html',
  ])
  assert.throws(() => hosting('http://localhost:8000'))
  assert.throws(() => hosting('https://example.org/path'))
})
