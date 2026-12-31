import { metadata } from './pageMetadata'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { AuthUser } from './AuthPages'
import { request } from './api'
import { PUBLIC_PATHS, isUnknownPublicPath, publicPageFromPath, type PublicPage } from './publicRoutes'
import { PageLoadBoundary, PageLoading } from './PageLoading'
import Preloader from '@/components/ui/preloader'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'

const loadLandingPage = () => import('./LandingPage')
const loadAuthPages = () => import('./AuthPages')
const LandingPage = lazy(() => loadLandingPage().then(m => ({ default: m.LandingPage })))
const LoginPage = lazy(() => loadAuthPages().then(m => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => loadAuthPages().then(m => ({ default: m.RegisterPage })))
const SignupOnboarding = lazy(() => import('./SignupOnboarding'))
const Workspace = lazy(() => import('./Workspace'))

function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [publicPage, setPublicPage] = useState<PublicPage>(() => publicPageFromPath(window.location.pathname))
  const [notFound, setNotFound] = useState<boolean>(() => isUnknownPublicPath(window.location.pathname))
  const [portalToken, setPortalToken] = useState<string | null>(() => new URLSearchParams(window.location.search).get('portal'))
  // Only a successful form submission starts the greeting. Restoring a
  // session on refresh and opening a client portal bypass it.
  const [onboarding, setOnboarding] = useState(false)
  const [showPreloader, setShowPreloader] = useState(false)
  const completePreloader = useCallback(() => setShowPreloader(false), [])

  function navigatePublic(page: PublicPage, replace = false) {
    setNotFound(false)
    const path = PUBLIC_PATHS[page]
    if (window.location.pathname !== path || window.location.search || window.location.hash) {
      if (replace) window.history.replaceState(null, '', path)
      else window.history.pushState(null, '', path)
    }
    setPublicPage(page)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    const onPopState = () => {
      setShowPreloader(false)
      setNotFound(isUnknownPublicPath(window.location.pathname))
      setPublicPage(publicPageFromPath(window.location.pathname))
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (authUser && !portalToken && publicPage !== 'landing') {
      window.history.replaceState(null, '', PUBLIC_PATHS.landing)
      setPublicPage('landing')
    }
  }, [authUser, portalToken, publicPage])

  useEffect(() => {
    const meta = metadata(notFound ? 'not-found' : publicPage, !!(portalToken || authUser))
    document.title = meta.title
    for (const key of ['description','robots'] as const)
      document.querySelector('meta[name="' + key + '"]')?.setAttribute('content', meta[key])
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!meta.canonical) link?.remove()
    else {
      const canonical = link || document.createElement('link')
      canonical.rel = 'canonical'
      canonical.href = meta.canonical
      if (!link) document.head.append(canonical)
    }
  }, [authUser, portalToken, publicPage, notFound])

  useEffect(() => {
    if (portalToken) {
      setAuthChecking(false)
      return
    }
    const ctrl = new AbortController()
    request('/v1/auth/me?optional=true', ctrl.signal)
      .then(res => {
        if (!ctrl.signal.aborted && res?.user) setAuthUser(res.user)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setAuthUser(null)
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setAuthChecking(false)
      })
    // Warm just the requested public route in parallel with the session check.
    // Rendering still waits for auth; workspace and PDF code remain deferred.
    const initialPage = publicPageFromPath(window.location.pathname)
    const warmup = initialPage === 'login' || initialPage === 'register'
      ? loadAuthPages()
      : loadLandingPage()
    void warmup.catch(() => { /* The lazy page boundary handles load errors. */ })
    if (initialPage === 'features') void import('./MarketingDetails').catch(() => {})
    if (initialPage === 'how-it-works') void import('./WorkflowShowcase').catch(() => {})
    return () => ctrl.abort()
  }, [portalToken])

  function handleAuthSuccess(user: AuthUser) {
    setOnboarding(publicPage === 'register')
    setShowPreloader(true)
    setAuthUser(user)
    navigatePublic('landing', true)
  }

  if (!portalToken && authChecking) return <PageLoading />
  if (portalToken || authUser) {
    return <>
      <div inert={showPreloader}>
        <Suspense fallback={<PageLoading />}>
          {onboarding && authUser && !portalToken
            ? !showPreloader && <SignupOnboarding user={authUser} done={() => setOnboarding(false)} />
            : <Workspace authUser={authUser} portalToken={portalToken} setPortalToken={setPortalToken}
            onLogout={() => { setShowPreloader(false); setAuthUser(null); navigatePublic('landing', true) }} />}
        </Suspense>
      </div>
      {showPreloader && (
        <>
          <Preloader onComplete={completePreloader} />
          <button type="button" className="sw-skip" onClick={completePreloader}>Skip intro</button>
        </>
      )}
    </>
  }
  if (notFound) {
    return (
      <div className="auth-shell">
        <div className="auth-topbar containerx between">
          <div className="logo">
            <img src="/mark.svg" width={40} height={40} alt="" />
            Scope<span>Wise</span>
          </div>
        </div>
        <main className="auth-main">
          <section className="card auth-card" style={{ textAlign: 'center' }} aria-label="Page not found">
            <span className="auth-badge">404</span>
            <h1 style={{ fontFamily: 'var(--title)', margin: '8px 0' }}>Page not found</h1>
            <p className="sub" style={{ marginBottom: 22 }}>
              The page you requested does not exist or may have moved.
            </p>
            <button type="button" className="primary auth-submit" onClick={() => navigatePublic('landing')}>
              Back to home
            </button>
          </section>
        </main>
      </div>
    )
  }
  if (publicPage === 'login') {
    return <LoginPage onSuccess={handleAuthSuccess} onSwitch={() => navigatePublic('register')} onBackHome={() => navigatePublic('landing')} />
  }
  if (publicPage === 'register') {
    return <RegisterPage onSuccess={handleAuthSuccess} onSwitch={() => navigatePublic('login')} onBackHome={() => navigatePublic('landing')} />
  }
  return <LandingPage page={publicPage} onNavigate={navigatePublic}
    onGetStarted={() => navigatePublic('register')} onLogin={() => navigatePublic('login')} />
}

createRoot(document.getElementById('root')!).render(
  <PageLoadBoundary>
    <Suspense fallback={<PageLoading />}><App /></Suspense>
  </PageLoadBoundary>,
)
