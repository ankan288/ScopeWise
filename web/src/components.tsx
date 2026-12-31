import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X,
  Clipboard,
  Copy,
  Check,
  MessageSquareText,
  Croissant,
  ArrowRight,
  ShieldCheck,
  Lightbulb,
  RefreshCw,
  Plus,
  Trash2,
  ArrowUpRight,
  BookOpenText,
} from 'lucide-react'
import {
  type Change,
  type Message,
  type Row,
  type Quote,
  type Priority,
  type Status,
  labels,
  priorities,
  rules,
  evidenceOK,
  merged,
} from './domain'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={title}
    >
      <div className="between mb-5">
        <h2>{title}</h2>
        <button className="square" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function CopyButton({
  text,
  label,
  className = 'secondary',
}: {
  text: string
  label: string
  className?: string
}) {
  const [copied, setCopied] = useState(false),
    [fallback, setFallback] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setFallback(true)
    }
  }
  return (
    <>
      <button className={className} disabled={!text} data-success={copied} onClick={copy}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Copied' : label}
      </button>
      {fallback && (
        <Dialog title="Copy manually" close={() => setFallback(false)}>
          <p>Use Ctrl+C or your device’s copy command.</p>
          <textarea
            className="mt-4"
            aria-label="Text to copy"
            ref={(n) => {
              if (n) {
                n.focus()
                n.select()
              }
            }}
            rows={9}
            readOnly
            value={text}
          />
        </Dialog>
      )}
    </>
  )
}

