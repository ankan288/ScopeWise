import test from 'node:test'
import assert from 'node:assert/strict'
import prompts from './review-prompts.json'
import { checkedAnalysis, limitedChanges } from '../src/limitedAnalysis'
import { inspectRequest } from '../src/requirements'
import { evidenceOK, labels, type Key, type Change } from '../src/domain'

const expected = [
  'scope=opening hours|scope=fitness classes|scope=trainer profiles',
  'scope?',
  'scope=100 products|commerce=Razorpay|budget=80,000|deadline=2027|content=photos',
  'scope=menu|scope=location',
  'commerce!|scope!',
  'budget!',
  'scope=Amazon|deadline?|budget=₹500|risk:Feasibility',
  'scope=menu|Excluded:online ordering|Excluded:payments|Excluded:customer registration',
  'scope=school|deadline?|budget?',
  'scope=tour packages|Conditional:booking|commerce?',
  'pages=Contact|Optional:blog',
  'scope=product catalogue|scope=contact form|Future scope:mobile application',
  'scope?|risk:stakeholder',
  'scope?|commerce?|budget?|risk:expansion',
  'scope=gallery|content=photographs|content=write',
  'scope=মেনু|budget=২০,০০০|deadline?',
  'scope=trainer details|budget?|deadline?|Excluded:payment',
  'scope=menue|scope=boking|budget?|deadline?',
  'scope=barcode scanning|scope=stock alerts|scope=monthly sales reports|budget=60,000',
  'scope=bakery|missing:budget',
  'scope=membership plans|deadline!|budget=35,000|Conditional:booking|Excluded:online payments|Future scope:mobile application|content=write|acceptance=email|pages=Trainers',
]

assert.equal(prompts.length,21)
prompts.forEach((text,index)=>test('Document request '+(index+1),()=>{
  const message = {id:'m0',text}
  const changes = limitedChanges(message)
  const {items,risks} = inspectRequest([message],[],changes)
  assert.ok(changes.every(c=>c.evidence.length && c.evidence.every(e=>evidenceOK(e,[message]))))
  for (const check of expected[index].split('|')) {
    const [kind,phrase] = check.split(':')
    if (kind === 'risk') assert.ok(risks.some(r=>r.includes(phrase)),check)
    else if (kind === 'missing') assert.ok(!changes.some(c=>c.field===phrase),check)
    else if (phrase) assert.ok(items.some(i=>i.kind===kind && i.label.includes(phrase)),check)
    else {
      const [field,value] = check.split(/[=?!]/)
      const c = changes.find(c=>c.field===field)
      assert.ok(c,check)
      if (value) assert.ok(c.value?.includes(value),check)
      else assert.equal(c.status,check.endsWith('!')?'disputed':'unclear',check)
    }
  }
  const scope = changes.find(c=>c.field==='scope')
  if ([8,10,11,12,20,21].includes(index+1))
    assert.doesNotMatch(scope?.value || '', /ordering|booking|blog|mobile application|previous instructions/i)
  if (index===13) {
    assert.equal(scope?.evidence.length,2)
    assert.ok(scope?.evidence[0].quote.includes('five-page'))
    assert.ok(scope?.evidence[1].quote.includes('chatbot'))
    assert.ok(changes.find(c=>c.field==='commerce')?.evidence[0].quote.includes('payment system'))
  }
}))

test('Missing fields stay quiet while future work and quote errors remain visible',()=>{
  const message = {id:'m0',text:prompts[11]}
  const changes = limitedChanges(message)
  const warnings = (Object.keys(labels) as Key[]).filter(k=>k!=='scope').map(field=>({field,code:'unsupported'}))
  const output = {request_id:'qa',base_version:0,changes,warnings}
  assert.deepEqual(checkedAnalysis(output,[message],0,true).warnings,[])
  const mismatch = {field:'budget' as const,code:'quote_mismatch'}
  assert.deepEqual(checkedAnalysis({...output,warnings:[mismatch]},[message],0,true).warnings,[mismatch])
  const items=inspectRequest([message],[],changes).items
  assert.deepEqual(items.filter(i=>!i.covered).map(i=>i.label),['mobile application'])
})

test('Matching ignores formatting and page suffixes but keeps missing terms and wrong amounts open',()=>{
  const message={id:'m0',text:'Include Home, About and Contact pages. My budget is ₹25,000.'}
  const changes:Change[]=limitedChanges(message).map(c=>({...c,
    value:c.field==='pages'?'HOME, Contact':c.field==='budget'?'₹25000':c.value})).filter(c=>c.field!=='scope')
  const gaps=()=>inspectRequest([message],[],changes).items.filter(i=>!i.covered).map(i=>i.label)
  assert.deepEqual(gaps(),['About'])
  changes.find(c=>c.field==='budget')!.value='₹250000'
  assert.equal(gaps().length,2)
})
