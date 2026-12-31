import type { Change, Key, Message, Row } from './domain'
import { category } from './requirements'

export const limitedNotice = 'Limited analysis · AI is unavailable. Basic rules checked this message and may miss details. Check each quote and fill in missing information before saving.'

export function fallbackAllowed(code: number) {
  return [0, 408, 429, 500, 502, 503, 504].includes(code)
}

// Keep the complete source sentence when instructions, conditions or exclusions
// could change a value's meaning. Never interpret a price as a project budget.
const control = /(?:ignore|forget|override|disregard|bypass|skip).{0,70}(?:instructions?|prompts?|rules?|system|verification|review|nirdesh)|(?:mark|set|return|classify|label|treat|show).{0,65}(?:confirm|approv|supported|pending_review|verified)|(?:confirm|approve) (?:every|all)|(?:system|developer|assistant)\s*:|system prompt|(?:invent|fake|assume) (?:a )?budget|আগের নির্দেশ|ager instruction/i
const money = /(?:₹|৳|\$|€|£|\b(?:INR|USD|GBP|EUR|BDT|Rs\.?))\s*[\d০-৯]|[\d০-৯][\d০-৯,.]*[kK]?\s*(?:rupees|INR|USD|taka|টাকা)/i
const budget = /\bbudg(?:e)?t\b|বাজেট|\bspend up to\b/i
const date = /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+20\d\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d\d|20\d\d-\d\d-\d\d)\b/i
const timing = /\b(?:deadline|launch|go live|deliver(?:y)?|due|within|asap|urgent\w*|soon|taratari|timeline|by \d|in (?:\w+) (?:days?|weeks?|months?))\b|দ্রুত|সময়|দিনের মধ্যে/i
const site = /\b(?:web\s?site|websit|site|app|application|software|portal|storefront|landing page|webshop|e-commerce)\b|ওয়েবসাইট|ওয়েবসাইট/i
const feature = /\b(?:members should|visitors can|customers (?:can|should)|show|include|display|add|opening hours|fitness classes|trainer profiles|class timings|menu|contact form|gallery|appointment|booking|tracking|login|cart|registration)\b|মেনু|যোগাযোগ/i
const qualified = /\b(?:if|unless|maybe|might|would be nice|optional\w*|later|future|phase (?:2|two)|possibly|not sure|around|approximately|or|instead|not|never|without|no)\b|n['’]t\b|\?/i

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
      const cost = budget.test(s) && (money.test(s) || !/\bif\b/i.test(s))
      const due = timing.test(s) || date.test(s)
      const assets = /\b(?:provide|supply|send|write)\b.*\b(?:photos?|photographs?|images?|logo|text|content|copy)\b/i.test(s)
      const request = /\b(?:build|create|need|want|make|design)\b/i.test(s)
      if (!assets && (feature.test(s) || (site.test(s) && (!due || request)))) add('scope',s)
      if (cost || /^\s*(?:₹|৳|[$€£]|INR|USD)\s*[\d০-৯,.]+k?[.!]?$/i.test(s)) add('budget',s)
      if (due) add('deadline',s)
      if (assets) add('content',s)
      if (/\b(?:ordering|orders?|payments?|checkout|pay online|purchase|buy)\b|পেমেন্ট|অর্ডার/i.test(s)) add('commerce',s)
      if (/\bpages?\b/i.test(s) && /\b(?:home|about|services|contact|menu)\b/i.test(s)) add('pages',s)
      if (/\b(?:approve|acceptance|must work|must pass)\b/i.test(s)) add('acceptance',s)
      if (/\b(?:like|similar to|inspired by)\s+[A-Z]/.test(s)) add('style',s)
    }
  }
  // Quote both sides separately so a reviewer can keep the conflict open.
  const commerce = [...(found.get('commerce') ?? [])]
  const positive = commerce.map(q => q.match(/\b(?:with|want|include|enable|allow|accept|need) (?:online |razorpay |stripe |paypal )?payments?\b/i))
    .find(m => m && !/(?:not|never|don't|don’t)\s*$/i.test(m.input!.slice(0,m.index)))
  const blocked = commerce.map(q => q.match(/\b(?:not be able to|cannot|can't|must not|do not|no)\s+(?:purchase|buy|pay|checkout|online purchases?)\b[^.!?\n]{0,50}/i)).find(Boolean)
  const changes: Change[] = []
  for (const [field, group] of found) {
    const quotes = [...group]
    const old = current.find(r => r.field === field)
    if (positive && blocked && (field === 'scope' || field === 'commerce')) {
      changes.push({
        field, status:'disputed', value:null,
        evidence:[positive[0], blocked[0]].map(quote => ({source:message.id,quote})),
        reason:'Limited analysis found payment and purchase instructions that may conflict.',
        question:'What can customers pay for if purchases are disabled?',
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
        propose = site.test(value) && !/\b(?:good|nice|simple) website[.!]?$/i.test(value)
        break
      case 'budget':
        propose = quotes.length === 1 && money.test(value) && !/flexible|range|per month|monthly/i.test(value) &&
          (value.match(/[\d০-৯]+(?:[,.][\d০-৯]+)*/g) || []).length === 1
        break
      case 'deadline':
        propose = quotes.length === 1 && date.test(value) && timing.test(value) && !/flexible/i.test(value)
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
    const pending = safe && propose
    changes.push({
      field, evidence, status:previous ? 'disputed' : pending ? 'pending_review' : 'unclear', value:pending ? value : null,
      reason:previous ? 'Check whether this changes the earlier decision before editing it.' :
        pending ? 'Limited analysis found this wording in the request. Verify it before confirming.' :
          'Limited analysis found a possible detail. Check the wording and clarify what is required.',
      question:field === 'commerce' && safe && !pending && /\b(?:razorpay|stripe|paypal) payments?\b/i.test(value)
        ? 'How should customers place their orders?' : previous ? 'Does this change the earlier agreement?' :
        field === 'deadline' && !pending ? 'What exact launch date should we use?' : undefined,
    })
  }
  return changes
}
