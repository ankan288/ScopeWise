import { original, expansion, constraint } from './clarifications'
import catalog from './catalog.json'
export const labels = {
  scope: 'Website scope',
  commerce: 'Orders & payments',
  pages: 'Page list',
  deadline: 'Launch date',
  budget: 'Budget',
  acceptance: 'Acceptance criteria',
  content: 'Content owner',
  style: 'Design reference',
}
export type Key = keyof typeof labels
export type Priority = 'high' | 'medium' | 'low'
export type Message = { id: string; text: string }
export type Quote = { source: string; quote: string }
export type Status = 'missing' | 'confirmed' | 'unclear' | 'disputed'
export type Row = {
  field: Key
  priority: Priority
  question: string
  status: Status
  value: string | null
  evidence: Quote[]
}
export type Change = {
  field: Key
  status: 'pending_review' | 'disputed' | 'unclear'
  value: string | null
  evidence: Quote[]
  reason: string
  question?: string | null
}
export type Output = {
  request_id: string
  base_version: number
  changes: Change[]
  warnings: { field: Key; code: string }[]
}
export type Order = {
  change: string
  currency: string
  base: number
  hours: number
  rate: number
  days: number
}
export function quote(o: Order) {
  const extra = o.hours * o.rate
  return (
    o.change.trim() +
    ' — ' +
    o.hours +
    ' h × ' +
    o.currency +
    ' ' +
    o.rate +
    ' = +' +
    extra +
    '; revised total ' +
    o.currency +
    ' ' +
    (o.base + extra) +
    '; +' +
    o.days +
    ' days.'
  )
}
export type SourceNote = {
  source: string
  quote: string
  label: string
  kind: 'Explicit' | 'Excluded' | 'Optional' | 'Conditional' | 'Future scope' | 'Unclear' | 'Disputed'
}

// Only show evidence attached to reviewed decisions and explicitly included
// notes. Never rescan raw messages into a saved or client-facing brief.
export function reviewSections(s: Snapshot) {
  const groups = new Map<string,Set<string>>()
  function add(section:string, quote:Quote) {
    if (!groups.has(section)) groups.set(section,new Set())
    groups.get(section)!.add(quote.source+' · “'+quote.quote+'”')
  }
  for (const row of s.decisions) {
    if (row.status !== 'disputed' && row.status !== 'unclear') continue
    for (const e of row.evidence) {
      if (row.status==='disputed') add('Conflicting requirements',e)
      else if (original.test(e.quote)) add('Original agreement',e)
      else if (expansion.test(e.quote)) add('Requested additions · pending approval',e)
      else if (row.field==='budget' || row.field==='deadline') add('Budget and timeline constraints',e)
      const limit = e.quote.match(constraint)
      if (limit) add('Budget and timeline constraints',{...e,quote:limit[0]})
    }
  }
  const sections = [...groups].map(([name,quotes])=>[name,[...quotes].join('\n')])
  if (s.notes?.length) {
    const notes = new Map<string,string[]>()
    for (const n of s.notes) {
      const label = n.kind === 'Explicit' && expansion.test(n.quote) ? 'Requested additions' : n.kind
      if (!notes.has(label)) notes.set(label,[])
      notes.get(label)!.push(n.label + ' (' + n.source + ') — “' + n.quote + '”')
    }
    sections.push(['Reviewed source notes · separate from agreed scope',
      [...notes].map(([label,items])=>label+' · '+items.join('\n')).join('\n')])
  }
  return sections
}

export type Snapshot = {
  notes?: SourceNote[]
  orders?: Order[]
  messages: Message[]
  decisions: Row[]
  version: number
  blockers: Key[]
  ready: boolean
  approved?: string
  approvedBy?: string
  approvalComment?: string
}
export type ScopeCreepAlert = {
  field: Key
  severity: 'low' | 'medium' | 'high'
  summary: string
  impact: string
  evidence: Quote
}
export type ProjectSummary = {
  id: string
  title: string
  client_name: string
  client_email: string
  score: number
  ready: boolean
  version: number
  approved_version: number | null
  changes_requested?: boolean
  pending_approvals?: number
  updated_at: string
}
export type PendingApproval = {
  expires_at:string
  token: string
  project_id: string
  project_title: string
  client_name: string
  client_email: string
  version: number
  created_at: string
}
export type PortalData = {
  token: string
  project_id: string
  title: string
  version: number
  status: 'pending' | 'approved' | 'changes_requested' | 'superseded'
  client_name?: string
  comment?: string
  created_at: string
  responded_at?: string
  snapshot: Snapshot
}
export type Stage = {
  notes?: SourceNote[]
  omittedScope?: number[]
  reviewed?: Key[]
  messages: Message[]
  rows: Row[]
  suggestions: Change[]
  warnings: Output['warnings']
  scopeCreep?: ScopeCreepAlert[]
  scopeError?: string
  scopeChecking?: boolean
  rulesOnly?: boolean
  notice: string
  checked: boolean
  editOnly: boolean
  analysisFailed?: boolean
}
export const demo = catalog.sample
export const rules = catalog.catalog
export const priorities: Priority[] = ['high', 'medium', 'low']
export const blank = (): Row[] =>
  rules.map((r) => ({
    field: r.field as Key,
    priority: r.minimum_priority as Priority,
    question: r.default_question,
    status: 'missing',
    value: null,
    evidence: [],
  }))
