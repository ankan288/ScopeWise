import { clarifications, constraint, instruction, original, expansion as isAddition, vagueQuality } from './clarifications'
import { evidenceOK, labels, type Change, type Key, type Message, type Row, type Stage, type Output } from './domain'
import { category } from './requirements'

export const limitedNotice = 'Limited analysis · AI is unavailable. Basic rules checked this message and may miss details. Check each quote and fill in missing information before saving.'

export function fallbackAllowed(code: number) {
  return [0, 408, 429, 500, 502, 503, 504].includes(code)
}

// Keep the complete source sentence when instructions, conditions or exclusions
// could change a value's meaning. Never interpret a price as a project budget.
const money = /(?:₹|৳|\$|€|£|\b(?:INR|USD|GBP|EUR|BDT|Rs\.?))\s*[\d০-৯०-९]|[\d০-৯०-९][\d০-৯०-९,.]*[kK]?\s*(?:rupees|INR|USD|taka|(?:হাজার |লাখ )?টাকা|रुपये)/i
const budget = /\bbudg(?:e)?t\b|বাজেট|बजट|\b(?:spend up to|cannot spend more than|can’t spend more than|maximum spend)\b/i
const date = /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+20\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d\d|20\d\d-\d\d-\d\d)\b/i
const timing = /\b(?:deadline|launch|go live|deliver(?:y)?|due|within|asap|urgent\w*|soon|taratari|timeline|by \d|in (?:\w+) (?:days?|weeks?|months?))\b|दिन के (?:अंदर|भीतर)|जल्दी|দ্রুত|সময়|দিনের মধ্যে|মাসের মধ্যে|সপ্তাহের মধ্যে/i
const site = /\b(?:web\s?site|websit|site|platform|app|application|software|portal|storefront|landing page|webshop|e-commerce)\b|वेबसाइट|ওয়েবসাইট|ওয়েবসাইট/i
const feature = /\b(?:upload medical reports?|WhatsApp reminders?|dashboard|Razorpay integration|opening times|search filters|members ra|members should|visitors can|customers (?:can|should)|show|include|display|add|opening hours|fitness classes|trainer profiles|class timings|trainer details|membership plans|menu|contact form|gallery|appointment|booking|tracking|login|cart|registration)\b|মেনু|যোগাযোগ/i
const qualified = /नहीं|না(?:\s|[।.!]|$)|\bnahi\b|\b(?:lagbe na|may need|could|if|unless|maybe|might|would be nice|optional\w*|later|future|phase (?:2|two)|possibly|not sure|around|approximately|or|instead|not|never|without|no)\b|n['’]t\b|\?/i

// Validate components explicitly. Date.parse silently rolls February 30 into March.
function calendarDay(raw: string) {
  const iso = raw.match(/^(\d{4})-(\d\d)-(\d\d)$/)
  const named = raw.match(/(?:^|\s)(\d{1,2})(?=,? )/)
  const month = raw.match(/[a-z]+/i)?.[0].toLowerCase()
  const months = 'january february march april may june july august september october november december'.split(' ')
  const y = Number(iso?.[1] ?? raw.slice(-4))
  const m = iso ? Number(iso[2]) : months.findIndex(n => n === month || n.slice(0,3) === month) + 1
  const d = Number(iso?.[3] ?? named?.[1])
  if (!m || m > 12 || !d || d > new Date(Date.UTC(y,m,0)).getUTCDate()) return null
  return [y,m,d].join('-')
}

function opposingInstructions(message: Message, field: Key, quotes: string[]): Change | undefined {
  const conflict = (pair: string[], reason: string, question: string): Change => ({
    field, status:'disputed', value:null, evidence:pair.map(quote=>({source:message.id,quote})), reason, question,
  })
  if (field === 'deadline') {
    const days = new Map<string,string>()
    for (const q of quotes) {
      if (!timing.test(q) || qualified.test(q) || /\b(?:between|from|until|start|phase|milestone|original|revised|target)\b/i.test(q)) continue
      const dates = q.match(new RegExp(date.source, 'gi')) || []
      const day = dates.length === 1 && calendarDay(dates[0])
      if (day) days.set(day,q)
    }
    if (days.size > 1) return conflict([...days.values()].slice(0,4),'The message gives different dates.','Which date is the final deadline?')
  }
  const options = field === 'commerce' ? ['booking','checkout','payments?'] : field === 'scope' ? ['login','registration'] : []
  for (const term of options) {
    const target = '(?:online |customer |user )?'+term+'\\b'
    const yes = new RegExp('^(?:please )?(?:add|include|enable|allow|accept|require|we need|i want) '+target,'i')
    const no = new RegExp('^(?:please )?(?:no|exclude|disable|do not (?:allow|include|enable|add)) '+target,'i')
    const a = quotes.find(q => yes.test(q) && !qualified.test(q) && category(q)==='Explicit')
    const b = quotes.find(q => no.test(q) && category(q)!=='Future scope' && !/\b(?:if|unless|later|except|for|without|until|phase)\b/i.test(q))
    if (a && b) return conflict([a,b],'The client both included and excluded this feature.',
      'Should '+term.replace('?','')+' be included at launch?')
  }
}

export function limitedChanges(message: Message, current: Row[] = []): Change[] {
  const found = new Map<Key, Set<string>>()
  const add = (key: Key, s: string) => {
    if (!found.has(key)) found.set(key, new Set())
    found.get(key)!.add(s)
  }
  for (const sentence of message.text.split(/(?<=[.!?।])\s+|[\r\n]+/)) {
    if (instruction(sentence)) continue
    for (const s of sentence.split(/;|,\s+(?=(?:(?:my|our|the|and the) )?(?:budget|deadline|launch)\b)/i).map(t=>t.trim())) {
      if (!s || [...s].length > 500) continue
      const agreed = s.match(/\b(?:website|site|application|project|app)\s+for\s+((?:₹|৳|[$€£]|INR|USD)\s*\d[\d,]*(?:\.\d+)?(?:k\b| lakh\b)?)/i)
      if (agreed && /\b(?:agreed|originally|initially)\b/i.test(s) && !qualified.test(s) &&
          !/\b(?:per|monthly|each|range|between)\b/i.test(s)) add('budget',s)
      const cost = budget.test(s) && (money.test(s) || !/\bif\b/i.test(s))
      const due = (timing.test(s.replace(/\b(?:live delivery tracking|cash on delivery|delivery tracking)\b/ig,'')) && !/\bat launch\b/i.test(s)) || date.test(s)
      const acceptance = /\b(?:approve|acceptance|must work|must pass|must send)\b/i.test(s)
      const deferred = ['Future scope','Optional','Conditional','Excluded'].includes(category(s))
      const reference = /\b(?:like|similar to|inspired by)\s+(?:(?:the )?design of )?[A-Z]/.test(s)
      const assets = /\b(?:provide|supply|send|write)\b.*\b(?:photos?|photographs?|images?|logo|text|content|copy)\b/i.test(s)
      const request = /\b(?:build|create|need|want|make|design)\b/i.test(s)
      if (/^(?:no|exclude|disable|do not allow) (?:customer |user )?(?:login|registration)\b/i.test(s)) add('scope',s)
      if (!assets && !acceptance && (!deferred || /^(?:build|create|make|i want|we want|i need|we need)\b/i.test(s)) &&
          (!reference || /\b(?:build|create|need|want|make)\b/i.test(s)) &&
          (feature.test(s) || (site.test(s) && (!due || request || /\bagreed\b/i.test(s))))) add('scope',s)
      if ((cost && !constraint.test(s)) || /^\s*(?:₹|৳|[$€£]|INR|USD)\s*[\d০-৯०-९,.]+k?[.!]?$/i.test(s)) add('budget',s)
      if (due && !constraint.test(s)) add('deadline',s)
      if (assets) add('content',s)
      if (/\b(?:cash on delivery|ordering|orders?|payments?|checkout|pay online|purchase|buy|booking|boking)\b|भुगतान|পেমেন্ট|অর্ডার/i.test(s)) add('commerce',s)
      if (/\bpages?\b/i.test(s) && /\b(?:home|about|services|contact|menu|five|three|\d+)\b/i.test(s)) add('pages',s)
      if (acceptance) add('acceptance',s)
      if (reference) add('style',s)
    }
  }
  // Quote both sides separately so a reviewer can keep the conflict open.
  const commerce = [...(found.get('commerce') ?? [])]
  const positive = commerce.map(q => q.match(/\b(?:with|want|include|enable|allow|accept|need) (?:online |razorpay |stripe |paypal )?payments?\b/i))
    .find(m => m && !/(?:not|never|don't|don’t)\s*$/i.test(m.input!.slice(0,m.index)))
  const blocked = commerce.map(q => q.match(/\b(?:not be able to|cannot|can't|must not|do not|no)\s+(?:purchase|buy|pay|checkout|online purchases?|online payments?)\b[^.!?\n]{0,50}/i)).find(Boolean)
  const changes: Change[] = []
  const scope = [...(found.get('scope') ?? [])]
  const original = scope.find(q=>/\b(?:agreed on|originally agreed to|initially agreed to)\b/i.test(q) && !qualified.test(q))
  const addition = scope.find(q=>!/\b(?:not|never|unless|maybe|if|exclude)\b/i.test(q) && /^(?:now |also )+(?:i |we )?(?:also )?(?:want|need|add|would like)\b/i.test(q))
  const expansion = original && addition && message.text.indexOf(original) < message.text.indexOf(addition)
  for (const [field, group] of found) {
    const quotes = [...group]
    if (expansion && (field === 'scope' || (field === 'commerce' && group.has(addition)))) {
      changes.push({field, status:current.some(r=>r.field===field && ['confirmed','disputed'].includes(r.status))?'disputed':'unclear',
        value:null, evidence:(field==='scope' ? [original,addition] : [addition]).map(quote=>({source:message.id,quote})),
        reason:field==='scope' ? 'The first quote is the original agreement. The second asks for extra work.' : 'The client is asking to add a payment or ordering feature.',
        question:field==='scope' ? 'Which additions need a separate price and delivery date?' : 'What should customers be able to order or pay for?'})
      continue
    }
    const dispute = opposingInstructions(message,field,quotes)
    if (dispute) { changes.push(dispute); continue }
    const old = current.find(r => r.field === field)
    const fixed = quotes.find(q => /\bwithin (?:\d+|one|two|three|four|five|six|seven) (?:days?|weeks?|months?)\b/i.test(q))
    const flexible = quotes.find(q => /\b(?:deadline|timeline) (?:is )?flexible\b/i.test(q))
    if (field === 'deadline' && fixed && flexible) {
      const spans = fixed === flexible ? [fixed.match(/\bwithin \w+ (?:days?|weeks?|months?)\b/i)![0],
        flexible.match(/\b(?:deadline|timeline) (?:is )?flexible\b/i)![0]] : [fixed, flexible]
      changes.push({field, value:null, status:'disputed', evidence:spans.map(quote=>({source:message.id,quote})),
        reason:'The request gives a fixed duration and a flexible deadline.',
        question:'Is the duration a firm deadline or a target? When does it start?'})
      continue
    }
    if (positive && blocked && (field === 'scope' || field === 'commerce')) {
      changes.push({
        field, status:'disputed', value:null,
        evidence:[positive[0], blocked[0]].map(quote => ({source:message.id,quote})),
        reason:'The payment and purchase instructions may conflict.',
        question:/purchases?|buy/i.test(blocked[0]) ? 'What can customers pay for if purchases are disabled?' : 'Should online payments be enabled or excluded?',
      })
      continue
    }
    const value = quotes.join(' ')
    if (old?.value === value || old?.evidence.some(e => e.quote === value)) continue
    const previous = old?.status === 'confirmed' || old?.status === 'disputed'
    const evidence = quotes.slice(0,4).map(quote => ({source:message.id,quote}))
    const safe = !previous && quotes.length <= 4 && [...value].length <= 400 &&
      !qualified.test(value) && !quotes.some(q => ['Excluded','Optional','Conditional','Future scope'].includes(category(q)))
    let propose = false
    switch (field) {
      case 'scope':
        propose = site.test(value) && !/\bprincipal\b.*\badministrator\b/i.test(value) && !/^(?:(?:please )?(?:build|make|create|design|i need|i want)(?: me)? )?(?:a )?(?:(?:good|nice|simple|modern|professional) )?website[.!]?$/i.test(value)
        break
      case 'pages':
        propose = quotes.length === 1 && /\bpages\b/i.test(value) && /\b(?:home|about|services|contact|menu)\b.*\b(?:home|about|services|contact|menu)\b/i.test(value)
        break
      case 'budget':
        propose = quotes.length === 1 && money.test(value) && !/flexible|range|per month|monthly|per item|each|per product|starting at/i.test(value) &&
          (value.match(/[\d০-৯०-९]+(?:[,.][\d০-৯०-९]+)*/g) || []).length === 1
        break
      case 'deadline':
        propose = quotes.length === 1 && (value.match(new RegExp(date.source,'gi')) || []).length === 1 && !!calendarDay(value.match(date)![0]) && timing.test(value) && !/flexible/i.test(value)
        break
      case 'acceptance':
        propose = /\b(?:must (?:send|pass)|approve .{0,35}only when)\b/i.test(value)
        break
      case 'commerce':
        propose = quotes.length === 1 && /\b(?:razorpay|stripe|paypal) payments?\b/i.test(value) &&
          /\b(?:checkout|online ordering|place orders?)\b|\bcart\b.*\border tracking\b/i.test(value) &&
          !/\b(?:could|avoid|exclude|except|but|only|phase)\b/i.test(value)
        break
      case 'content':
        propose = /\b(?:we|i|you|client|my team|our team)\s+(?:will|shall|must|need to)\b/i.test(value)
        break
    }
    const originalPrice = field === 'budget' && /\b(?:agreed|originally|initially)\b/i.test(value)
    const pending = safe && propose && !originalPrice
    const conditionalBooking = field === 'commerce' && quotes.some(q =>
      /\bbooking\b/i.test(q) && category(q) === 'Conditional')
    changes.push({
      field, evidence, status:previous ? 'disputed' : pending ? 'pending_review' : 'unclear', value:pending ? value : null,
      reason:previous ? 'Check whether this changes the earlier decision before editing it.' :
        pending ? 'Check the highlighted words before confirming.' :
          'Ask the client to clarify this detail.',
      question:originalPrice && !previous && !pending ? 'Does the original price still apply to the new work?' :
        conditionalBooking && !previous ? 'What budget or approval would allow booking?' :
        field === 'commerce' && safe && !pending && /\b(?:razorpay|stripe|paypal) payments?\b/i.test(value)
        ? 'How should customers place their orders?' : previous ? 'Does this change the earlier agreement?' :
        field === 'budget' && !pending ? 'What is the total project budget and currency?' :
        field === 'deadline' && fixed ? 'When should the requested delivery window start?' :
        field === 'deadline' && !pending ? 'What exact launch date should we use?' : undefined,
    })
  }
  const conflict = spendingConflict(message)
  const resolved = new Map(changes.map(c=>[c.field,c]))
  if (conflict) resolved.set('budget',conflict)
  const limit = addition?.match(constraint)?.[0]
  if (expansion && limit) {
    const price = resolved.get('budget')
    if (price?.status==='unclear' && /budget|price/i.test(limit)) {
      price.reason='The original price is fixed. Additional work still needs approval.'
      price.question='Which additions should take priority within the original price?'
      price.evidence.push({source:message.id, quote:limit})
    }
    if (/deadline|timeline/i.test(limit) && !resolved.has('deadline')) {
      resolved.set('deadline',{field:'deadline',status:'unclear',value:null,evidence:[{source:message.id,quote:limit}],
        reason:'The client wants to keep the original deadline.',question:'What is the original delivery date?'})
    }
  }
  for (const [key,check] of clarifications(message)) {
    if (check.status==='disputed' || !resolved.has(key) && !current.some(r=>r.field===key && r.status==='confirmed')) resolved.set(key,check)
  }
  return [...resolved.values()]
}

// Compare explicit caps only, never product prices, ranges or optional add-ons.
function spendingConflict(m: Message): Change | undefined {
  const caps = new Map<string, Change['evidence'][number]>()
  for (const line of m.text.split(/(?<=[.!?।])\s+|[\n]+/)) {
    if (instruction(line) || /\b(?:if|range|between|per|monthly|from|or|optional|maybe)\b/i.test(line)) continue
    const hits = line.matchAll(/\b(?:budget(?: is| of)?|cannot spend more than|can['’]t spend more than|spend up to)\s*[:=]?\s*(₹|INR|USD|\$|€|£|৳)\s*(\d[\d,]*(?:\.\d+)?)\s*(k\b|lakh\b)?/gi)
    for (const hit of hits) {
      const unit = hit[1].toUpperCase().replace('INR','₹').replace('USD','$')
      const amount = Number(hit[2].replaceAll(',','')) * (hit[3] ? hit[3].length === 1 ? 1000 : 100000 : 1)
      if (Number.isFinite(amount) && hit[0].length <= 500) caps.set(unit+amount,{source:m.id,quote:hit[0].trim()})
    }
  }
  if (caps.size < 2) return
  return {field:'budget',status:'disputed',value:null,evidence:[...caps.values()].slice(-4),
    reason:'The client gave different spending limits.',question:'Which budget and currency should we use?'}
}

// Keep human decisions across retries. A new conflict must still be reviewed.
export function retrySuggestions(stage: Stage, changes: Change[]) {
  return changes.filter(c => c.status === 'disputed' || !stage.reviewed?.includes(c.field))
}

// Validate the response before replacing a draft, including when retrying.
export function checkedAnalysis(out: Output, messages: Message[], version: number, live: boolean): Output {
  if (out?.base_version !== version || !Array.isArray(out.changes) || !Array.isArray(out.warnings) ||
      out.warnings.some(w=>!w || !Object.hasOwn(labels,w.field) || typeof w.code!=='string') ||
      new Set(out.changes.map(c=>c?.field)).size !== out.changes.length ||
      out.changes.some(c=>!c || !Object.hasOwn(labels,c.field) || !['pending_review','unclear','disputed'].includes(c.status) ||
        typeof c.reason!=='string' || (c.question!=null && typeof c.question!=='string') ||
        (c.status==='pending_review' ? typeof c.value!=='string' || !c.value.trim() || [...c.value].length>400 : c.value!==null) ||
        !Array.isArray(c.evidence) || !c.evidence.length || c.evidence.length>4 ||
        c.evidence.some(e=>typeof e?.quote!=='string' || !evidenceOK(e,messages)))) throw new Error('Invalid analysis')
  if (!live) return out
  const latest = messages[messages.length-1]
  const local = limitedChanges(latest)
  const checks = clarifications(latest)
  const changes = new Map(out.changes.filter(c=>!instruction(c.value ?? '') &&
    !c.evidence.some(e=>instruction(e.quote))).map(c=>[c.field,c]))
  for (const rule of local) {
    const existing = changes.get(rule.field)
    if (rule.field === 'deadline' && existing?.status === 'pending_review' &&
        existing.evidence.some(e => (e.quote.match(new RegExp(date.source,'gi')) || []).some(d=>!calendarDay(d)))) {
      changes.set('deadline',{...rule,status:'unclear',value:null,reason:'Check the calendar date with the client.',
        question:'What is the correct launch date?'})
    }
    // The original page count alone does not contradict an added feature.
    if (!version && rule.field === 'scope' && rule.status === 'unclear' &&
        rule.evidence.length === 2 && original.test(rule.evidence[0].quote) &&
        isAddition.test(rule.evidence[1].quote) && existing?.status === 'disputed' &&
        existing.evidence.every(e=>e.source===latest.id && rule.evidence[0].quote.includes(e.quote))) {
      changes.set('scope',rule)
      continue
    }
    // Restore omitted, explicit features only when the model quoted a strict
    // subset verbatim. Keep paraphrases, warnings and earlier decisions intact.
    if (!version && rule.field === 'scope' && rule.status === 'pending_review' &&
        existing?.status === 'pending_review' && existing.value && rule.value &&
        rule.evidence.length > existing.evidence.length && existing.value === existing.evidence.map(e=>e.quote).join(' ') &&
        existing.evidence.every(e=>rule.evidence.some(r=>r.source===e.source && r.quote===e.quote)) &&
        !out.warnings.some(w=>w.field==='scope')) {
      changes.set('scope',{...rule,reason:'Review all requested features, including the additional highlighted details.'})
    }
    if (rule.status === 'disputed' && (existing?.status !== 'disputed' || checks.has(rule.field))) changes.set(rule.field,rule)
    else if (!version && existing?.status !== 'disputed' && rule.status === 'unclear' &&
      (rule.evidence.some(e=>constraint.test(e.quote)) ||
       (rule.field==='acceptance' && !existing?.value && rule.evidence.some(e=>vagueQuality.test(e.quote))) ||
       (rule.field==='style' && !existing))) changes.set(rule.field,rule)
    else if (!existing && !version && (rule.status === 'pending_review' ||
        (rule.field === 'deadline' && rule.status === 'unclear' &&
          rule.evidence.some(e=>/\bwithin \w+ (?:days?|weeks?|months?)\b/i.test(e.quote))) ||
        (rule.field === 'budget' && rule.status === 'unclear' && rule.question)) &&
      ['budget','deadline','pages','content'].includes(rule.field) && !out.warnings.some(w=>w.field===rule.field)) {
      changes.set(rule.field,{...rule,reason:'Found in the original message. Review the quote with the client.'})
    }
  }
  // A verified quote can still describe a future idea. Do not let an AI
  // paraphrase silently promote that idea to a launch requirement.
  for (const [field,c] of changes) {
    if (c.status !== 'pending_review' || !c.value) continue
    const deferred = c.evidence.some(e=>['Future scope','Conditional','Optional'].includes(category(e.quote)))
    if (deferred) changes.set(field,{...c,status:'unclear',value:null,
      reason:'The client qualified this request.',question:'What belongs in this release and what should wait?'})
  }
  // An omitted field already has a Missing row. Keep genuine quote errors,
  // conflicts and warnings about fields that were actually mentioned.
  const warnings = out.warnings.filter(w => w.code !== 'unsupported' || version > 0 ||
    changes.has(w.field) || local.some(c=>c.field===w.field))
  if ((!out.changes.length || !changes.size) && local.length && !warnings.length) throw new Error('No usable AI suggestions')
  return {...out,warnings,changes:[...changes.values()]}
}
