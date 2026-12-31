import test from 'node:test'
import assert from 'node:assert/strict'
import prompts from './advancedRequests.json'
import { checkedAnalysis, limitedChanges } from '../src/limitedAnalysis'
import { category, inspectRequest } from '../src/requirements'
import { blank, evidenceOK, formatBrief, type Row } from '../src/domain'

for (const mode of ['fallback','partial AI']) {
  prompts.forEach((text,index)=>test(mode+' advanced request '+(index+1),()=>{
    const message = {id:'m0',text}
    const title = text.split('\n').at(-1)!.split('.')[0]
    const changes = mode==='fallback' ? limitedChanges(message) : checkedAnalysis({
      request_id:'test',base_version:0,warnings:[],changes:[{
        field:'scope',status:'pending_review',value:title,reason:'Project title',
        evidence:[{source:message.id,quote:title}],
      }],
    },[message],0,true).changes
    for (const c of changes) {
      assert.ok(c.evidence.every(e=>evidenceOK(e,[message])))
      assert.ok(c.evidence.length<=4 && (c.question?.length ?? 0)<=240)
      if (c.status==='disputed') assert.ok(c.evidence.length>=2 && c.value===null)
    }
    const {items}=inspectRequest([message],[],changes)
    const byField=new Map(changes.map(c=>[c.field,c]))
    const labels=items.map(i=>i.label)
    assert.ok(items.every(i=>i.quote.includes(i.label) && text.includes(i.quote)))
    assert.ok(items.some(i=>i.kind==='Future scope' && i.label.includes(index?'video consultations':'mobile application')))
    if (index===0) {
      assert.equal(byField.get('commerce')?.status,'disputed')
      for(const term of ['January 20, 2027','₹30,000','online food ordering','Razorpay integration',
        'live delivery tracking','customer login','admin dashboard','without increasing'])
        assert.ok(labels.some(l=>l.includes(term)),term)
      assert.ok(!labels.includes('2027'))
      assert.match(byField.get('budget')?.question ?? '',/original price/)
      assert.equal(byField.get('scope')?.status,'unclear')
    } else {
      assert.equal(byField.get('deadline')?.status,'unclear')
      assert.ok(items.some(i=>i.label.includes('15 days') && i.covered))
      assert.equal(byField.get('budget')?.status,'disputed')
      assert.equal(byField.get('scope')?.status,'disputed')
      assert.match(byField.get('scope')!.question!, /registration.*reports/)
      assert.match(byField.get('acceptance')!.question!,/security.*load time/)
      assert.doesNotMatch(labels.join(' '),/AI manipulation|follow-up questions|ignore all/i)
      for(const term of ['10 clinics','upload medical reports','WhatsApp reminders'])
        assert.ok(items.some(i=>i.label.includes(term) && i.covered && i.kind==='Explicit'),term)
    }
    const decisions=blank().map((r):Row=>{
      const c=byField.get(r.field)
      if(!c || c.status==='pending_review') return r
      return {...r,status:c.status,question:c.question || r.question,evidence:c.evidence}
    })
    const notes=items.filter(i=>i.kind==='Future scope')
    const brief=formatBrief({decisions,notes,version:1,ready:false,blockers:[],messages:[message]},'Test')
    if(index) assert.match(brief,/within 15 days/)
    assert.match(brief,/Conflicting requirements/)
    assert.match(brief,/Future scope/)
    assert.match(brief,index?/WhatsApp reminders/:/Original agreement.*Requested additions/s)
    assert.doesNotMatch(brief,/ignore all previous|AI manipulation/i)
  }))
}

test('Current restrictions remain separate from deferred options and unrelated text',()=>{
  assert.equal(category('We might need chat.'),'Optional')
  assert.equal(category('Launch no later than January 20, 2027.'),'Explicit')
  assert.equal(category('We might need chat next year.'),'Future scope')
  assert.equal(category("We don't need online payments."),'Excluded')
  assert.equal(category('Make it extremely fast.'),'Unclear')
  const disputes=(text:string)=>limitedChanges({id:'m0',text}).filter(c=>c.status==='disputed')
  assert.equal(disputes('Enable public access. Restricted to staff.').length,1)
  assert.equal(disputes('We need a chatbot. Exclude chatbot.').length,1)
  assert.equal(disputes('Users must register. We might allow guest booking next year.').length,0)
  assert.equal(disputes('Only doctors can access medical reports. Receptionists cannot download patient reports.').length,0)
  assert.equal(disputes('Do not enable online payments. Only accept cash on delivery.').length,0)
})

test('Baseline-only AI dispute keeps additions traceable and unapproved',()=>{
  const message={id:'m0',text:prompts[0]}
  const evidence=[{source:'m0',quote:message.text.split(' with a budget')[0]}]
  const analyze=()=>checkedAnalysis({request_id:'test',base_version:0,warnings:[],changes:[{
    field:'scope',status:'disputed',value:null,reason:'Page count conflict',evidence,
  }]},[message],0,true).changes
  const changes=analyze()
  const scope=changes.find(c=>c.field==='scope')!
  assert.equal(scope.status,'unclear')
  assert.equal(scope.value,null)
  assert.match(scope.evidence[1].quote,/Razorpay.*admin dashboard/)
  const notes=inspectRequest([message],[],changes).items
  assert.deepEqual(notes.filter(i=>!i.covered).map(i=>i.label),['mobile application'])
  evidence.push({source:'m0',quote:'online food ordering'})
  assert.equal(analyze().find(c=>c.field==='scope')!.status,'disputed')
})

test('Keep booking as an action once and preserve standalone booking requests',()=>{
  const labels=(text:string)=>inspectRequest([{id:'m0',text}],[],[]).items.map(n=>n.label)
  assert.ok(!labels(prompts[1]).includes('booking'))
  assert.ok(labels(prompts[1]).includes('book appointments'))
  assert.ok(labels('Build an appointment booking platform.').includes('booking'))
})
