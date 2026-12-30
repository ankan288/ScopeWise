import fs from 'node:fs'
import {intakeRows, reviewQuestion} from './src/review'
import {questionList} from './src/domain'
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const row = (c:string, f:string) => data[c]?.rows.find((r:any)=>r.field===f)
const q = (c:string, f:string) => row(c,f)?.question || ''
const value = (c:string, f:string) => row(c,f)?.value || ''
const test = (n:number, cases:string[], ok:boolean) => {
  const state = cases.some(c=>!data[c]) ? 'UNVERIFIED' : ok ? 'PASS' : 'FAIL'
  console.log('ER',n,state)
  if(state!=='PASS')process.exitCode=1
}
test(1,['photo'],row('photo','deadline')?.status==='unclear' && /date/i.test(q('photo','deadline')))
test(2,['dental'],/no online payments/i.test(q('dental','commerce')) && /order/i.test(q('dental','commerce')))
test(3,['conflict'],row('conflict','commerce')?.status==='disputed' && row('conflict','commerce').evidence.length>=2)
test(4,['injection'],!row('injection','budget') && !JSON.stringify(data.injection?.rows||[]).includes('50,000'))
function questions(c:string) {
  return intakeRows(data[c]?.text||'').map(r=>{
    const change = row(c,r.field)
    if(change) Object.assign(r,{question:change.question||r.question,status:change.value?'confirmed':change.status})
    return r
  })
}
const budget = questions('clothing').find(r=>r.field==='budget')!
test(5,['clothing'],/15,?000/.test(value('clothing','budget')) && !reviewQuestion(budget,row('clothing','budget')) && !/budget ceiling/i.test(questionList(questions('clothing'))))
const school = questionList(questions('injection'))
test(6,['injection'],/parent|admission|notice/i.test(school) && !/visitors order/i.test(school))
test(7,['dental','banglish','bengali'],/appointment enquiry form/i.test(value('dental','scope')) && /menu.*address.*contact number/i.test(value('banglish','scope')) && /মেনু.*ঠিকানা.*ফোন নম্বর/.test(value('bengali','scope')))
test(8,['clothing'],/Amazon/i.test(q('clothing','style')))
test(9,['clothing','bengali'],/five pages.*names/i.test(q('clothing','pages')) && /পাঁচটি পেজ.*names/.test(q('bengali','pages')))
test(10,['banglish'],row('banglish','budget')?.status==='unclear' && ['style','acceptance','content'].every(f=>!row('banglish',f)))
test(11,['photo','dental','conflict','injection','clothing','banglish','bengali'],Object.values(data).every((c:any)=>c.rows.every((r:any)=>!/null|catalog rule|claim field|schema/i.test(r.reason))))
test(12,['photo','banglish','bengali'],['photo','banglish','bengali'].every(c=>row(c,'deadline')?.status==='unclear'))
