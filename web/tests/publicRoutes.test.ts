import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLIC_PATHS, isUnknownPublicPath, publicPageFromPath } from '../src/publicRoutes'

test('each public page has a distinct, refreshable pathname', () => {
  const seen = new Set<string>()
  for (const [page, path] of Object.entries(PUBLIC_PATHS)) {
    assert.equal(publicPageFromPath(path), page)
    assert.equal(publicPageFromPath(path + '/'), page)
    assert.equal(isUnknownPublicPath(path), false)
    assert.equal(isUnknownPublicPath(path + '/'), false)
    assert.equal(seen.has(path), false)
    seen.add(path)
  }
})

test('unrecognized and legacy root routes preserve the landing fallback', () => {
  assert.equal(publicPageFromPath('/'), 'landing')
  assert.equal(publicPageFromPath(''), 'landing')
  assert.equal(publicPageFromPath('/unknown'), 'landing')
  assert.equal(publicPageFromPath('/features/extra'), 'landing')
  assert.equal(isUnknownPublicPath('/unknown'), true)
  assert.equal(isUnknownPublicPath('/features/extra'), true)
  assert.equal(isUnknownPublicPath('/'), false)
})