export function openQuestions(rows: Row[]) {
  return rows
    .filter((r) => r.status !== 'confirmed' && !(r.field === 'commerce' && r.status === 'missing' && r.question === 'Not applicable'))
    .sort(
      (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
    )
}
export function questionList(rows: Row[], skip: Key[] = []) {
  const selected = [
    ...new Set(
      openQuestions(rows)
        .filter((r) => !skip.includes(r.field))
        .map((r) => r.question.trim()),
    ),
  ]
  return selected.length
    ? 'Before I estimate the website, could you clarify these points?\n\n' +
        selected.map((s, i) => i + 1 + '. ' + s).join('\n')
    : ''
}
export function merged(...groups: Quote[][]) {
  return groups
    .flat()
    .filter(
      (q, i, all) =>
        all.findIndex((x) => x.source === q.source && x.quote === q.quote) ===
        i,
    )
}
export function evidenceOK(q: Quote, messages: Message[]) {
  return (
    q.quote.trim() !== '' &&
    [...q.quote].length <= 500 &&
    messages.some((m) => m.id === q.source && m.text.includes(q.quote))
  )
}
export function resolve(stage: Stage, row: Row): Stage {
  return {
    ...stage,
    reviewed: [...new Set([...(stage.reviewed ?? []), row.field])],
    rows: stage.rows.map((r) => (r.field === row.field ? row : r)),
    suggestions: stage.suggestions.filter((c) => c.field !== row.field),
    checked: false,
  }
}
export function status(s: Snapshot) {
  return s.approved
    ? 'Approved'
    : s.ready
      ? 'For client review'
      : 'Draft · ' + s.blockers.length + ' open'
}
function shiftedDate(text: string, days: number) {
  // Project dates are plain client text. Only project a single unambiguous date.
  const dates = [...text.matchAll(/\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/gi)]
  if (dates.length !== 1 || !/^(?:launch by |by |launch on |deliver by )?\d{1,2} [a-z]+ \d{4}\.?$/i.test(text.trim())) return ''
  const [, day, month, year] = dates[0]
  const date = new Date(Date.parse(day + ' ' + month + ' ' + year + ' UTC'))
  if (date.getUTCDate() !== Number(day)) return ''
  date.setUTCDate(date.getUTCDate() + days)
  return date.toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'})
}

// Render the same terms on the client page, in individual decisions and in PDFs.
// Keep original decisions and their evidence immutable for version history.
export function reviewTerms(s: Snapshot): Partial<Record<Key, string>> {
  const orders = s.orders || []
  const latest = orders.at(-1)
  if (!latest) return {}
  const original = (key: Key) => s.decisions.find(r => r.field === key && r.status === 'confirmed')?.value || ''
  const terms: Partial<Record<Key, string>> = {
    budget: 'Revised total ' + latest.currency + ' ' + (latest.base + latest.hours * latest.rate) + '.',
  }
  const commerce = orders.filter(o => /\b(?:payments?|pay|checkout|deposits?|ordering|orders?|upi|cart)\b/i.test(o.change))
  const payment = original('commerce')
  if (commerce.length) {
    const paymentsOnly = commerce.length === 1 &&
      /^(?:add|enable|allow|include|accept) (?:online )?payments?[.!]?$/i.test(commerce[0].change.trim()) &&
      /^(?:exclude|no) online ordering (?:and|or) (?:online )?payments?[.!]?$/i.test(payment.trim())
    const changes = commerce.map(o => o.change.trim().replace(/([^.?!])$/, '$1.')).join(' ')
    terms.commerce = [
      payment && 'Original terms — ' + payment,
      paymentsOnly ? 'Change order — Online payments are now included. Online ordering remains excluded.'
        : 'Change order — ' + changes + ' Later changes take priority only where they differ. Other exclusions remain in effect.',
    ].filter(Boolean).join(' ')
  }
  const deadline = original('deadline')
  const days = orders.reduce((sum, order) => sum + order.days, 0)
  if (days) {
    const date = shiftedDate(deadline, days)
    terms.deadline = [
      deadline && 'Original delivery terms — ' + deadline,
      'Added time — ' + days + (days === 1 ? ' day.' : ' days.'),
      date && 'Proposed date using calendar days — ' + date + '.',
      'Please confirm the new delivery date.',
    ].filter(Boolean).join(' ')
  } else if (deadline) {
    terms.deadline = 'Delivery date unchanged. ' + deadline
  }
  return terms
}

export function formatBrief(s: Snapshot, title: string, unverified = false) {
  const values = (...fields: Key[]) =>
    fields
      .map(
        (f) =>
          s.decisions.find((r) => r.field === f && r.status === 'confirmed')
            ?.value,
      )
      .filter(Boolean)
      .join(' ')
  const latestOrder = s.orders?.at(-1)
  const terms = reviewTerms(s)
  const paymentText = terms.commerce || values('commerce')
  const deliveryText = [terms.deadline || values('deadline'), terms.budget || values('budget')].filter(Boolean).join(' ')
  const lines = [
    title +
      ' | Version ' +
      s.version +
      ' | ' +
      (unverified ? 'Unverified draft' : status(s)),
  ]
  const add = (label: string, text: string) =>
    lines.push(label + '\n' + (text || 'Awaiting clarification.'))
  add('Scope', values('scope', 'pages'))
  add('Orders, payments & exclusions', paymentText)
  add('Delivery and budget', deliveryText)
  add('Inputs and design', values('content', 'style'))
  add('Acceptance', values('acceptance'))
  for (const [title,body] of reviewSections(s)) add(title,body)
  const open = openQuestions(s.decisions)
  if (open.length)
    add('Open questions', open.map((r) => '• ' + r.question).join('\n'))
  if (latestOrder)
    add(
      'Change orders · latest terms take precedence',
      quote(latestOrder),
    )
  if (s.approved && !unverified)
    lines.push(
      'External approval recorded ' +
        new Date(s.approved).toLocaleString() +
        '.',
    )
  else if (s.ready && !unverified)
    lines.push(
      'Please confirm whether you approve version ' +
        s.version +
        ' or tell me what needs to change.',
    )
  return lines.join('\n\n')
}
export function nextSample(messages: Message[]) {
  return messages.every((m, i) => demo[i]?.text === m.text)
    ? demo[messages.length]?.text
    : undefined
}
const weights: Record<Priority, number> = { high: 3, medium: 2, low: 1 }
export function readinessScore(rows: Row[]) {
  const total = rows.reduce((n, r) => n + weights[r.priority], 0)
  let earned = 0
  let disputed = 0
  for (const r of rows) {
    const w = weights[r.priority]
    if (r.status === 'confirmed') earned += w
    else if (r.status === 'unclear') earned += 0.25 * w
    else if (r.status === 'disputed') disputed += 1
  }
  const raw = total ? Math.round((earned / total) * 100) : 0
  const score = Math.max(0, Math.min(100, raw - disputed * 15))
  return {
    score,
    confirmed: rows.filter((r) => r.status === 'confirmed').length,
    unclear: rows.filter((r) => r.status === 'unclear').length,
    missing: rows.filter((r) => r.status === 'missing').length,
    disputed,
  }
}
export function compareSnapshots(base: Snapshot, target: Snapshot) {
  const baseScore = readinessScore(base.decisions).score
  const targetScore = readinessScore(target.decisions).score
  const diffs = rules.map((r) => {
    const key = r.field as Key
    const oldRow = base.decisions.find((d) => d.field === key)!
    const newRow = target.decisions.find((d) => d.field === key)!
    const changed =
      oldRow.status !== newRow.status ||
      oldRow.value !== newRow.value ||
      oldRow.question !== newRow.question ||
      oldRow.priority !== newRow.priority ||
      JSON.stringify(oldRow.evidence) !== JSON.stringify(newRow.evidence)
    return {
      field: key,
      label: labels[key],
      oldRow,
      newRow,
      changed,
    }
  })
  return {
    scoreDelta: targetScore - baseScore,
    blockerDelta: target.blockers.length - base.blockers.length,
    newMessages: target.messages.slice(base.messages.length),
    diffs,
  }
}

export function portalLink(page: string, token: string) {
  const url = new URL(page)
  url.search = ''
  url.hash = ''
  url.searchParams.set('portal', token)
  return url.toString()
}

export function localLink(page: string) {
  return ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0'].includes(
    new URL(page).hostname,
  )
}
