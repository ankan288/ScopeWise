import { Skeleton } from './Feedback'
import { Component, type ReactNode } from 'react'

export function PageLoading() {
  return <main className="containerx" style={{ paddingTop: 80 }}>
    <Skeleton label="Loading ScopeWise…" />
  </main>
}

/** Recover from failed asynchronous chunks (for example after a new deployment). */
export class PageLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <main className="containerx" style={{ paddingTop: 80, textAlign: 'center' }} role="alert">
      <p>ScopeWise could not load this page. Check your connection and try again.</p>
      <button type="button" className="secondary" onClick={() => window.location.reload()}>Reload page</button>
    </main> : this.props.children
  }
}
