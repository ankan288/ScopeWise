import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  blank,
  questionList,
  formatBrief,
  resolve,
  openQuestions,
  merged,
  evidenceOK,
  nextSample,
  demo,
  status,
} from '../src/domain'
function load(n: number, kind: string) {
  return JSON.parse(
    readFileSync(
      new URL('../../fixtures/v' + n + '-' + kind + '.json', import.meta.url),
      'utf8',
    ),
  )
}
const v1 = load(1, 'check')
const v3 = { ...load(3, 'check'), ...load(3, 'readiness') }

test('catalog default rows match v1 priorities and questions', () => {
  const rows = blank()
  assert.equal(rows.length, 8)
  assert.deepEqual(
    rows.map((r) => r.question),
    v1.decisions.map((r) => r.question),
  )
  assert.ok(rows.every((r) => r.status === 'missing' && r.value === null))
})
test('priority sort, deselection and question de-duplication', () => {
  const rows = v1.decisions
  assert.equal(openQuestions(rows).length, 7)
  assert.equal(questionList(rows, ['style']).split('\n').length, 8)
  assert.equal(
    questionList([rows[7], rows[1], rows[1]]).split('\n')[2],
    '1. ' + rows[1].question,
  )
  assert.equal(questionList(v3.decisions), '')
})
test('no inferred fee, no unreviewed value and no inherited sign-off', () => {
  const text = formatBrief(v3, 'Bakery')
  assert.match(text, /Maximum budget of ₹25,000/)
  assert.match(text, /For client review/)
  assert.doesNotMatch(text, /Approved/)
  assert.doesNotMatch(
    formatBrief(
      { ...v3, decisions: v1.decisions, ready: false, blockers: ['commerce'] },
      'Bakery',
    ),
    /25,000/,
  )
  assert.match(formatBrief(v3, 'Bakery', true), /Unverified draft/)
  assert.equal(status({ ...v3, approved: '2026-12-29' }), 'Approved')
})
test('only matching history enables guided replies', () => {
  assert.equal(nextSample([]), demo[0].text)
  assert.equal(nextSample(demo.slice(0, 3)), demo[3].text)
  assert.equal(nextSample([{ id: 'm0', text: 'Another brief' }]), undefined)
})
test('edits cannot mutate previous snapshot', () => {
  const stage = {
    rows: v1.decisions,
    checked: true,
    suggestions: load(2, 'analysis').changes,
    warnings: [],
    messages: v1.messages,
    notice: '',
    editOnly: false,
  }
  const updated = resolve(stage, load(2, 'check').decisions[1])
  assert.equal(stage.rows[1].value, null)
  assert.equal(updated.rows[1].status, 'confirmed')
  assert.equal(updated.suggestions.length, 2)
  assert.equal(updated.checked, false)
})
test('literal evidence is bound to its source', () => {
  const quote = { source: 'm1', quote: 'No online ordering or payment.' }
  assert.ok(evidenceOK(quote, demo))
  assert.ok(!evidenceOK({ ...quote, source: 'm2' }, demo))
  assert.deepEqual(merged([quote], [quote]), [quote])
})

test('change totals include the reviewed baseline', async () => {
  const { quote } = await import('../src/domain')
  assert.match(
    quote({
      change: 'Checkout',
      currency: 'INR',
      base: 5000,
      rate: 500,
      hours: 4,
      days: 2,
    }),
    /revised total INR 7000/,
  )
})

const order = {change: 'Add online payments', base: 25000, hours: 10, rate: 1000, currency: 'INR', days: 5}
test('payment amendment retains ordering exclusion and shows proposed delivery date', () => {
  const brief = formatBrief({...v3, orders:[order]}, 'Amendment')
  assert.match(brief, /Original terms .*Exclude online ordering and payments/)
  assert.match(brief, /Online ordering remains excluded/)
  assert.match(brief, /20 February 2027/)
  assert.match(brief, /Revised total INR 35000/)
  assert.doesNotMatch(brief, /25,?000/)
  assert.doesNotMatch(formatBrief(v3, 'Original'), /20 February/)
})
test('later unrelated changes retain earlier amendments without guessing ambiguous dates', () => {
  const brief = formatBrief({...v3, orders:[order,{...order, change:'Add chat',days:0}]}, 'Change')
  assert.match(brief, /Online ordering remains excluded/)
  assert.match(brief, /20 February 2027/)
  assert.match(formatBrief({...v3,orders:[{...order,days:0}]}, 'No delay'), /Delivery date unchanged/)
  const decisions = v3.decisions.map((r: {field:string}) => r.field === 'deadline' ? {...r,value:'Target mid February'} : r)
  const ambiguous = formatBrief({...v3,decisions,orders:[order]},'Date')
  assert.match(ambiguous, /Please confirm the new delivery date/)
  assert.doesNotMatch(ambiguous, /calendar days/)
})