type EntryProps = {
  reply: boolean
  sample?: string
  text: string
  setText: (s: string) => void
  busy: boolean
  analyze: (manual: boolean) => void
  error: string
  manual: boolean
  live: boolean
  cancel: () => void
}
export function Entry({
  reply,
  sample,
  text,
  setText,
  busy,
  analyze,
  error,
  manual,
  live,
  cancel,
}: EntryProps) {
  const [pasteErr, setPasteErr] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  return (
    <section className="card entry">
      <div className="between wrap gap-3">
        <h2>
          <span className="tile">
            <MessageSquareText />
          </span>
          {reply ? 'Client reply' : 'Client request'}
        </h2>
        {sample && (
          <button
            disabled={busy}
            className="sample"
            onClick={() => {
              setText(sample)
              ref.current?.focus()
            }}
          >
            <Croissant />
            {reply ? 'Load next reply' : 'Load bakery example'}
          </button>
        )}
      </div>
      <label htmlFor="message" className="sub">
        {reply
          ? 'Add the next message to your conversation.'
          : 'Paste a website request from an email, chat, or meeting.'}
      </label>
      <div className="entrybox">
        <textarea
          ref={ref}
          id="message"
          disabled={busy}
          placeholder={
            reply
              ? 'Paste the client’s reply here…'
              : 'Paste your client’s message here…'
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setPasteErr(false)
          }}
        />
        <div className="between px-4 pb-3">
          <button
            className="plain paste"
            disabled={busy}
            onClick={async () => {
              try {
                setText(await navigator.clipboard.readText())
                setPasteErr(false)
              } catch {
                setPasteErr(true)
                ref.current?.focus()
              }
            }}
          >
            <Clipboard />
            Paste
          </button>
          <span className={[...text].length > 4000 ? 'red' : 'muted'}>
            {[...text].length.toLocaleString('en-US')} / 4,000
          </span>
        </div>
      </div>
      {pasteErr && (
        <p className="small">Use Ctrl+V or the paste command on your device.</p>
      )}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <div className="entryfoot">
        <div className="flex gap-2 items-start small">
          <ShieldCheck className="shrink-0" />{' '}
          <span>
            Use fictional data only.{' '}
            {live
              ? 'Live analysis sends text to Gemini and may use a configured fallback provider.'
              : 'Saved versions stay on the server.'}
          </span>
        </div>
        <button
          disabled={busy}
          className="primary"
          onClick={() => analyze(manual)}
        >
          {busy ? (
            <>
              <RefreshCw className="animate-spin" />
              Analysing…
            </>
          ) : (
            <>
              {manual
                ? 'Review manually'
                : reply
                  ? 'Analyse reply'
                  : 'Analyse request'}
              <ArrowRight />
            </>
          )}
        </button>
      </div>
      {live && (
        <p className="small mt-3">
          Saved versions stay on the server. Refreshing discards unsaved edits.
        </p>
      )}
      {(reply || live || busy) && (
        <div className="flex mt-4 gap-4 flex-wrap">
          {!manual && !busy && (
            <button className="plain" onClick={() => analyze(true)}>
              Review manually
            </button>
          )}
          {(reply || busy) && (
            <button className="plain" onClick={cancel}>
              Cancel
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function Guide() {
  return (
    <aside className="guide">
      <img src="/guide.svg" alt="" width="340" height="144" />
      <h2>How it works</h2>
      {[
        [
          'Review the request',
          'Check the scope against the client’s exact words.',
        ],
        [
          'Clarify the gaps',
          'Copy open questions and add the client’s replies.',
        ],
        [
          'Share your brief',
          'Send the agreed scope for sign-off and track changes.',
        ],
      ].map(([a, b], i) => (
        <div className="step" key={a}>
          <span>{i + 1}</span>
          <div>
            <h3>{a}</h3>
            <p>{b}</p>
          </div>
        </div>
      ))}
    </aside>
  )
}

export function SourcePane({
  messages,
  quotes,
  reviewing = false,
}: {
  messages: Message[]
  quotes: Quote[]
  reviewing?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = ref.current
    const hit = n?.querySelector('mark') || n?.lastElementChild
    if (n && hit)
      n.scrollTop =
        hit.getBoundingClientRect().top -
        n.getBoundingClientRect().top +
        n.scrollTop -
        75
  }, [JSON.stringify(quotes), messages])
  return (
    <section className="card sources" id="sources" tabIndex={-1}>
      <h2>
        <BookOpenText />
        Client messages
      </h2>
      <div ref={ref} className="conversation">
        {messages.map((m, i) => {
          const spans = quotes
            .filter((q) => q.source === m.id)
            .map((q) => [m.text.indexOf(q.quote), q.quote.length])
            .filter(([idx]) => idx >= 0)
            .sort((a, b) => a[0] - b[0])
          let pos = 0
          const pieces: ReactNode[] = []
          for (const [start, len] of spans) {
            if (start > pos) pieces.push(m.text.slice(pos, start))
            if (start + len > pos)
              pieces.push(
                <mark key={start}>
                  {m.text.slice(Math.max(pos, start), start + len)}
                </mark>,
              )
            pos = Math.max(pos, start + len)
          }
          pieces.push(m.text.slice(pos))
          return (
            <article key={m.id}>
              <h4>{i ? 'Reply ' + i : 'Original request'}</h4>
              <p>{pieces}</p>
            </article>
          )
        })}
      </div>
      <p className="small flex gap-2 mt-4">
        <Lightbulb className="shrink-0" />
        Select a decision to see its evidence in context.
      </p>
      {reviewing && (
        <a href="#decision-list" className="jump mt-3">
          Back to decisions
        </a>
      )}
    </section>
  )
}

export function Editor({
  row,
  change,
  messages,
  close,
  save,
}: {
  row: Row
  change?: Change
  messages: Message[]
  close: () => void
  save: (row: Row) => void
}) {
  const [state, setState] = useState<Status>(
    change?.status === 'disputed'
      ? 'disputed'
      : change?.value
        ? 'confirmed'
        : change?.status === 'unclear' ? 'unclear' : row.status,
  )
  const [val, setVal] = useState(change?.value || row.value || '')
  const [question, setQuestion] = useState(change?.question || row.question),
    [priority, setPriority] = useState(row.priority)
  const old =
    change?.status === 'disputed'
      ? merged(row.evidence, change.evidence)
      : change?.evidence || row.evidence
  const empty = { source: messages.at(-1)!.id, quote: '' }
  const [links, setLinks] = useState<Quote[]>(old.length ? old : [empty])
  const [agree, setAgree] = useState(false)
  const rule = rules.find((x) => x.field === row.field)!
  const update = (i: number, q: Quote) => {
    setLinks(links.map((e, j) => (j === i ? q : e)))
    setAgree(false)
  }
  const refs =
    state === 'missing' ? [] : merged(links.filter((q) => q.quote.length > 0))
  const valid =
    question.trim() &&
    refs.every((q) => evidenceOK(q, messages)) &&
    refs.length <= 4 &&
    (state !== 'confirmed' || (val.trim() && refs.length && agree)) &&
    (state !== 'disputed' || refs.length >= 2)
  return (
    <Dialog title={'Edit ' + labels[row.field].toLowerCase()} close={close}>
      <p className="sub">{rule.confirmation_rule}</p>
      <div className="grid grid-cols-2 gap-3 my-4">
        <label>
          Status
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value as Status)
              setAgree(false)
            }}
          >
            {['missing', 'unclear', 'disputed', 'confirmed'].map((s) => (
              <option value={s} key={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={row.field === 'commerce' && state !== 'missing' ? 'high' : priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
          >
            {priorities
              .slice(
                0,
                priorities.indexOf(row.field === 'commerce' && row.priority === 'medium' && state === 'missing'
                  ? 'medium' : rule.minimum_priority as Priority) + 1,
              )
              .map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
          </select>
        </label>
      </div>
      <label>
        Client question
        <textarea
          rows={2}
          maxLength={240}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      {state === 'confirmed' && (
        <label>
          Interpretation
          <textarea
            rows={2}
            maxLength={400}
            value={val}
            onChange={(e) => {
              setVal(e.target.value)
              setAgree(false)
            }}
          />
        </label>
      )}
      {state !== 'missing' && (
        <>
          <h3 className="my-3">Source evidence</h3>
          <p className="small">
            Select words in the source below or paste an exact passage.{' '}
            {state === 'disputed' ? 'Include both sides of the conflict.' : ''}
          </p>
          {links.map((q, i) => (
            <div className="evidence" key={i}>
              <div className="flex gap-2 items-center">
                <select
                  value={q.source}
                  aria-label={'Source ' + (i + 1)}
                  onChange={(e) =>
                    update(i, { source: e.target.value, quote: '' })
                  }
                >
                  {messages.map((m, j) => (
                    <option key={m.id} value={m.id}>
                      {j ? 'Reply ' + j : 'Original request'}
                    </option>
                  ))}
                </select>
                <button
                  className="square"
                  aria-label="Remove passage"
                  onClick={() => {
                    setLinks(links.filter((_, j) => i !== j))
                    setAgree(false)
                  }}
                >
                  <Trash2 />
                </button>
              </div>
              <textarea
                className="excerpt"
                readOnly
                aria-label={'Full source ' + (i + 1)}
                rows={3}
                value={messages.find((m) => m.id === q.source)?.text}
                onSelect={(e) => {
                  const n = e.currentTarget
                  if (n.selectionEnd > n.selectionStart)
                    update(i, {
                      ...q,
                      quote: n.value.slice(n.selectionStart, n.selectionEnd),
                    })
                }}
              />
              <textarea
                placeholder="Exact quote"
                aria-label={'Exact quote ' + (i + 1)}
                rows={2}
                value={q.quote}
                onChange={(e) => update(i, { ...q, quote: e.target.value })}
              />
              {q.quote && !evidenceOK(q, messages) && (
                <span className="red small">
                  Use an exact quote of up to 500 characters.
                </span>
              )}
            </div>
          ))}
          {links.length < 4 && (
            <button
              className="plain"
              onClick={() => setLinks([...links, empty])}
            >
              <Plus />
              Add passage
            </button>
          )}
          {state === 'confirmed' && (
            <label className="tick my-4">
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
              />
              I checked the whole source and it supports this value.
            </label>
          )}
        </>
      )}
      <div className="between mt-5">
        <button className="plain" onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!valid}
          onClick={() =>
            save({
              ...row,
              priority: row.field === 'commerce' && state !== 'missing' ? 'high' : priority,
              question: question.trim(),
              status: state,
              evidence: refs,
              value: state === 'confirmed' ? val.trim() : null,
            })
          }
        >
          <Check />
          Apply decision
        </button>
      </div>
    </Dialog>
  )
}

export function SourceLink() {
  return (
    <a className="jump" href="#sources">
      View in source <ArrowUpRight />
    </a>
  )
}
