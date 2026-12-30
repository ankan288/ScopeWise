import test from 'node:test'
import assert from 'node:assert/strict'
import {
  localLink,
  portalLink,
  blank,
  compareSnapshots,
  readinessScore,
  type Snapshot,
} from '../src/domain.ts'

test('readinessScore increases with confirmed high-priority fields and penalizes disputes', () => {
  const rows = blank()
  const initial = readinessScore(rows)
  assert.equal(initial.score, 0)

  const confirmedRows = rows.map((r) => ({
    ...r,
    status: 'confirmed' as const,
    value: 'Confirmed value',
    evidence: [{ source: 'm0', quote: 'quote' }],
  }))
  assert.equal(readinessScore(confirmedRows).score, 100)

  const disputedRows = confirmedRows.map((r, i) =>
    i === 0
      ? {
          ...r,
          status: 'disputed' as const,
          value: null,
          evidence: [
            { source: 'm0', quote: 'a' },
            { source: 'm1', quote: 'b' },
          ],
        }
      : r,
  )
  assert.ok(readinessScore(disputedRows).score < 80)
})

test('compareSnapshots reports score delta, blocker delta, and field diffs', () => {
  const v1: Snapshot = {
    messages: [{ id: 'm0', text: 'Need a site' }],
    decisions: blank(),
    version: 1,
    blockers: [
      'scope',
      'commerce',
      'pages',
      'deadline',
      'budget',
      'acceptance',
    ],
    ready: false,
  }
  const v2: Snapshot = {
    messages: [
      { id: 'm0', text: 'Need a site' },
      { id: 'm1', text: 'Bakery site, no payments.' },
    ],
    decisions: blank().map((r) =>
      r.field === 'scope'
        ? {
            ...r,
            status: 'confirmed',
            value: 'Bakery site',
            evidence: [{ source: 'm1', quote: 'Bakery site' }],
          }
        : r,
    ),
    version: 2,
    blockers: ['commerce', 'pages', 'deadline', 'budget', 'acceptance'],
    ready: false,
  }
  const diff = compareSnapshots(v1, v2)
  assert.ok(diff.scoreDelta > 0)
  assert.equal(diff.blockerDelta, -1)
  assert.equal(diff.newMessages.length, 1)
  assert.equal(diff.diffs.find((d) => d.field === 'scope')?.changed, true)
  assert.equal(diff.diffs.find((d) => d.field === 'budget')?.changed, false)
})

test('portal URLs keep the app path and remove previous queries and fragments', () => {
  assert.equal(
    portalLink('https://example.org/app/?old=1#draft', 'ab-_5'),
    'https://example.org/app/?portal=ab-_5',
  )
  assert.equal(localLink('http://localhost:5173/'), true)
  assert.equal(localLink('http://[::1]:8000/'), true)
  assert.equal(localLink('https://example.org/'), false)
})

test('question-only edits appear in history comparisons', () => {
  const first: Snapshot = {
    messages: [{ id: 'm0', text: 'New site' }],
    decisions: blank(),
    version: 1,
    blockers: [],
    ready: false,
  }
  const second = { ...first, version: 2, decisions: blank() }
  second.decisions[0].question = 'What should this website do?'
  assert.equal(
    compareSnapshots(first, second).diffs.filter((d) => d.changed).length,
    1,
  )
})
