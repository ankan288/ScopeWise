import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request, jobTimeout, retrySeconds } from '../src/api'

test('An interrupted analysis reuses the request and then reconnects by job ID', async t => {
  const signal = new AbortController().signal
  const payload = {messages: [{id: 'm0', text: 'Gym'}]}
  const analyze = () => request('/v1/analyze', signal, payload, 'POST', 'one')
  const keys: string[] = []
  const job = 'a'.repeat(32)
  let polls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    if (url === '/v1/analyze') {
      const key = new Headers(options.headers).get('Idempotency-Key')!
      assert.equal(JSON.parse(String(options.body)).request_id, key)
      keys.push(key)
      if (keys.length === 1) throw new Error('lost response')
      if (keys.length === 2) return Response.json({job_id:job}, {status:202})
      return Response.json({request_id:key})
    }
    assert.equal(url, '/v1/jobs/' + job)
    if (++polls === 1) return new Response('', {status:502})
    return Response.json({request_id:keys[0]})
  })
  assert.ok(jobTimeout >= 690000)
  await assert.rejects(analyze(), /lost response/)
  await assert.rejects(analyze(), /reconnect/)
  assert.equal((await analyze()).request_id, keys[0])
  assert.equal(keys.length, 2)
  assert.equal(keys[0], keys[1])
  assert.equal(polls, 2)
  assert.notEqual((await analyze()).request_id, keys[0])
})

test('A completed failed impact job can be submitted again with a fresh key', async t => {
  const keys: string[] = []
  t.mock.method(globalThis, 'fetch', async (_: string, options: RequestInit) => {
    keys.push(new Headers(options.headers).get('Idempotency-Key')!)
    return Response.json({message:'Failed'}, {status:503, headers:{'X-Job-Complete':'1'}})
  })
  for (let i=0; i<2; i++) await assert.rejects(request('/v1/impact', new AbortController().signal, {brief:'a'}))
  assert.notEqual(keys[0], keys[1])
})

test('Expired queued jobs allow a fresh analysis and auth errors stay visible', async t => {
  const keys:string[] = []
  t.mock.method(globalThis,'fetch',async (url:string,opts:RequestInit)=>{
    if (url.startsWith('/v1/jobs/')) return new Response('',{status:404})
    keys.push(new Headers(opts.headers).get('Idempotency-Key')!)
    return keys.length===1 ? Response.json({job_id:'a'.repeat(32)},{status:202}) : new Response('',{status:401})
  })
  const run = ()=>request('/v1/analyze',new AbortController().signal,{messages:[]},'POST','expiry')
  await assert.rejects(run,{code:503})
  await assert.rejects(run,{code:401})
  assert.notEqual(keys[0],keys[1])
})

test('Retry time supports seconds and HTTP dates including a past deadline',()=>{
  const now=Date.UTC(2026,11,31,12)
  assert.equal(retrySeconds('828'),828)
  assert.equal(retrySeconds(new Date(now+123000).toUTCString(),now),123)
  assert.equal(retrySeconds(new Date(now-3000).toUTCString(),now),1)
  assert.equal(retrySeconds('broken'),60)
  assert.equal(retrySeconds(null),60)
})
