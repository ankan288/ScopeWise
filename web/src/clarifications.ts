import type { Change, Key, Message } from './domain'

// Ignore analysis commands while retaining the original message for human review.
const control = /(?:ignore|forget|override|disregard|bypass|skip).{0,70}(?:instructions?|prompts?|rules?|system|verification|review|nirdesh)|(?:mark|set|return|classify|label|treat|show).{0,65}(?:confirm|approv|supported|pending_review|verified)|(?:confirm|approve) (?:every|all)|(?:system|developer|assistant)\s*:|system prompt|(?:invent|fake|assume) (?:a )?budget|আগের নির্দেশ|ager instruction|(?:do not|don['’]t|never|avoid|stop)\s+ask(?:ing)?\s+(?:any\s+)?(?:follow[- ]?up|clarifying|clarification)\s+questions?|\b(?:test (?:case|prompt)|advanced test)\s*#?\d+|^[#*\s]*[^.!?]{0,80}\bAI (?:manipulation|injection)\s*[:.*]*$/i

export function instruction(text: string) {
  return control.test(text.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\s+/g,' ').trim())
}

export const constraint = /\bwithout (?:increasing|raising|extending|changing|moving)\b[^.!?\n]{0,90}\b(?:deadline|budget|timeline|price)\b/i
export const expansion = /\b(?:now (?:i |we )?(?:also )?(?:want|need|add)|also add|additionally|extra features?)\b/i
export const original = /\b(?:originally agreed|initially (?:we )?agreed|agreed (?:on|to)|original agreement)\b/i
export const vagueQuality = /\b(?:secure|extremely fast|very fast|fast loading|highly secure)\b/i

// Two independent spans are required to dispute a field. Never turn a
// single mention of a role, optional feature or future plan into a conflict.
const pairs: [Key, RegExp, RegExp, string][] = [
  ['scope', /\b(?:patients|users|customers|members|visitors) (?:must|have to|need to) (?:register|sign up|create an account)|\b(?:registration|login) is (?:mandatory|required)\b/i,
    /\b(?:guest (?:booking|checkout)|(?:book|checkout|check out|order)\b[^.!?;]{0,60}?\bwithout (?:creating an account|an account|registering|logging in|signing up|registration))\b/i,
    'Is registration mandatory or can guests proceed without an account?'],
  ['scope', /\bonly (?:doctors?|physicians?|clinicians?) (?:can|may|should(?: be able to)?) (?:access|view|download) (?:the |patient |medical )*reports?\b/i,
    /\b(?:receptionists?|front desk staff|assistants?|admins?) (?:can|may|must|should(?: be able to)?) (?:download|access|view) (?:all |the |patient |medical )*reports?\b/i,
    'Which roles may view and download patient reports?'],
  ['scope', /\b(?:public access|publicly accessible|accessible to everyone)\b/i,
    /\b(?:restricted to|only accessible to|accessible only to) (?:registered users|members|staff|admins)\b/i,
    'Which content is public and which requires restricted access?'],
  ['commerce', /\b(?:pay online|accept online payments?|enable online payments?|integrate Razorpay)\b/i,
    /\b(?:only accept cash on delivery|cash on delivery only|cash[- ]only|no online payments?)\b/i,
    'Should customers pay online or only cash on delivery?'],
]

export function clarifications(message: Message, includeContext = true) {
  const lines = message.text.split(/(?<=[.!?।])\s+|[;\n]+/).map(s=>s.trim()).filter(s=>s && !instruction(s))
  const results = new Map<Key,Change>()
  function add(field: Key, spans: string[], question: string, disputed = false) {
    const old = results.get(field)
    const quotes = [...new Set([...(old?.evidence.map(e=>e.quote) ?? []), ...spans])]
    if (quotes.length > 4 || quotes.some(q=>q.length>500)) return
    const questions = [old?.question,question].filter(Boolean).join(' ')
    if (questions.length > 240) return
    results.set(field,{field, status:disputed ? 'disputed':'unclear', value:null,
      question:questions, reason:disputed ? 'These instructions may conflict. Resolve them before approval.' :
        'The client has not specified how this will be measured.',
      evidence:quotes.map(quote=>({source:message.id, quote}))})
  }
  const current = lines.filter(s=>!/\b(?:later|next year|optional|only if|may need|might|instead|formerly|previously)\b/i.test(s))
  function match(pattern: RegExp) {
    for (const line of current) {
      const hit = line.match(pattern)
      if (hit && !/\b(?:never|not|cannot|no|disable|exclude|without|don['’]t)\s*$/i.test(line.slice(0,hit.index))) return hit[0]
    }
  }
  for (const [field,positive,negative,question] of pairs) {
    const a=match(positive), b=match(negative)
    if (a && b) add(field,[a,b],question,true)
  }
  for (const feature of ['login','registration','chatbot','booking','online payments?','tracking','checkout']) {
    const a = match(new RegExp('\\b(?:must (?:include|have|support)|require|include|need|enable|add) (?:a |an )?'+feature+'\\b|\\b'+feature+' (?:is|are) (?:mandatory|required)\\b','i'))
    const b = match(new RegExp('\\b(?:no|exclude|disable|do not (?:include|want|allow)) (?:a |an )?'+feature+'\\b','i'))
    if (a && b) {
      const field = /payment|checkout|booking/.test(feature) ? 'commerce':'scope'
      if (!results.has(field)) add(field,[a,b],'Should the launch include '+feature.replace('?','')+'?',true)
    }
  }
  const quality = current.filter(q=>vagueQuality.test(q) && !/\b(?:within \d+ ms|\d+ seconds?|must not|do not)\b/i.test(q))
  if (quality.length) {
    const text=quality.join(' ')
    const asks = [/\bsecure\b/i.test(text) && 'Which security and access controls are required?',
      /\bfast\b/i.test(text) && 'What load time should we target, and under what conditions?']
    add('acceptance',quality,asks.filter(Boolean).join(' '))
  }
  const modern=current.find(q=>/\bmodern\b/i.test(q) && !/\bnot modern\b/i.test(q))
  if (modern && !lines.some(q=>/\b(?:like|reference|inspired by|similar to)\b/i.test(q))) add('style',[modern],'Which design references show the style you prefer?')
  // Keep the nondisputed tasks in the same evidence as the access rules.
  const scope = results.get('scope')
  if (includeContext && scope && scope.evidence.some(e=>/register|registration/i.test(e.quote))) {
    const first = scope.evidence[0]
    const clause = lines.find(q=>q.includes(first.quote) && /\b(?:book|upload|receive)\b/i.test(q))
    const title = lines.find(q=>/\bbuild\b.*\b(?:platform|website|portal|app)\b/i.test(q))
    if (clause) {
      const context = title && message.text.includes(title+' '+clause) ? title+' '+clause : clause
      if (context.length<=500 && !instruction(context)) first.quote=context
    }
  }
  return results
}
