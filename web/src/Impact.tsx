import { useState } from 'react'
import { request, jobTimeout } from './api'
import { formatBrief, quote, type Snapshot, type Order } from './domain'
export default function Impact({
  snapshot: s,
  owner,
  title,
  busy,
  publish,
}: {
  owner: string
  snapshot: Snapshot
  title: string
  busy: boolean
  publish: (o: Order) => void
}) {
  const last = s.orders?.at(-1)
  const [o, set] = useState<Order>({
    change: '',
    currency: last?.currency || 'INR',
    base: last ? last.base + last.rate * last.hours : 0,
    rate: last?.rate || 0,
    hours: 0,
    days: 0,
  })
  const [tone, T] = useState('Professional'),
    [language, L] = useState('English'),
    [result, R] = useState(''),
    [pending, P] = useState(false)
  const valid =
    o.change.trim() &&
    [o.base, o.rate, o.hours, o.days].every(
      (v, i) =>
        Number.isInteger(v) && v >= 0 && v <= [1e9, 1e6, 10000, 3650][i],
    )
  const brief = formatBrief(s, title)
  const reply =
    (tone === 'Firm'
      ? 'Work will wait for written approval.'
      : tone === 'Friendly'
        ? 'Thanks for the idea! Here’s what it would take.'
        : 'Please review the proposed adjustment.') +
    ' ' +
    quote(o) +
    ' Please confirm the revised scope and schedule.'
  async function advise() {
    P(true)
    try {
      const a = await request('/v1/impact', AbortSignal.timeout(jobTimeout), {
        ...o,
        tone,
        language,
        brief,
      }, 'POST', owner)
      R(
        [
          'AI estimate · ' + a.suggested_hours + ' h. Verify before quoting.',
          ...a.risks,
          a.reply,
        ].join('\n'),
      )
    } catch {
      R('AI unavailable. Review the local draft below.')
    } finally {
      P(false)
    }
  }
  const [kind, K] = useState('Proposal')
  const docs: Record<string, string> = {
    Proposal: 'Proposed deliverables and commercial terms',
    'Statement of work':
      'Work covered by the following requirements and acceptance criteria',
    'Milestone plan':
      '1. Confirm inputs and design\n2. Deliver agreed scope\n3. Verify acceptance and hand over',
    ...(valid ? { Estimate: quote(o), 'Change request': reply } : {}),
    ...(s.approvedBy
      ? {
          'Approval certificate':
            'Confirmed by ' + s.approvedBy + ' on ' + s.approved,
        }
      : {}),
  }
  return (
    <details className="my-4 min-w-0 overflow-hidden rounded-xl border p-4" onChange={() => R('')}>
      <summary className="cursor-pointer font-bold">
        Change estimate, negotiation & documents
      </summary>
      <fieldset disabled={pending || busy} className="grid min-w-0 gap-3 mt-4">
        <label>
          Requested change
          <textarea
            maxLength={600}
            value={o.change}
            onChange={(e) => set({ ...o, change: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {(['base', 'rate', 'hours', 'days'] as const).map((key, i) => (
            <label key={key}>
              {['Current total', 'Hourly rate', 'Extra hours', 'Extra days'][i]}
              <input
                type="number"
                min={0}
                value={Number.isNaN(o[key]) ? '' : o[key]}
                onChange={(e) => set({ ...o, [key]: e.target.valueAsNumber })}
              />
            </label>
          ))}
        </div>
        {[
          [
            o.currency,
            ['INR', 'USD', 'EUR', 'GBP'],
            (currency: string) => set({ ...o, currency }),
          ],
          [tone, ['Professional', 'Friendly', 'Firm'], T],
          [language, ['English', 'Hindi', 'Bengali'], L],
        ].map(([v, opts, fn], i) => (
          <label key={i}>
            {['Currency', 'Reply tone', 'AI language'][i]}{' '}
            <select
              value={String(v)}
              onChange={(e) => (fn as (x: string) => void)(e.target.value)}
            >
              {(opts as string[]).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        ))}
        {valid ? (
          <>
            <p>{reply}</p>
            <button className="secondary" onClick={advise}>
              {pending ? 'Assessing…' : 'Review risks & draft with AI'}
            </button>
            <p aria-live="polite" className="whitespace-pre-wrap">
              {result}
            </p>
            <button
              className="secondary whitespace-normal text-center"
              disabled={!s.ready}
              onClick={() => publish(o)}
            >
              Save change as version {s.version + 1} for fresh approval
            </button>
          </>
        ) : (
          <p>Enter a change and non-negative whole numbers to see the quote.</p>
        )}
      </fieldset>
      <label>
        Document{' '}
        <select value={kind} onChange={(e) => K(e.target.value)}>
          {Object.keys(docs).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <a
        className="secondary"
        download={kind + '.txt'}
        href={
          'data:text/plain;charset=utf-8,' +
          encodeURIComponent(kind + '\n' + docs[kind] + '\n\n' + brief)
        }
        hidden={!docs[kind]}
      >
        Download document
      </a>
    </details>
  )
}
