import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  FileText,
  MessageCircle,
  Sparkles,
  CalendarDays,
  Layers,
  Wallet,
  CircleCheck,
  GitPullRequest,
  Send,
  RotateCcw,
} from 'lucide-react'
import { paintHorizon } from './horizon'

function Sky() {
  const night = useRef<HTMLCanvasElement>(null)
  const day = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const a = night.current!,
      b = day.current!
    // Render the same two landscapes off the UI thread where supported.
    // Keep the DOM canvases usable if workers are blocked or fail to start.
    let worker: Worker | undefined
    let generation = 0
    function paint() {
      const width = a.clientWidth, height = a.clientHeight
      const scale = Math.min(devicePixelRatio, 1.6, 2400 / innerWidth)
      if (!width || !height) return
      if (worker) {
        worker.postMessage({width, height, scale, generation: ++generation})
      } else {
        paintHorizon(a, false, width, height, scale)
        paintHorizon(b, true, width, height, scale)
      }
    }
    function fallback() {
      worker?.terminate()
      worker = undefined
      paint()
    }
    if (typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function') {
      try {
        worker = new Worker(new URL('./horizon.worker.ts', import.meta.url), {type:'module'})
        worker.onerror = event => { event.preventDefault(); fallback() }
        worker.onmessage = ({data}) => {
          const bitmap: ImageBitmap = data.bitmap
          if (data.generation === generation) {
            const canvas = data.day ? b : a
            canvas.width = bitmap.width
            canvas.height = bitmap.height
            canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
          }
          bitmap.close()
        }
      } catch { worker = undefined }
    }
    const resize = new ResizeObserver(paint)
    resize.observe(a)
    return () => {
      resize.disconnect()
      worker?.terminate()
    }
  }, [])
  return (
    <div className="sw-sky" aria-hidden="true">
      <canvas ref={night} />
      <canvas ref={day} className="sw-day" />
      <div className="sw-sun" />
      <div className="sw-shade" />
    </div>
  )
}

function GlassBrief() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true,
      dispose: (() => void) | undefined
    const element = host.current!
    import('./glassScene')
      .then(({ mountCards }) => {
        if (alive) dispose = mountCards(element, Array.from(element.children) as HTMLElement[])
      })
      .catch(() => {
        /* The static stack is already visible. */
      })
    return () => {
      alive = false
      dispose?.()
    }
  }, [])
  return (
    <div
      ref={host}
      className="sw-stack"
      role="img"
      aria-label="Example bakery website brief with three confirmed decisions. A new client message asks to add online payments."
    >
      <div className="glass-face sw-back" />
      <div className="glass-face sw-brief">
        <div className="sw-card-title">
          <span>
            <FileText />
          </span>
          <div>
            <small>Project brief</small>
            <strong>Bakery website</strong>
          </div>
          <span className="sw-ver">v1.0</span>
        </div>
        <div className="sw-rows">
          <div>
            <Layers />
            Scope<b>Menu &amp; contact page</b>
            <CircleCheck />
          </div>
          <div>
            <Wallet />
            Budget<b>₹25,000</b>
            <CircleCheck />
          </div>
          <div>
            <CalendarDays />
            Launch<b>15 Feb 2027</b>
            <CircleCheck />
          </div>
        </div>
        <div className="sw-progress">
          <CheckCheck />3 decisions confirmed
        </div>
      </div>
      <div className="glass-face sw-message">
        <MessageCircle />
        <div>
          <small>Client message</small>Can we add online payments?
        </div>
      </div>
      <div className="glass-face sw-alert">
        <span>
          <GitPullRequest />
        </span>
        <div>
          <strong>Scope change detected</strong>
          <small>Online payments</small>
        </div>
      </div>
    </div>
  )
}

const stages = [
  {
    label: 'Client request',
    icon: MessageCircle,
    title: 'Start with their words.',
    description:
      'Paste a message or import a document. ScopeWise finds the details that shape your quote.',
    heading: 'Bakery website',
    content:
      '“We need a menu and a contact page by 15 February 2027. Our budget is ₹25,000. No online ordering or payments.”',
    action: 'Review the brief',
  },
  {
    label: 'Scope review',
    icon: FileText,
    title: 'Catch the extra work.',
    description:
      'Compare a new request with the agreed brief. Keep the change separate until the client approves it.',
    heading: 'Online payments',
    content:
      'The original brief excluded payments. Adding them would take 10 extra hours at ₹1,000 per hour and 5 more days.',
    action: 'Preview the change',
  },
  {
    label: 'Client approval',
    icon: Send,
    title: 'Agree on the new terms.',
    description:
      'Share the revised brief for sign-off. Earlier versions and their approvals stay in the project history.',
    heading: 'Revised quote · ₹35,000',
    content:
      'Include online payments. Keep online ordering excluded. Move the proposed launch to 20 February 2027.',
    action: 'Approve sample',
  },
]

