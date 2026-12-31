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

import { prioritize, scopeParts, selectedScope, suggestionCount } from '../src/review'
const gym = 'Build a website for my gym. Members should be able to see our opening hours and available fitness classes.'

test('Gym questions ask about bookings, membership and schedule ownership without assuming trials', () => {
  const rows = intakeRows(gym)
  const list = questionList(rows)
  assert.match(list, /book classes/)
  assert.match(list, /register for memberships/)
  assert.match(list, /Who will update opening hours and class schedules/)
  assert.doesNotMatch(list, /trial/)
  assert.equal(rows.find(r => r.field === 'commerce')?.priority, 'medium')
  assert.equal(prioritize(rows, gym + ' Let members pay online.').find(r => r.field === 'commerce')?.priority, 'high')
  assert.equal(intakeRows('A store showing opening hours').find(r => r.field === 'commerce')?.priority, 'high')
})

test('Scope checklist preserves the full exact source for each selected requirement', () => {
  const proposal: Change = {field: 'scope', status: 'pending_review', value: gym,
    evidence: gym.split(/(?<=\.) /).map(quote => ({source:'m0',quote})), reason: 'Requested.'}
  const parts = scopeParts(proposal)
  assert.equal(parts.length, 3)
  const selected = selectedScope(parts, [2])
  assert.match(selected.value!, /opening hours/)
  assert.doesNotMatch(selected.value!, /fitness classes/)
  assert.deepEqual(selected.evidence, proposal.evidence)
  assert.equal(selectedScope(parts, [0,1,2]).value, null)
  assert.deepEqual(scopeParts({...proposal,status:'disputed',value:null}), [])
  assert.deepEqual(scopeParts({...proposal,evidence:[{source:'m0',quote:'Build a website. Do not show prices and hours.'}]}), [])
})

test('Correct grammar for zero, one and multiple suggestions', () => {
  assert.deepEqual([0,1,2].map(suggestionCount), ['0 suggestions left','1 suggestion left','2 suggestions left'])
})

test('Book clubs do not imply transactions, bookings still do', () => {
  const club = 'Informational website for a book club.'
  const priority = (s: string) => intakeRows(s).find(r => r.field === 'commerce')?.priority
  assert.equal(priority(club), 'medium')
  assert.equal(priority(club + ' Book a visit.'), 'high')
})

test('Content ownership does not become a website feature in a combined quote', () => {
  const parts = scopeParts({field:'scope', status:'pending_review', value:gym, reason:'Requested.',
    evidence:[{source:'m0',quote:gym + ' We will provide the photos.'}]})
  assert.equal(parts.length, 3)
  assert.doesNotMatch(selectedScope(parts, []).value!, /photos/)
})

test('A broad quote cannot add a feature to the scope checklist', () => {
  const change: Change = {field:'scope',status:'pending_review',value:gym,reason:'Requested.',
    evidence:[{source:'m0',quote:gym + ' Add a chatbot.'}]}
  assert.deepEqual(scopeParts(change), [])
})
