import { useEffect, useState, type MouseEvent } from 'react'
import { PUBLIC_PATHS, type LandingRoute } from './publicRoutes'
import GhostFibers from './GhostFibers.jsx'
import {
  ArrowRight,
  CheckCircle2,
  FileEdit,
  ListChecks,
  Menu,
  MessageSquareQuote,
  Sparkles,
  Tags,
  X,
} from 'lucide-react'

type LandingProps = {
  page: LandingRoute
  onNavigate: (page: LandingRoute) => void
  onGetStarted: () => void
  onLogin: () => void
}

const FEATURES = [
  {
    icon: Tags,
    title: 'Requirement classification',
    description:
      'Automatically structures messy requests into eight core brief decisions—marking each as Confirmed, Unclear, Missing, or Disputed.',
  },
  {
    icon: MessageSquareQuote,
    title: 'Evidence-based analysis',
    description:
      'Every confirmed requirement is tied to an exact quoted passage from the client message, so nothing is assumed or invented.',
  },
  {
    icon: ListChecks,
    title: 'Prioritized clarification questions',
    description:
      'Generates high, medium, and low priority follow-up questions for every gap so you know exactly what to ask before quoting.',
  },
  {
    icon: FileEdit,
    title: 'Editable project briefs',
    description:
      'Refine interpretations, track version history, export clean PDFs, and share client sign-off links from one focused workspace.',
  },
]

const STEPS = [
  {
    num: '01',
    title: 'Paste a client request',
    description:
      'Drop in an email, chat thread, or discovery notes. ScopeWise handles up to 10 back-and-forth messages per project.',
  },
  {
    num: '02',
    title: 'Review extracted facts & evidence',
    description:
      'Inspect AI-proposed scope, timeline, budget, and payment decisions side-by-side with highlighted source quotes.',
  },
  {
    num: '03',
    title: 'Clarify gaps & approve the brief',
    description:
      'Copy prioritized questions to your client, analyze their reply, and share a clear, approvable brief.',
  },
]

const NAV_ITEMS: { page: LandingRoute; label: string }[] = [
  { page: 'landing', label: 'Home' },
  { page: 'features', label: 'Features' },
  { page: 'how-it-works', label: 'How It Works' },
]

