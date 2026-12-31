import { lazy, Suspense, useEffect, useState, type MouseEvent } from 'react'
import { PUBLIC_PATHS, type LandingRoute } from './publicRoutes'
import { DuskHome } from './DuskHome'
import './dusk.css'
import { PageLoading } from './PageLoading'

const GhostFibers = lazy(() => import('./GhostFibers.jsx'))
const FeatureShowcase = lazy(() =>
  import('./MarketingDetails').then((m) => ({ default: m.FeatureShowcase })),
)
const WorkflowShowcase = lazy(() =>
  import('./WorkflowShowcase').then((m) => ({ default: m.WorkflowShowcase })),
)
import { ArrowRight, Menu, X } from 'lucide-react'

type LandingProps = {
  page: LandingRoute
  onNavigate: (page: LandingRoute) => void
  onGetStarted: () => void
  onLogin: () => void
  showBackground?: boolean
}

const NAV_ITEMS: { page: LandingRoute; label: string }[] = [
  { page: 'landing', label: 'Home' },
  { page: 'features', label: 'Features' },
  { page: 'how-it-works', label: 'How It Works' },
]

export function LandingPage({
  page,
  onNavigate,
  onGetStarted,
  onLogin,
  showBackground = true,
}: LandingProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => setMenuOpen(false), [page])

  useEffect(() => {
    if (!menuOpen) return
    function close(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      document.querySelector<HTMLButtonElement>('.landing-menu-btn')?.focus()
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [menuOpen])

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
    <div className={page === 'landing' ? 'landing-shell sw-dusk' : 'landing-shell'}>
      {page !== 'landing' && (
        <div className="landing-fibers" aria-hidden="true">
          <Suspense fallback={null}>
            {showBackground && (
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
            )}
          </Suspense>
        </div>
      )}
      <a className="skip-main" href="#main-content">Skip to content</a>
      <header className="landing-header">
        <div className="containerx between">
          <a
            href={PUBLIC_PATHS.landing}
            className="logo"
            onClick={(event) => navigate(event, 'landing')}
          >
            <img src={page === 'landing' ? '/scopewise-home.webp' : '/mark.svg'} width={40} height={40} alt="" />
            Scope<span>Wise</span>
          </a>

          <nav className="landing-nav" aria-label="Primary navigation">
            {pageLinks()}
            <button type="button" className="headbtn" onClick={onLogin}>
              Login
            </button>
            <button type="button" className="primary landing-nav-cta" onClick={onGetStarted}>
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

      <main id="main-content" tabIndex={-1} className={page === 'landing' ? 'landing-main landing-main--home' : 'landing-main'}>
        <div className="landing-page-content" key={page}>
          {page === 'landing' && <DuskHome start={onGetStarted} />}
          <Suspense fallback={<PageLoading />}>
            {page === 'features' && <FeatureShowcase />}
            {page === 'how-it-works' && <WorkflowShowcase />}
          </Suspense>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="containerx between wrap gap-3">
          <div className="logo">
            <img src="/mark.svg" width={40} height={40} alt="" />
            Scope<span>Wise</span>
          </div>
          <p className="small">Evidence-based project scoping and client brief clarification.</p>
        </div>
      </footer>
    </div>
  )
}
