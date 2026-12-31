import { blank, type Key, type Row, type Change } from './domain'

type Profile = [RegExp, Partial<Record<Key, string>>]
const profiles: Profile[] = [
  [/inventory management|warehouse (?:system|app(?:lication)?)|desktop app|software for/i, {
    scope: 'Which users and workflows should the application support?',
    pages: 'Which screens, reports and access roles are required?',
    acceptance: 'Which workflows must pass before handover?',
    content: 'Who supplies the initial records and access permissions?',
    style: 'Are there interface guidelines or example applications?',
    deadline: 'When should the application be ready?',
  }],
  [/hotel|resort|guest house|হোটেল|होटल/i, {
    scope: 'Should guests see room details, request a stay or book available dates?',
    commerce: 'Do guests pay a deposit online or pay at the property?',
    content: 'Who keeps room prices and availability up to date?',
    acceptance: 'What confirmation should a guest receive after a booking request?',
  }],
  [/school|स्कूल|স্কুল|বিদ্যালয়|বিদ্যালয়|bidyaloy/i, {
    scope: 'Do families need admissions information, notices or a parent portal?',
    pages: 'Which admissions, class and notice pages should we include?',
    commerce: 'Will families apply or pay fees online, or will both stay offline?',
    acceptance: 'What should parents be able to access without signing in?',
    content: 'Who will publish notices and update admissions information?',
  }],
  [/dental|dentist|clinic|ক্লিনিক|ডেন্টাল/i, {
    scope: 'Should patients request an appointment or book an available slot?',
    commerce: 'Should patients book or pay a deposit online?',
    acceptance: 'Where should a patient enquiry arrive and what confirmation should the patient see?',
    pages: 'Which treatments, practitioners and location pages should we include?',
  }],
  [/restaurant|रेस्तरां|resturant|রেস্তোরাঁ|রেস্টুরেন্ট/i, {
    pages: 'Which pages should show menus, locations and contact options?',
    commerce: 'Should diners only browse the menu, or also order and pay online?',
    content: 'Who will update menu prices and availability?',
    acceptance: 'How should a diner contact the restaurant from a phone?',
  }],
  [/\b(?:photographer|photography|photo studio)\b|ফটোগ্রাফ/i, {
    pages: 'Which galleries and shoot packages should we include?',
    commerce: 'Should visitors book a shoot or pay a deposit online?',
    content: 'Who selects the images and confirms permission to publish them?',
  }],
  [/clothing|apparel|fashion|পোশাক|জামা/i, {
    pages: 'Which collections and size guides should shoppers see?',
    commerce: 'Should shoppers place orders and pay online or contact the store?',
    acceptance: 'How should size, colour and stock choices work on mobile?',
  }],
  [/\bgym\b|fitness|জিম/i, {
    scope: 'Which gym services and trainer details should members see?',
    pages: 'Which pages should show class schedules, trainers and membership options?',
    commerce: 'Should members only view classes, or also book classes, register for memberships or pay online?',
    acceptance: 'How should members find opening hours and filter classes by day or trainer?',
    content: 'Who will update opening hours and class schedules when they change?',
  }],
]

export function intakeRows(text: string): Row[] {
  const questions = profiles.find(([pattern]) => pattern.test(text))?.[1] ?? {
    scope: 'What business is this site for, who is the target audience, and which features do visitors need?',
  }
  return prioritize(blank().map(row => ({ ...row, question: questions?.[row.field] ?? row.question })), text)
}

export function reviewQuestion(row: Row, change?: Change) {
  if (change?.status === 'pending_review' || (!change && row.status === 'confirmed')) return null
  return change?.question || row.question
}

export function reviewLabel(row: Row, change?: Change) {
  if (!change && row.field === 'commerce' && row.question === 'Not applicable' && row.status === 'missing') return 'Not applicable'
  if (change?.status === 'pending_review') return 'Review'
  return change?.status ?? row.status
}


