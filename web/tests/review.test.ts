import { test } from 'node:test'
import assert from 'node:assert/strict'
import { questionList, type Change } from '../src/domain'
import { intakeRows, reviewLabel, reviewQuestion } from '../src/review'

for (const [request, detail] of [
  ['School website', 'parent'], ['স্কুলের ওয়েবসাইট', 'admissions'],
  ['Restaurant website chai', 'diners'], ['ডেন্টাল ক্লিনিক', 'patient'],
  ['Photography portfolio', 'shoot'], ['Gym', 'classes'], ['clothing store', 'size'],
]) {
  test('Specific questions for ' + request, () => {
    const list = questionList(intakeRows(request))
    assert.ok(list.includes(detail))
    assert.ok(!list.includes('Can visitors order or pay online'))
  })
}

test('Review and final questions omit an explicit confirmed budget', () => {
  const rows = intakeRows('School website. Budget ₹15,000.')
  const row = rows.find(r => r.field === 'budget')!
  const proposal: Change = {field: 'budget', status: 'pending_review', value: '₹15,000',
    evidence: [{source: 'm0', quote: 'Budget ₹15,000'}], reason: 'Budget stated.'}
  assert.equal(reviewQuestion(row, proposal), null)
  row.value = proposal.value
  row.status = 'confirmed'
  assert.equal(reviewQuestion(row), null)
  assert.doesNotMatch(questionList(rows), /budget ceiling/)
})

test('Show missing, unclear and disputed distinctly and preserve the targeted question', () => {
  const row = intakeRows('Five pages').find(r => r.field === 'pages')!
  assert.equal(reviewLabel(row), 'missing')
  const partial: Change = {field: 'pages', status: 'unclear', value: null,
    evidence: [{source:'m0', quote:'Five pages'}], reason:'Names missing.', question:'Which five pages?'}
  assert.equal(reviewLabel(row, partial), 'unclear')
  assert.equal(reviewQuestion(row, partial), partial.question)
  assert.equal(reviewLabel(row, {...partial, status: 'disputed'}), 'disputed')
})
