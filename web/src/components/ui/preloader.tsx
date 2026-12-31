import { useEffect, useState, useSyncExternalStore } from 'react'
import './preloader.css'

// Greeting sequence and curved reveal adapted from the supplied 21st.dev
// Preloader component by @info-mdshakeeb. Native CSS keeps the same animation
// without downloading the workspace's general-purpose animation library.
const words = ['Hello', 'Bonjour', 'Ciao', 'Olà', 'やあ', 'Hallå', 'Guten tag', 'হ্যালো']
const motionQuery = '(prefers-reduced-motion: reduce)'
const getReducedMotion = () => window.matchMedia(motionQuery).matches
function subscribeReducedMotion(notify: () => void) {
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

interface PreloaderProps {
  onComplete: () => void
}

export default function Preloader({ onComplete }: PreloaderProps) {
  const [index, setIndex] = useState(0)
  const [isExiting, setIsExiting] = useState(false)
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false)

  useEffect(() => {
    if (reducedMotion) {
      onComplete()
      return
    }

    // Advance only after the preceding greeting has rendered, even on a slow device.
    if (isExiting) return
    const last = index === words.length - 1
    const timer = window.setTimeout(() => {
      if (last) setIsExiting(true)
      else setIndex((current) => current + 1)
    }, index === 0 || last ? 1000 : 150)
    return () => window.clearTimeout(timer)
  }, [index, isExiting, onComplete, reducedMotion])

  useEffect(() => {
    if (!isExiting || reducedMotion) return
    // Fallback if the browser interrupts the exit animation.
    const timer = window.setTimeout(onComplete, 1500)
    return () => window.clearTimeout(timer)
  }, [isExiting, onComplete, reducedMotion])

  useEffect(() => {
    if (reducedMotion) return
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = previousOverflow }
  }, [reducedMotion])

  if (reducedMotion) return null

  return (
    <div
      className={`scopewise-preloader${isExiting ? ' scopewise-preloader--exiting' : ''}`}
      role="status"
      aria-label="Welcome to ScopeWise"
      onAnimationEnd={(event) => {
        // Ignore the bubbling greeting/curve animation events.
        if (isExiting && event.target === event.currentTarget && event.animationName === 'scopewise-preloader-exit') onComplete()
      }}
    >
      <p className="scopewise-preloader__greeting" aria-hidden="true">
        <span className="scopewise-preloader__dot" />
        {words[index]}
      </p>
      {/* The white overlay supplies the rectangle. Scaling only its curved
          bottom strip reproduces the original quadratic path morph exactly. */}
      <svg
        className="scopewise-preloader__curve"
        viewBox="0 0 1000 300"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M1000 0 Q500 300 0 0 Z" fill="#F2FDFF" />
      </svg>
    </div>
  )
}