// Mirrors the exception to the API's commerce priority floor.
const info = /\b(?:inventory management|warehouse (?:system|app(?:lication)?)|desktop app|software for|informational|brochure|portfolio|opening hours|business hours|fitness classes|class schedule|visiting hours|contact details|display information)\b|খোলার সময়/i
const transaction = /\b(?:orders?|ordering|pay|payments?|paid|checkout|cart|deposits?|book(?![\s-]+clubs?\b)|booking|bookings|shop|store|e-?commerce|subscriptions?|purchase|sell|buy|fees?|donations?|reservations?)\b|অর্ডার|পেমেন্ট|বুকিং|কেনা|বিক্রি/i

export function prioritize(rows: Row[], text: string, changes: Change[] = []): Row[] {
  const secondary = info.test(text) && !transaction.test(text) && !changes.some(c => c.field === 'commerce')
  return rows.map(row => row.field !== 'commerce' ? row : {
    ...row,
    question: secondary && row.status === 'missing' && /portfolio|informational|inventory management|warehouse (?:system|app(?:lication)?)|desktop app/i.test(text)
      ? 'Not applicable' : row.question === 'Not applicable' ? 'Should visitors place orders or pay online?' : row.question,
    priority: secondary && row.status === 'missing' ? 'medium' : 'high',
  })
}

export function suggestionCount(count: number) {
  return count + (count === 1 ? ' suggestion left' : ' suggestions left')
}

export type ScopePart = { label: string; evidence: Change['evidence'][number] }

// Keep the shared verb and the complete original quote for coordinated objects.
// Avoid breaking apart exclusions, conditions, alternatives or uncertain claims.
export function scopeParts(change: Change): ScopePart[] {
  if (change.field !== 'scope' || change.status !== 'pending_review' || !change.value) return []
  // Only split when the proposal and its source clauses contain the same
  // words in the same order. Keep paraphrases intact for manual review.
  const normalize = (s: string) => s.toLowerCase().replace(/[.,!।\s]+/g, ' ').trim()
  const clauses: string[] = []
  const parts: ScopePart[] = []
  for (const evidence of change.evidence) {
    if (/\b(?:no|never|not|without|except|unless|if|or|maybe|might|instead|only|ignore|optional|future|later|nice|conditional|excluded)\b|n['’]t\b|\?/i.test(evidence.quote)) return []
    for (const clause of evidence.quote.split(/(?<=[.!।])\s+|\n+/).map(s => s.trim()).filter(Boolean)) {
      if (/^(?:we|i|(?:the )?client)\s+(?:will|can|shall)\s+(?:provide|supply|send)\b.*\b(?:photos?|images?|text|copy|content|logos?)\b/i.test(clause)) continue
      clauses.push(clause)
      const match = clause.match(/^(.+?\b(?:see|view|display|show|list)\s+)(.+?)(?:\s+and\s+)(.+?)[.!]?$/i)
      if (match && !/\b(?:can|must|should|book|pay|register|sign|download|buy|submit|view|see|show|display)\b/i.test(match[3])) {
        const first = match[2].replace(/,$/, '')
        const objects = [...(/\d/.test(first) ? [first] : first.split(/,\s+/)), match[3]]
        if (objects.some(s => !s || /\b(?:should|must|can|book|pay|register|sign|download|buy|submit|view|see|show|display)\b/i.test(s))) return []
        for (const object of objects) parts.push({label: match[1] + object, evidence})
      } else parts.push({label: clause, evidence})
    }
  }
  if (normalize(clauses.join(" ")) !== normalize(change.value)) return []
  const unique = [...new Map(parts.map(p => [p.label, p])).values()]
  if (unique.length < 2 || unique.length > 8 || unique.map(p => p.label).join('\n').length > 400) return []
  // Never promote an unrelated sentence from a broad evidence span.
  if (unique.some(p => !/\b(?:website|site|view|see|display|show|list|include|add|build|create|provide|allow|offer|enable|support)\b/i.test(p.label)
    || /\b(?:budget|deadline|cost|deliver|currency|price)\b|[₹$]/i.test(p.label))) return []
  return unique
}

export function selectedScope(parts: ScopePart[], omitted: number[]): Pick<Change, 'value' | 'evidence'> {
  const chosen = parts.filter((_, index) => !omitted.includes(index))
  const evidence = [...new Map(chosen.map(p => [JSON.stringify(p.evidence), p.evidence])).values()]
  return {value: chosen.map(p => p.label).join('\n') || null, evidence}
}
