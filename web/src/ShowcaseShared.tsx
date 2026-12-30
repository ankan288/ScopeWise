import { useEffect, useRef } from 'react'
import { AlertCircle, CheckCircle2, CircleHelp, MinusCircle } from 'lucide-react'
import './marketing-details.css'

/** Reveal cards progressively; the content is also visible without animation. */
export function useShowcaseReveal() {
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('showcase-revealed')
          observer.unobserve(entry.target)
        }
      }
    }, { threshold: 0.12 })
    root.current.querySelectorAll('[data-showcase-reveal]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return root
}

export type DecisionStatus = 'confirmed' | 'unclear' | 'missing' | 'disputed'
const statusIcons = {
  confirmed: CheckCircle2,
  unclear: CircleHelp,
  missing: MinusCircle,
  disputed: AlertCircle,
}
const statusText: Record<DecisionStatus, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  disputed: 'Disputed',
}

export function StatusPill({ status }: { status: DecisionStatus }) {
  const Icon = statusIcons[status]
  return <span className={`preview-status preview-status--${status}`}><Icon />{statusText[status]}</span>
}

