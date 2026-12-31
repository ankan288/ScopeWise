import { useEffect, useState } from 'react'
import { CheckCircle2, X } from 'lucide-react'

export function Skeleton({ label }: { label: string }) {
  return (
    <div role="status" className="sw-loading">
      <span>{label}</span>
      <div aria-hidden="true" className="sw-blocks">
        {[0, 1, 2].map(i => <div key={i}><i /><i /><i /></div>)}
      </div>
    </div>
  )
}

export function useToast() {
  const [toast, setToast] = useState<{ message: string }>()
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 3400)
    return () => window.clearTimeout(timer)
  }, [toast])
  return {
    notify: (message: string) => setToast({ message }),
    notification: (
      <div className="sw-notices" role="status" aria-live="polite" aria-atomic="true">
        {toast && <div className="sw-toast">
          <CheckCircle2 aria-hidden="true" size={19} />
          {toast.message}
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(undefined)}>
            <X size={16} />
          </button>
        </div>}
      </div>
    ),
  }
}

export function useAppearance<T extends string>(key: string, values: readonly T[], fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key)
      return values.find(v => v === stored) ?? fallback
    } catch { return fallback }
  })
  function change(next: T) {
    setValue(next)
    try { localStorage.setItem(key, next) } catch { /* Session-only in private storage. */ }
  }
  return [value, change] as const
}