export function LandingPage({ page, onNavigate, onGetStarted, onLogin }: LandingProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => setMenuOpen(false), [page])

  function navigate(event: MouseEvent<HTMLAnchorElement>, next: LandingRoute) {
    // Preserve normal browser behaviour for modified clicks (e.g. open in new tab).
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setMenuOpen(false)
    onNavigate(next)
  }

  function pageLinks() {
    return NAV_ITEMS.map((item) => (
      <a
        key={item.page}
        href={PUBLIC_PATHS[item.page]}
        className="headbtn landing-nav-link"
        aria-current={page === item.page ? 'page' : undefined}
        onClick={(event) => navigate(event, item.page)}
      >
        {item.label}
      </a>
    ))
  }

  return (
    <div className="landing-shell">
      <div className="landing-fibers" aria-hidden="true">
        <GhostFibers
          glowColor="#8b5cf6"
          layers={3}
          twist={1.2}
          threads={72}
          fiberStyle="dots"
          depthOfField={0.85}
          hoverEffect="focus"
          intro={true}
          mouseInteraction={true}
          lightMode={true}
        />
      </div>
      <header className="landing-header">
        <div className="containerx between">
          <a
            href={PUBLIC_PATHS.landing}
            className="logo"
            onClick={(event) => navigate(event, 'landing')}
          >
            <img src="/mark.svg" alt="" />
            Scope<span>Wise</span>
          </a>

          <nav className="landing-nav" aria-label="Primary navigation">
            {pageLinks()}
            <button type="button" className="headbtn" onClick={onLogin}>
              Login
            </button>
            <button
              type="button"
              className="primary landing-nav-cta"
              onClick={onGetStarted}
            >
              Get Started
              <ArrowRight />
            </button>
          </nav>

          <button
            type="button"
            className="square landing-menu-btn"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>

        {menuOpen && (
          <nav className="landing-mobile-nav containerx" aria-label="Mobile navigation">
            {pageLinks()}
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setMenuOpen(false)
                onLogin()
              }}
            >
              Login
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setMenuOpen(false)
                onGetStarted()
              }}
            >
              Get Started
              <ArrowRight />
            </button>
          </nav>
        )}
      </header>

      <main className="landing-main">
        <div className="landing-page-content" key={page}>
          {page === 'landing' && (
            <section id="home" className="hero-section">
              <div className="containerx hero-grid">
                <div className="hero-copy">
                  <span className="hero-pill">
                    <Sparkles />
                    AI-powered requirement clarification
                  </span>
                  <h1>Turn vague client requests into clear project briefs.</h1>
                  <p className="hero-sub">
                    ScopeWise helps freelancers and agencies transform unstructured
                    client messages into evidence-backed decisions, prioritized
                    follow-up questions, and approvable project briefs.
                  </p>
                  <div className="hero-actions">
                    <button
                      type="button"
                      className="primary hero-btn"
                      onClick={onGetStarted}
                    >
                      Get Started
                      <ArrowRight />
                    </button>
                    <button
                      type="button"
                      className="secondary hero-btn"
                      onClick={onLogin}
                    >
                      Login
                    </button>
                  </div>
                  <div className="hero-trust">
                    <span>
                      <CheckCircle2 />
                      Exact source quotes
                    </span>
                    <span>
                      <CheckCircle2 />
                      Versioned client sign-off
                    </span>
                    <span>
                      <CheckCircle2 />
                      Instant PDF export
                    </span>
                  </div>
                </div>

                <div className="hero-visual" aria-hidden="true">
                  <svg
                    viewBox="0 0 520 420"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="hero-svg"
                  >
                    <defs>
                      <linearGradient id="heroCardGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="100%" stopColor="#f5f2ff" />
                      </linearGradient>
                      <linearGradient id="violetGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#7c5ef0" />
                        <stop offset="100%" stopColor="#5736ce" />
                      </linearGradient>
                      <filter
                        id="softShadow"
                        x="-15%"
                        y="-15%"
                        width="130%"
                        height="140%"
                      >
                        <feDropShadow
                          dx="0"
                          dy="14"
                          stdDeviation="18"
                          floodColor="#4427b8"
                          floodOpacity="0.12"
                        />
                      </filter>
                    </defs>

                    {/* Ambient backdrop */}
                    <circle cx="270" cy="210" r="175" fill="#efeaff" />
                    <circle
                      cx="405"
                      cy="95"
                      r="48"
                      fill="#e4dcff"
                      opacity="0.7"
                    />
                    <circle
                      cx="105"
                      cy="325"
                      r="36"
                      fill="#e7e0ff"
                      opacity="0.8"
                    />

                    {/* Client message card (left) */}
                    <g filter="url(#softShadow)">
                      <rect
                        x="28"
                        y="48"
                        width="215"
                        height="148"
                        rx="16"
                        fill="#ffffff"
                        stroke="#e2e3ed"
                      />
                      <rect
                        x="46"
                        y="66"
                        width="82"
                        height="20"
                        rx="10"
                        fill="#f1edff"
                      />
                      <rect
                        x="56"
                        y="73"
                        width="62"
                        height="6"
                        rx="3"
                        fill="#6241db"
                      />
                      <rect
                        x="46"
                        y="100"
                        width="174"
                        height="10"
                        rx="5"
                        fill="#d7d9e8"
                      />
                      <rect
                        x="46"
                        y="119"
                        width="156"
                        height="10"
                        rx="5"
                        fill="#d7d9e8"
                      />
                      <rect
                        x="46"
                        y="138"
                        width="126"
                        height="10"
                        rx="5"
                        fill="#b8a8f8"
                      />
                      <rect
                        x="46"
                        y="157"
                        width="162"
                        height="10"
                        rx="5"
                        fill="#e4e5f0"
                      />
                    </g>

                    {/* Connecting AI flow line */}
                    <path
                      d="M243 122 C280 122, 275 182, 304 182"
                      stroke="#8b70f0"
                      strokeWidth="2.5"
                      strokeDasharray="6 6"
                      strokeLinecap="round"
                    />
                    <circle cx="274" cy="152" r="18" fill="url(#violetGrad)" />
                    <path
                      d="M274 143l2.2 6.3 6.3 2.2-6.3 2.2-2.2 6.3-2.2-6.3-6.3-2.2 6.3-2.2z"
                      fill="#ffffff"
                    />

                    {/* Structured Brief Card (right/front) */}
                    <g filter="url(#softShadow)">
                      <rect
                        x="180"
                        y="128"
                        width="308"
                        height="244"
                        rx="20"
                        fill="url(#heroCardGrad)"
                        stroke="#d9d2f7"
                        strokeWidth="1.5"
                      />
                      <rect
                        x="204"
                        y="152"
                        width="136"
                        height="14"
                        rx="7"
                        fill="#202039"
                      />
                      <rect
                        x="404"
                        y="148"
                        width="62"
                        height="22"
                        rx="11"
                        fill="#e6f7ee"
                      />
                      <circle cx="416" cy="159" r="4" fill="#18864b" />
                      <rect
                        x="425"
                        y="156"
                        width="30"
                        height="6"
                        rx="3"
                        fill="#18864b"
                      />

                      {/* Row 1: Confirmed */}
                      <rect
                        x="204"
                        y="186"
                        width="260"
                        height="46"
                        rx="12"
                        fill="#ffffff"
                        stroke="#e7e4f4"
                      />
                      <circle cx="224" cy="209" r="9" fill="#6241db" />
                      <path
                        d="m220 209 3 3 5-6"
                        stroke="#ffffff"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <rect
                        x="244"
                        y="200"
                        width="110"
                        height="8"
                        rx="4"
                        fill="#202039"
                      />
                      <rect
                        x="244"
                        y="214"
                        width="165"
                        height="6"
                        rx="3"
                        fill="#8e91a8"
                      />
                      <rect
                        x="418"
                        y="202"
                        width="34"
                        height="14"
                        rx="7"
                        fill="#f1edff"
                      />

                      {/* Row 2: Unclear / Question */}
                      <rect
                        x="204"
                        y="244"
                        width="260"
                        height="46"
                        rx="12"
                        fill="#ffffff"
                        stroke="#e7e4f4"
                      />
                      <circle cx="224" cy="267" r="9" fill="#f59e0b" />
                      <path
                        d="M224 263v4m0 3.5h.01"
                        stroke="#ffffff"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                      <rect
                        x="244"
                        y="258"
                        width="128"
                        height="8"
                        rx="4"
                        fill="#202039"
                      />
                      <rect
                        x="244"
                        y="272"
                        width="148"
                        height="6"
                        rx="3"
                        fill="#8e91a8"
                      />
                      <rect
                        x="418"
                        y="260"
                        width="34"
                        height="14"
                        rx="7"
                        fill="#fef3c7"
                      />

                      {/* Row 3: Confirmed */}
                      <rect
                        x="204"
                        y="302"
                        width="260"
                        height="46"
                        rx="12"
                        fill="#ffffff"
                        stroke="#e7e4f4"
                      />
                      <circle cx="224" cy="325" r="9" fill="#6241db" />
                      <path
                        d="m220 325 3 3 5-6"
                        stroke="#ffffff"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <rect
                        x="244"
                        y="316"
                        width="96"
                        height="8"
                        rx="4"
                        fill="#202039"
                      />
                      <rect
                        x="244"
                        y="330"
                        width="176"
                        height="6"
                        rx="3"
                        fill="#8e91a8"
                      />
                      <rect
                        x="418"
                        y="318"
                        width="34"
                        height="14"
                        rx="7"
                        fill="#f1edff"
                      />
                    </g>

                    {/* Floating badge */}
                    <g filter="url(#softShadow)">
                      <rect
                        x="46"
                        y="250"
                        width="162"
                        height="56"
                        rx="14"
                        fill="url(#violetGrad)"
                      />
                      <circle
                        cx="72"
                        cy="278"
                        r="13"
                        fill="rgba(255,255,255,0.2)"
                      />
                      <path
                        d="m67 278 3.5 3.5 7-7"
                        stroke="#ffffff"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <rect
                        x="94"
                        y="268"
                        width="90"
                        height="8"
                        rx="4"
                        fill="#ffffff"
                      />
                      <rect
                        x="94"
                        y="282"
                        width="64"
                        height="6"
                        rx="3"
                        fill="#d7ccff"
                      />
                    </g>
                  </svg>
                </div>
              </div>
            </section>
          )}
          {page === 'features' && (
            <section id="features" className="landing-section landing-detail-section">
              <div className="containerx">
                <div className="section-head">
                  <span className="section-eyebrow">Features</span>
                  <h1>Built for clarity before work begins</h1>
                  <p>
                    Every decision is grounded in what the client actually wrote—so
                    nothing slips through the cracks.
                  </p>
                </div>

                <div className="feature-grid">
                  {FEATURES.map((f) => {
                    const Icon = f.icon
                    return (
                      <article className="card feature-card" key={f.title}>
                        <div className="feature-icon">
                          <Icon />
                        </div>
                        <h3>{f.title}</h3>
                        <p>{f.description}</p>
                      </article>
                    )
                  })}
                </div>
              </div>
            </section>
          )}
          {page === 'how-it-works' && (
            <section id="how-it-works" className="landing-section landing-detail-section">
              <div className="containerx">
                <div className="section-head">
                  <span className="section-eyebrow">How It Works</span>
                  <h1>From scattered messages to sign-off in three steps</h1>
                  <p>
                    A structured workflow that keeps both you and your client
                    aligned on every revision.
                  </p>
                </div>

                <div className="steps-grid">
                  {STEPS.map((s) => (
                    <article className="card step-card" key={s.num}>
                      <span className="step-num">{s.num}</span>
                      <h3>{s.title}</h3>
                      <p>{s.description}</p>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>

        <section className="landing-section landing-cta-section">
          <div className="containerx">
            <div className="cta-banner">
              <div>
                <h2>Ready to clarify your next client brief?</h2>
                <p>
                  Create your ScopeWise account in seconds and start turning
                  vague requests into clear agreements.
                </p>
              </div>
              <div className="hero-actions">
                <button
                  type="button"
                  className="primary hero-btn"
                  onClick={onGetStarted}
                >
                  Get Started
                  <ArrowRight />
                </button>
                <button
                  type="button"
                  className="secondary hero-btn"
                  onClick={onLogin}
                >
                  Log in
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="containerx between wrap gap-3">
          <div className="logo">
            <img src="/mark.svg" alt="" />
            Scope<span>Wise</span>
          </div>
          <p className="small">
            Evidence-based project scoping and client brief clarification.
          </p>
        </div>
      </footer>
    </div>
  )
}
