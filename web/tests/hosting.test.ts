import { test } from 'node:test'
import assert from 'node:assert/strict'

test('API and health routes are the only rewrites', async () => {
  process.env.RENDER_API_ORIGIN = 'https://example.onrender.com/'
  const { config, hosting } = await import('../vercel.mjs')
  assert.deepEqual(config.rewrites.map(r => r.destination), [
    'https://example.onrender.com/v1/:path*',
    'https://example.onrender.com/health',
    'https://example.onrender.com/ready',
    'https://example.onrender.com/live',
  ])
  assert.throws(() => hosting('http://localhost:8000'))
  assert.throws(() => hosting('https://example.org/path'))
})

test('Only marketing pages can be indexed and canonical URLs omit portal data',async()=>{
  const {metadata}=await import('../src/pageMetadata')
  const pages = (['landing','features','how-it-works'] as const).map(page=>metadata(page))
  assert.equal(new Set(pages.map(p=>p.canonical)).size,3)
  assert.equal(new Set(pages.map(p=>p.description)).size,3)
  for (const page of [metadata('login'),metadata('register'),metadata('not-found'),metadata('landing',true)]) {
    assert.match(page.robots,/noindex/)
    assert.equal(page.canonical,'')
  }
})
