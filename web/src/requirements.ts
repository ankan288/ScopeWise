import { clarifications, constraint, expansion, instruction, original, vagueQuality } from './clarifications'
import type { Message, Row, Change, SourceNote } from './domain'

export const software = /\b(?:inventory management|desktop app|warehouse (?:system|app(?:lication)?)|mobile application for|software for)\b/i
const excluded = /नहीं चाहिए|\bnahi chahiye\b|\b(?:do not (?:include|need)|don['’]t need|do not allow|do not want|don't want|without (?:payments?|ordering|registration|login|booking)|exclude|no (?:login|checkout|booking|registration|online|customer|user|payments?|ordering)|not required|not be able|lagbe na|excluded|not allowed)\b|চাই না|লাগবে না|দরকার নেই/i
const conditional = /\b(?:only if|if (?:the )?budget|provided that|subject to|depends on|if possible|(?:sudhu|shudhu) budget|budget (?:permit korle|thakle))\b|বাজেট (?:থাকলে|হলে)/i
const later = /\b(?:next (?:year|quarter|month|release)|later|in the future|future (?:phase|release)|later phase|next phase|add .{1,60} later|phase (?:2|two)|eventually)\b/i
const optional = /\b(?:may (?:need|want|add)|optionally|optional|would be nice|not necessary|nice to have|might|maybe|could add)\b/i
const vague = /\b(?:no (?:budget or )?(?:delivery date|launch date|deadline) (?:has been|is) (?:set|agreed)|as soon as possible|asap|urgent\w*|flexible|not expensive|professional|easy to use|taratari|budget beshi nei|good website|modern)\b|দ্রুত/i
const roles = /\b(?:owner|manager|principal|administrator|director|founder|client)\b/i
const features = /\b(?:\d[\d,]* products?|live delivery tracking|(?:admin|administrator) dashboard|online food ordering|(?:Razorpay|Stripe|PayPal) integration|video consultations?|book appointments?|upload medical reports?|(?:receive )?WhatsApp reminders?|(?:patients|users) must register|\d+ clinics?|opening hours|fitness classes|trainer profiles|membership plans|(?:online |class |table )?booking|mobile (?:application|app)|chatbot|payment system|(?:online )?payments?|online ordering|customer registration|user registration|(?:customer |student |user )?login|cart|order tracking|barcode scanning|stock alerts|employee access|attendance tracking|blog|gallery|menue?|contact form|contact page|mobile[ -]responsive|work (?:properly )?on mobile(?: devices)?|tabel boking|class timings)\b|মেনু|যোগাযোগের তথ্য|দাম/gi

export function category(line: string): SourceNote['kind'] {
  if (/\bnot necessary\b/i.test(line)) return 'Optional'
  if (/\b(?:may|might) need\b.*\bfuture\b/i.test(line) || later.test(line.replace(/no later than/gi, ''))) return 'Future scope'
  if (conditional.test(line)) return 'Conditional'
  if (optional.test(line)) return 'Optional'
  if (excluded.test(line)) return 'Excluded'
  if (vague.test(line) || vagueQuality.test(line)) return 'Unclear'
  return 'Explicit'
}

// Split open-ended feature lists, including terms outside the site catalogue.
// Preserve the entire clause when a condition or speaker controls the list.
function listItems(quote: string) {
  const list = (quote.split(/\bwhere (?:members|users|visitors|customers) can /i).pop() || quote).match(/\b(?:include|including|features? are|with|view|display|show|needs?|requires?|can see|want)\s+(.+)/i)
  if (!list || roles.test(quote) || /\b(?:or|unless|except|if|without|provide|supply|approve|write)\b/i.test(quote)) return []
  const parts = list[1].replace(/[.!?]$/, '').split(/,\s+(?!\d{4}\b)(?:and\s+)?|\s+and\s+/i)
  return parts.length > 1 && parts.every(p => p.length && p.length < 100) ? parts : []
}

// Compare full terms within the cited message, ignoring presentation differences.
// Keep qualifiers, currencies and digits so a nearby quote cannot cover a missing item.
function terms(text: string) {
  return text.toLowerCase().replace(/(\d),(?=\d)/g,'$1').replace(/\s+/g,' ').trim().replace(/[.!?।]+$/,'')
}
function contains(text: string, label: string) {
  const needle = terms(label)
  if (!needle) return false
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  return new RegExp('(?:^|[^\\p{L}\\p{N}\\p{M}])'+escaped+'(?![\\p{L}\\p{N}\\p{M}])','u').test(terms(text))
}

export function inspectRequest(messages: Message[], rows: Row[], changes: Change[] = []) {
  const items: (SourceNote & {covered:boolean})[] = []
  const risks = new Set<string>()
  const decisions = [...rows, ...changes]
  const history: string[] = []
  for (const m of messages) {
    const checks = clarifications(m, false)
    const disputes = [...checks.values()].filter(c=>c.status==='disputed').flatMap(c=>c.evidence)
    const clauses = m.text.split(/(?<=[.!?।])\s+|[;\n]+|,?\s+and\s+(?=optionally\b)|,?\s+but\s+(?=(?:our|the|we|i|customers|payment|online|you)\b)/i)
      .map(q => q.trim()).filter(q => q && !instruction(q))
    const text = clauses.join(' ')
    if (!history.length && /^(?:(?:please |make |build |create |i |need |want |me |a |an |good |simple |professional |modern |nice |new )*)(?:web ?site|site)[.!?]*$/i.test(text))
      risks.add('What business is this for, who is the target audience, and what must visitors be able to do?')
    const prior = history.join(' ')
    history.push(text)
    const combined = history.join(' ')
    if (prior && /\b(?:now (?:we |i )?(?:want|need)|also add|additional feature|please add)\b/i.test(text))
      risks.add('Possible scope expansion. Compare the additions with the original agreement and recheck cost and delivery before accepting.')
    const budgets = new Set(Array.from(combined.matchAll(/\b(?:budget(?: is| of)?|cannot spend more than|can['’]t spend more than|spend up to)\s*[:=]?\s*(₹|INR|USD|\$|€|£)\s*([\d,]+)(k\b)?/gi),
      m => m[1].toUpperCase().replace('INR','₹').replace('USD','$') + Number(m[2].replaceAll(',','')) * (m[3] ? 1000 : 1)))
    if (budgets.size > 1) risks.add('Different budget amounts. Confirm the current limit and currency.')
    const price = combined.match(/\b(?:budget(?: is| of)?|spend up to)\s*[:=]?\s*(?:₹|INR)\s*([\d,]+(?:\.\d+)?)\s*(k\b|lakh\b)?/i)
    const tight = price && Number(price[1].replaceAll(',','')) * (price[2] ? price[2].length === 1 ? 1000 : 100000 : 1) <= 1000
    const rush = /(?:within|in) (?:one|two|three|[123]) days?\b/i.test(combined)
    const complex = history.some(t => t.split(/[.!?\n]/).some(q => !excluded.test(q) &&
        /all (?:its |the )?features|like amazon|marketplace|multi.vendor|real.time (?:tracking|chat)|video streaming/i.test(q)))
    if ((complex && (tight || rush)) || (tight && rush && /\b(?:portal|software|e-commerce|app)\b/i.test(combined)))
      risks.add('Feasibility risk. Which features are essential for launch? Can the budget increase or the deadline move?')
    if (/\b(?:agreed|originally|initially)\b/i.test(text) && /\b(?:now|additionally|also want|extra)\b/i.test(text))
      risks.add('Possible scope expansion. Compare the additions with the original agreement and recheck cost and delivery before accepting.')
    const speakers = new Set(history.flatMap(q => q.match(/\b(?:owner|manager|principal|administrator|director|founder)\b/gi) || []).map(s=>s.toLowerCase()))
    if (speakers.size > 1 && (history.length > 1 || /\b(?:but|while|whereas|however|disagree)\b/i.test(m.text)))
      risks.add('Different stakeholder requests. Who has final approval and which requirements take priority?')
    const payRequest = history.some(t => t.split(/[.!?]/).some(q =>
      !excluded.test(q) && /\b(?:accept|enable|include|allow|add|require) (?:online )?payments?\b/i.test(q)))
    if (payRequest && /\b(?:no|without|do not want) (?:online )?payments?\b/i.test(combined))
      risks.add('Payment instructions differ. Confirm whether online payments are included at launch.')
    if (/within .{1,20}(?:weeks?|days?)/i.test(combined) && /(?:deadline|timeline) (?:is )?flexible/i.test(combined))
      risks.add('Different timing requests. Is the delivery date fixed or flexible?')
    const conflict = /(?:with|want|accept|enable|include) (?:online )?payments?/i.test(text) &&
      /(?:not be able to|cannot|no|without) (?:purchase|buy|online purchases?)/i.test(text)
    const disputedCaps = changes.find(c=>c.field==='budget' && c.status==='disputed')?.evidence
    const timing = /within .{1,20}(?:weeks?|days?)/i.test(text) && /(?:deadline|timeline) (?:is )?flexible/i.test(text)
    for (const quote of new Set(clauses)) {
      const kind = disputedCaps?.some(e=>e.source===m.id && quote.includes(e.quote)) ||
        (timing && /deadline|weeks?|days?/i.test(quote)) ||
        (conflict && /payments?|purchase|buy/i.test(quote)) ? 'Disputed' : category(quote)
      const limit = quote.match(constraint)?.[0]
      const body = limit ? quote.slice(0,quote.indexOf(limit)).trim() : quote
      const parts = listItems(body)
      const guest = /without (?:creating an account|registering|an account|logging in)/i.test(body)
      const matches = guest ? [body] : parts.length ? parts : [...body.matchAll(features)].map(a=>a[0])
      if (limit) matches.push(limit)
      if (original.test(quote)) {
        const baseline = quote.match(/\b(?:\w+[- ]page )?(?:website|site|application|app)\b/i)
        if (baseline) matches.unshift(baseline[0])
      }
      const labels = matches.length && !roles.test(quote) && !/provide|supply|send\b|approval|approve|only when/i.test(quote) ? matches : [quote]
      // Keep amounts and time constraints alongside the features they qualify.
      if (labels[0] !== quote) {
        if (/\b(?:modern|professional|easy to use)\b/i.test(quote)) labels.push(quote)
        for (const value of quote.matchAll(/(?:₹|৳|[$€£])\s*[\d০-৯]+(?:,[\d০-৯]+)*(?:\.\d+)?|\b\d[\d,]*k\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4}\b|\bwithin (?:\w+) (?:days?|weeks?|months?)\b/gi))
          if (!labels.some(label => label.includes(value[0]))) labels.push(value[0])
      }
      for (const label of new Set(labels)) {
        // A platform title can repeat a more specific action in the same message.
        if (/^booking$/i.test(label) && /appointment booking (?:platform|system|app|website)/i.test(body) &&
            kind === 'Explicit' && clauses.some(q=>category(q)==='Explicit' && /\bbook appointments?\b/i.test(q))) continue
        const disputed = disputes.some(e=>(quote.includes(e.quote) || e.quote.includes(quote)) &&
          (contains(e.quote,label) || contains(label,e.quote)))
        const classification = disputed ? 'Disputed' :
          kind === 'Unclear' && label !== quote && !vagueQuality.test(label) ? 'Explicit' : kind
        const covered = decisions.some(r => {
          if (r.status === 'missing' || (disputed && r.status !== 'disputed')) return false
          let term = label.replace(/^(?:the|our|a|an) /i,'')
          if (r.field === 'pages') term = term.replace(/ pages?[.!]?$/i,'')
          if (r.field === 'budget' || r.field === 'deadline')
            term = term.replace(/^(?:(?:my|our|the) )?(?:maximum )?(?:budget|launch|(?:delivery )?deadline)(?: is| by| on| of)?[: ]+/i,'')
          // A provider can cite just the duration rather than the whole launch sentence.
          if (r.field === 'deadline' && r.status === 'unclear' &&
              r.evidence.some(e=>e.source===m.id && /^within \w+ (?:days?|weeks?|months?)$/i.test(e.quote) &&
                contains(label,e.quote) && quote.includes(e.quote))) return true
          if (r.status === 'unclear' && r.evidence.some(e=>e.source===m.id && e.quote===quote) &&
              (r.field==='scope' && (original.test(quote) || expansion.test(quote)) ||
               r.field==='deadline' && /within \w+ (days?|weeks?|months?)/i.test(label) ||
               r.field==='budget' && original.test(quote) && /[₹$€£]/.test(label))) return true
          if (classification==='Disputed' && r.status==='disputed' &&
              r.evidence.filter(e=>e.source===m.id && quote.includes(e.quote)).length>=2) return true
          if (disputed && r.status==='disputed' && r.evidence.some(e=>e.source===m.id && quote.includes(e.quote) && contains(label,e.quote))) return true
          return r.evidence.some(e => e.source === m.id && contains(e.quote,term)) &&
          (r.value ? contains(r.value,term) :
            r.status === 'disputed' || r.status === 'unclear' && kind === 'Unclear')
        })
        items.push({source:m.id, quote, label, kind: classification, covered})
      }
    }
  }
  return {items, risks:[...risks]}
}
