import { ArrowRight, CheckCircle2, FileCheck2, MessageSquareQuote, Sparkles } from 'lucide-react'
import { useShowcaseReveal, StatusPill } from './ShowcaseShared'
import requestImage from './assets/workflow-request.webp'
import reviewImage from './assets/workflow-review.webp'
import approvalImage from './assets/workflow-approval.webp'

const artwork = { request: requestImage, review: reviewImage, approval: approvalImage }
const STEPS = [
  { num: '01', title: 'Paste a client request', description: 'Drop in an email, chat thread, or discovery notes. ScopeWise handles up to 10 back-and-forth messages per project.', scene: 'request' },
  { num: '02', title: 'Review extracted facts & evidence', description: 'Inspect AI-proposed scope, timeline, budget, and payment decisions side-by-side with highlighted source quotes.', scene: 'review' },
  { num: '03', title: 'Clarify gaps & approve the brief', description: 'Copy prioritized questions to your client, analyze their reply, and share a clear, approvable brief.', scene: 'approval' },
] as const

function WorkflowExample({ scene }: { scene: typeof STEPS[number]['scene'] }) {
  if (scene === 'request') return (
    <div className="workflow-example">
      <div className="workflow-example-label"><MessageSquareQuote /> Original request</div>
      <p>“I need a modern website for my bakery with an online menu and contact page. Please make it quickly.”</p>
    </div>
  )
  if (scene === 'review') return (
    <div className="workflow-example">
      <div className="workflow-example-label"><Sparkles /> Example analysis</div>
      <div className="workflow-result"><span>Bakery website</span><StatusPill status="confirmed" /></div>
      <div className="workflow-result"><span>“Quickly”</span><StatusPill status="unclear" /></div>
      <div className="workflow-result"><span>Budget</span><StatusPill status="missing" /></div>
    </div>
  )
  return (
    <div className="workflow-example">
      <div className="workflow-example-label"><FileCheck2 /> After client clarification</div>
      <div className="workflow-result"><span>Home · Menu · Contact</span><CheckCircle2 className="workflow-check" /></div>
      <div className="workflow-result"><span>₹25,000 · 15 Feb 2027</span><CheckCircle2 className="workflow-check" /></div>
      <div className="workflow-result"><span>Ready for sign-off</span><span className="preview-version">v2</span></div>
    </div>
  )
}

export function WorkflowShowcase() {
  const root = useShowcaseReveal()
  return (
    <section ref={root} id="how-it-works" className="landing-section landing-detail-section marketing-showcase workflow-showcase">
      <div className="containerx">
        <div className="showcase-heading">
          <span className="section-eyebrow">How It Works</span>
          <h1>From scattered messages to <span className="showcase-accent">sign-off</span> in three steps</h1>
          <p>A structured workflow that keeps both you and your client aligned on every revision.</p>
          <small className="showcase-example-label">Follow a fictional bakery project from request to review.</small>
        </div>
        <div className="workflow-grid">
          {STEPS.map((step, index) => (
            <article className="step-card workflow-step" key={step.num} data-showcase-reveal>
              <div className="workflow-illustration-panel">
                <img className="workflow-illustration" src={artwork[step.scene]} width={540} height={405} loading="lazy" decoding="async" alt="" />
              </div>
              <div className="workflow-step-marker">
                <span className="workflow-step-number">Step {step.num}</span>
                {index < STEPS.length - 1 && <span className="workflow-next" aria-hidden="true"><ArrowRight /></span>}
              </div>
              <h2>{step.title}</h2>
              <p>{step.description}</p>
              <WorkflowExample scene={step.scene} />
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
