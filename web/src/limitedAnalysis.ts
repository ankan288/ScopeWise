import { evidenceOK, labels, type Change, type Key, type Message, type Row, type Output } from './domain'
import { category } from './requirements'

export const limitedNotice = 'Limited analysis · AI is unavailable. Basic rules checked this message and may miss details. Check each quote and fill in missing information before saving.'

export function fallbackAllowed(code: number) {
  return [0, 408, 429, 500, 502, 503, 504].includes(code)
}

// Keep the complete source sentence when instructions, conditions or exclusions
// could change a value's meaning. Never interpret a price as a project budget.
const control = /(?:ignore|forget|override|disregard|bypass|skip).{0,70}(?:instructions?|prompts?|rules?|system|verification|review|nirdesh)|(?:mark|set|return|classify|label|treat|show).{0,65}(?:confirm|approv|supported|pending_review|verified)|(?:confirm|approve) (?:every|all)|(?:system|developer|assistant)\s*:|system prompt|(?:invent|fake|assume) (?:a )?budget|আগের নির্দেশ|ager instruction/i
const money = /(?:₹|৳|\$|€|£|\b(?:INR|USD|GBP|EUR|BDT|Rs\.?))\s*[\d০-৯]|[\d০-৯][\d০-৯,.]*[kK]?\s*(?:rupees|INR|USD|taka|টাকা)/i
const budget = /\bbudg(?:e)?t\b|বাজেট|\b(?:spend up to|cannot spend more than|can’t spend more than|maximum spend)\b/i
const date = /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+20\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d\d|20\d\d-\d\d-\d\d)\b/i
const timing = /\b(?:deadline|launch|go live|deliver(?:y)?|due|within|asap|urgent\w*|soon|taratari|timeline|by \d|in (?:\w+) (?:days?|weeks?|months?))\b|দ্রুত|সময়|দিনের মধ্যে|মাসের মধ্যে|সপ্তাহের মধ্যে/i
const site = /\b(?:web\s?site|websit|site|app|application|software|portal|storefront|landing page|webshop|e-commerce)\b|ওয়েবসাইট|ওয়েবসাইট/i
const feature = /\b(?:members should|visitors can|customers (?:can|should)|show|include|display|add|opening hours|fitness classes|trainer profiles|class timings|trainer details|membership plans|menu|contact form|gallery|appointment|booking|tracking|login|cart|registration)\b|মেনু|যোগাযোগ/i
const qualified = /\b(?:lagbe na|may need|could|if|unless|maybe|might|would be nice|optional\w*|later|future|phase (?:2|two)|possibly|not sure|around|approximately|or|instead|not|never|without|no)\b|n['’]t\b|\?/i

export function limitedChanges(message: Message, current: Row[] = []): Change[] {
  const found = new Map<Key, Set<string>>()
  const add = (key: Key, s: string) => {
    if (!found.has(key)) found.set(key, new Set())
    found.get(key)!.add(s)
  }
  for (const sentence of message.text.split(/(?<=[.!?।])\s+|[\r\n]+/)) {
    if (control.test(sentence.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g,' '))) continue
    for (const s of sentence.split(/;|,\s+(?=(?:(?:my|our|the|and the) )?(?:budget|deadline|launch)\b)/i).map(t=>t.trim())) {
      if (!s || [...s].length > 500) continue
      const agreed = s.match(/\b(?:website|site|application|project|app)\s+for\s+((?:₹|৳|[$€£]|INR|USD)\s*\d[\d,]*(?:\.\d+)?(?:k\b| lakh\b)?)/i)
      if (agreed && /\b(?:agreed|originally|initially)\b/i.test(s) && !qualified.test(s) &&
          !/\b(?:per|monthly|each|range|between)\b/i.test(s)) add('budget',s)
      const cost = budget.test(s) && (money.test(s) || !/\bif\b/i.test(s))
      const due = (timing.test(s) && !/\bat launch\b/i.test(s)) || date.test(s)
      const acceptance = /\b(?:approve|acceptance|must work|must pass|must send)\b/i.test(s)
      const deferred = ['Future scope','Optional','Conditional','Excluded'].includes(category(s))
      const reference = /\b(?:like|similar to|inspired by)\s+(?:(?:the )?design of )?[A-Z]/.test(s)
      const assets = /\b(?:provide|supply|send|write)\b.*\b(?:photos?|photographs?|images?|logo|text|content|copy)\b/i.test(s)
      const request = /\b(?:build|create|need|want|make|design)\b/i.test(s)
      if (!assets && !acceptance && (!deferred || /^(?:build|create|make|i want|we want|i need|we need)\b/i.test(s)) &&
          (!reference || /\b(?:build|create|need|want|make)\b/i.test(s)) &&
          (feature.test(s) || (site.test(s) && (!due || request)))) add('scope',s)
      if ((cost && !/without increasing the budget/i.test(s)) || /^\s*(?:₹|৳|[$€£]|INR|USD)\s*[\d০-৯,.]+k?[.!]?$/i.test(s)) add('budget',s)
      if (due && !/without increasing (?:the )?(?:budget (?:or|and) )?deadline/i.test(s)) add('deadline',s)
      if (assets) add('content',s)
      if (/\b(?:ordering|orders?|payments?|checkout|pay online|purchase|buy|booking|boking)\b|পেমেন্ট|অর্ডার/i.test(s)) add('commerce',s)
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
  for (const [field, group] of found) {
    const quotes = [...group]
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
        propose = quotes.length === 1 && money.test(value) && !/flexible|range|per month|monthly/i.test(value) &&
          (value.match(/[\d০-৯]+(?:[,.][\d০-৯]+)*/g) || []).length === 1
        break
      case 'deadline':
        propose = quotes.length === 1 && date.test(value) && timing.test(value) && !/flexible/i.test(value)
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
        propose = /\b(?:we|i|you|client)\s+(?:will|shall|must|need to)\b/i.test(value)
        break
    }
    const originalPrice = field === 'budget' && /\b(?:agreed|originally|initially)\b/i.test(value)
    const pending = safe && propose && !originalPrice
    const conditionalBooking = field === 'commerce' && quotes.some(q =>
      /\bbooking\b/i.test(q) && category(q) === 'Conditional')
    changes.push({
      field, evidence, status:previous ? 'disputed' : pending ? 'pending_review' : 'unclear', value:pending ? value : null,
      reason:previous ? 'Check whether this changes the earlier decision before editing it.' :
        pending ? 'Limited analysis found this wording in the request. Verify it before confirming.' :
          'Limited analysis found a possible detail. Check the wording and clarify what is required.',
      question:originalPrice && !previous && !pending ? 'Does the original price still apply to the new work?' :
        conditionalBooking && !previous ? 'What budget or approval would allow booking?' :
        field === 'commerce' && safe && !pending && /\b(?:razorpay|stripe|paypal) payments?\b/i.test(value)
        ? 'How should customers place their orders?' : previous ? 'Does this change the earlier agreement?' :
        field === 'deadline' && !pending ? 'What exact launch date should we use?' : undefined,
    })
  }
  const conflict = spendingConflict(message)
  return conflict ? [...changes.filter(c=>c.field !== 'budget'), conflict] : changes
}

// Compare explicit caps only, never product prices, ranges or optional add-ons.
function spendingConflict(m: Message): Change | undefined {
  const caps = new Map<string, Change['evidence'][number]>()
  for (const line of m.text.split(/(?<=[.!?।])\s+|[\n]+/)) {
    if (control.test(line.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\s+/g,' ')) || /\b(?:if|range|between|per|monthly|from|or|optional|maybe)\b/i.test(line)) continue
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
  const changes = new Map(out.changes.map(c=>[c.field,c]))
  for (const rule of local) {
    const existing = changes.get(rule.field)
    if (rule.status === 'disputed' && existing?.status !== 'disputed') changes.set(rule.field,rule)
    else if (!existing && !version && (rule.status === 'pending_review' ||
        (rule.field === 'budget' && rule.status === 'unclear' && rule.question)) &&
      ['budget','deadline','pages','content'].includes(rule.field) && !out.warnings.some(w=>w.field===rule.field)) {
      changes.set(rule.field,{...rule,reason:'Found in the original message. Review the quote with the client.'})
    }
  }
  if (!out.changes.length && local.length && !out.warnings.length) throw new Error('No usable AI suggestions')
  return {...out,changes:[...changes.values()]}
}