export function DuskHome({ start }: { start: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const demo = useRef<HTMLElement>(null)
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(false)
  const active = stages[step]
  useEffect(() => {
    const el = root.current!
    let live = true,
      stop: (() => void) | undefined
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (!live) return
        gsap.registerPlugin(ScrollTrigger)
        const mm = gsap.matchMedia()
        mm.add(
          '(prefers-reduced-motion: no-preference)',
          () => {
            const timeline = gsap.timeline({
              scrollTrigger: {
                trigger: el,
                start: 'top top',
                end: () => '+=' + el.querySelector('.sw-hero')!.clientHeight,
                scrub: 0.45,
                invalidateOnRefresh: true,
              },
              defaults: { ease: 'none' },
            })
            timeline
              .to('.sw-day', { opacity: 1, duration: 1 }, 0)
              .to('.sw-shade', { opacity: 0, duration: 0.8 }, 0.1)
              .to('.sw-sun', { y: () => -innerHeight * 0.46, scale: 1.45, duration: 1 }, 0)
              .to('.sw-hero-inner', { opacity: 0, yPercent: -8, duration: 0.56 }, 0.22)
              .fromTo(
                '.sw-demo-inner',
                { opacity: 0, y: 40 },
                { opacity: 1, y: 0, duration: 0.55 },
                0.15,
              )
            return () => timeline.revert()
          },
          el,
        )
        stop = () => mm.revert()
      })
      .catch(() => {
        if (live) el.classList.add('sw-static')
      })
    return () => {
      live = false
      stop?.()
    }
  }, [])
  function scrollToDemo() {
    demo.current?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <div ref={root} className="sw-home">
      <Sky />
      <section className="sw-hero" aria-labelledby="sw-title">
        <div className="sw-hero-inner">
          <div className="sw-intro">
            <div className="sw-eyebrow">
              <Sparkles size={18} />
              AI for freelancers
            </div>
            <h1 id="sw-title">
              Clear scope.
              <br />
              <span>Better briefs.</span>
            </h1>
            <p>
              Turn client messages into project briefs, spot scope changes and get approval before you
              start.
            </p>
            <div className="sw-actions">
              <button type="button" className="sw-cta" onClick={start}>
                Get Started <ArrowRight />
              </button>
              <button type="button" className="sw-ghost" onClick={scrollToDemo}>
                Try an example <ArrowDown />
              </button>
            </div>
          </div>
          <GlassBrief />
        </div>
        <button
          type="button"
          className="sw-scroll"
          onClick={scrollToDemo}
          aria-label="Scroll to interactive example"
        >
          <ChevronDown />
        </button>
      </section>
      <section className="sw-demo" ref={demo} aria-label="Interactive example">
        <div className="sw-demo-inner">
          <div>
            <div className="sw-eyebrow">
              <Sparkles size={18} />
              Interactive example
            </div>
            <h2>{active.title}</h2>
            <p>{active.description}</p>
            <div className="sw-steps" role="group" aria-label="Example steps">
              {stages.map(({ label, icon: Icon }, i) => (
                <button
                  key={label}
                  aria-pressed={step === i}
                  onClick={() => {
                    setStep(i)
                    setDone(false)
                  }}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <article className="sw-paper" aria-live="polite">
            <div className="sw-paper-top">
              <active.icon />
              {active.label}
              <span>0{step + 1} / 03</span>
            </div>
            <div key={step}>
              <h3>{active.heading}</h3>
              <p>{active.content}</p>
            </div>
            {done ? (
              <>
                <div className="sw-done" role="status">
                  <Check /> Sample approved
                </div>
                <div className="sw-actions">
                  <button className="sw-cta" onClick={start}>
                    Get Started <ArrowRight />
                  </button>
                  <button
                    className="sw-reset"
                    onClick={() => {
                      setDone(false)
                      setStep(0)
                    }}
                  >
                    <RotateCcw /> Replay
                  </button>
                </div>
              </>
            ) : (
              <button
                className="sw-cta"
                onClick={() => (step === 2 ? setDone(true) : setStep(step + 1))}
              >
                {active.action}
                {step === 2 ? <Check /> : <ArrowRight />}
              </button>
            )}
          </article>
        </div>
      </section>
    </div>
  )
}
