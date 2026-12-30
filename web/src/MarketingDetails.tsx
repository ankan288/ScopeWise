import { AlertCircle, ArrowDown, Check, CheckCircle2, ChevronRight, CircleHelp, FileCheck2, FileDown, FileText, History, ListChecks, MessageSquareQuote, MinusCircle, Sparkles, Tags } from 'lucide-react'
import { useShowcaseReveal, StatusPill, type DecisionStatus } from './ShowcaseShared'

function RequirementPreview() {
  const rows: { field: string; detail: string; status: DecisionStatus }[] = [
    { field: 'Website scope', detail: 'Bakery site with menu', status: 'confirmed' },
    { field: 'Launch date', detail: '“Quickly” is not a date', status: 'unclear' },
    { field: 'Budget', detail: 'Not specified', status: 'missing' },
    { field: 'Orders & payments', detail: 'No orders vs. online checkout', status: 'disputed' },
  ]
  return (
    <div className="feature-preview preview-classification">
      <div className="preview-window preview-decision-window">
        <div className="preview-window-heading">
          <span className="preview-icon"><ListChecks /></span>
          <div><strong>Decision review</strong><small>Example · Bakery website</small></div>
          <span className="preview-count">4 of 8 fields</span>
        </div>
        <div className="preview-decision-list">
          {rows.map((row) => (
            <div className="preview-decision-row" key={row.field}>
              <div><strong>{row.field}</strong><small>{row.detail}</small></div>
              <StatusPill status={row.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function EvidencePreview() {
  return (
    <div className="feature-preview preview-evidence">
      <div className="preview-evidence-stack">
        <div className="preview-window preview-source">
          <div className="preview-source-label"><MessageSquareQuote /> Client message</div>
          <p>“I need a modern website for my bakery with an <mark>online menu and contact page</mark>.”</p>
        </div>
        <div className="preview-evidence-link"><ArrowDown /><span>Exact source quote</span></div>
        <div className="preview-window preview-extraction">
          <div className="preview-extraction-top"><span>Website scope</span><StatusPill status="confirmed" /></div>
          <strong>Bakery website with menu &amp; contact</strong>
          <small className="preview-evidence-note"><CheckCircle2 /> Supported by the original message</small>
        </div>
      </div>
    </div>
  )
}

const questions = [
  { priority: 'High', text: 'Should customers order or pay online?', reason: 'Resolve conflicting instructions' },
  { priority: 'Medium', text: 'Who will provide menu photos and text?', reason: 'Identify content owner' },
  { priority: 'Low', text: 'Which design reference should we use?', reason: 'Clarify visual direction' },
] as const

function QuestionPreview() {
  return (
    <div className="feature-preview preview-questions">
      <div className="preview-window preview-questions-window">
        <div className="preview-window-heading">
          <span className="preview-icon"><CircleHelp /></span>
          <div><strong>Questions for the client</strong><small>Sorted by priority</small></div>
        </div>
        {questions.map((q) => (
          <div className="preview-question-row" key={q.priority}>
            <span className={`preview-priority preview-priority--${q.priority.toLowerCase()}`}>{q.priority}</span>
            <div><strong>{q.text}</strong><small>{q.reason}</small></div>
            <ChevronRight className="preview-chevron" aria-hidden="true" />
          </div>
        ))}
      </div>
    </div>
  )
}

function BriefPreview() {
  return (
    <div className="feature-preview preview-brief">
      <div className="preview-brief-pair">
        <div className="preview-window preview-brief-document">
          <div className="preview-document-top"><FileText /><span>Project brief</span><span className="preview-version">v2</span></div>
          <strong className="preview-document-title">Bakery website</strong>
          <span className="preview-ready"><CheckCircle2 /> Ready for client review</span>
          <div className="preview-brief-field"><span>Pages</span><strong>Home, Menu, Contact</strong></div>
          <div className="preview-brief-field"><span>Budget</span><strong>₹25,000</strong></div>
          <div className="preview-brief-field"><span>Launch</span><strong>15 Feb 2027</strong></div>
          <div className="preview-brief-field"><span>Orders</span><strong>View-only menu</strong></div>
        </div>
        <div className="preview-brief-side">
          <div className="preview-window preview-version-history">
            <div className="preview-history-label"><History /> Version history</div>
            <div className="preview-history-row"><span className="preview-history-dot current" /><div><strong>v2 · Clarified</strong><small>Client replies added</small></div></div>
            <div className="preview-history-row"><span className="preview-history-dot" /><div><strong>v1 · Draft</strong><small>Original request</small></div></div>
          </div>
          <div className="preview-pdf-label"><FileDown /><span>PDF export</span><Check className="preview-download-check" /></div>
        </div>
      </div>
    </div>
  )
}

const FEATURES = [
  { icon: Tags, Visual: RequirementPreview, title: 'Requirement classification', description: 'Automatically structures messy requests into eight core brief decisions—marking each as Confirmed, Unclear, Missing, or Disputed.' },
  { icon: MessageSquareQuote, Visual: EvidencePreview, title: 'Evidence-based analysis', description: 'Every confirmed requirement is tied to an exact quoted passage from the client message, so you can verify the source instead of relying on assumptions.' },
  { icon: ListChecks, Visual: QuestionPreview, title: 'Prioritized clarification questions', description: 'Generates high, medium, and low priority follow-up questions for every gap so you know exactly what to ask before quoting.' },
  { icon: FileCheck2, Visual: BriefPreview, title: 'Editable project briefs', description: 'Refine interpretations, track version history, export clean PDFs, and share client sign-off links from one focused workspace.' },
]

export function FeatureShowcase() {
  const root = useShowcaseReveal()
  return (
    <section ref={root} id="features" className="landing-section landing-detail-section marketing-showcase">
      <div className="containerx">
        <div className="showcase-heading showcase-heading--center">
          <span className="section-eyebrow">Features</span>
          <h1>Built for <span className="showcase-accent">clarity</span> before work begins</h1>
          <p>Every decision is grounded in what the client actually wrote—so nothing slips through the cracks.</p>
          <small className="showcase-example-label">Illustrative product previews · Fictional bakery project</small>
        </div>
        <div className="showcase-grid">
          {FEATURES.map(({ icon: Icon, Visual, title, description }) => (
            <article className="card feature-card showcase-feature" key={title} data-showcase-reveal>
              <Visual />
              <div className="showcase-feature-copy">
                <div className="showcase-feature-title"><span className="showcase-feature-icon"><Icon /></span><h2>{title}</h2></div>
                <p>{description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

