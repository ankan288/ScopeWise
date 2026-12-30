import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  CircleHelp,
  RotateCcw,
  ArrowRight,
  Plus,
  TriangleAlert,
  CheckCircle2,
  FileText,
  ListChecks,
  History,
  MessagesSquare,
  Pencil,
  ChevronDown,
  Undo2,
  ShieldCheck,
  LockKeyhole,
  ArrowLeft,
  FlaskConical,
  X,
  Download,
  FolderKanban,
  GitCompare,
  ExternalLink,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import {
  Dialog,
  CopyButton,
  Editor,
  Entry,
  Guide,
  SourcePane,
  SourceLink,
} from './components'
import {
  blank,
  demo,
  labels,
  merged,
  resolve,
  openQuestions,
  questionList,
  nextSample,
  status,
  formatBrief,
  readinessScore,
  compareSnapshots,
  type Output,
  type Stage,
  type Snapshot,
  type Key,
  type Row,
  type Change,
  type ScopeCreepAlert,
  type ProjectSummary,
  type PendingApproval,
  type PortalData,
} from './domain'
import { exportBriefPdf } from './pdf'
import { ApiError, request } from './api'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'

type View = 'questions' | 'brief' | 'history'
type Mode = 'fixture' | 'manual' | 'live' | 'offline' | 'loading'
type Modal =
  | 'help'
  | 'reset'
  | 'approve'
  | 'discard'
  | 'conflict'
  | 'portal'
  | 'project_info'
  | null
const modeNames = {
  fixture: 'Demo mode',
  live: 'Gemini live',
  manual: 'Manual mode',
  offline: 'Offline review',
  loading: 'Connecting',
}
const goTop = () => window.scrollTo(0, 0)

function App() {
  const [mode, setMode] = useState<Mode>('loading')
  const [history, setHistory] = useState<Snapshot[]>([])
  const [stage, setStage] = useState<Stage | null>(null)
  const [text, setText] = useState('')
  const [reply, setReply] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<Modal>(null)
  const [view, setView] = useState<View>('questions')
  const [previous, setPrevious] = useState(0)
  const [active, setActive] = useState<Key>('scope')
  const [editor, setEditor] = useState<Key | null>(null)
  const [skip, setSkip] = useState<Key[]>([])
  const [waitUntil, setWait] = useState(0)
  const [projectId, setProjectId] = useState(
    () => 'proj-' + (crypto.randomUUID?.().slice(0, 8) || Date.now()),
  )
  const [dashboard, setDashboard] = useState(false)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>(
    [],
  )
  const [dashFilter, setDashFilter] = useState<
    'all' | 'pending' | 'ready' | 'approved' | 'draft'
  >('all')
  const [dashClient, setDashClient] = useState('all')
  const [dashQuery, setDashQuery] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [compareIdx, setCompareIdx] = useState<number | null>(null)
  const [portalToken, setPortalToken] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('portal'),
  )
  const [portalData, setPortalData] = useState<PortalData | null>(null)
  const [portalName, setPortalName] = useState('')
  const [portalComment, setPortalComment] = useState('')
  const [portalBusy, setPortalBusy] = useState(false)
  const [portalErr, setPortalErr] = useState('')
  const controller = useRef<AbortController | null>(null)
  const current = history.at(-1)
  const version = history.length + 1
  const messages = current?.messages || []
  const starting = !stage && (!current || reply)
  const isSample = (stage?.messages || messages)[0]?.text === demo[0].text
  const project =
    customTitle.trim() || (isSample ? 'Bakery website' : 'Website project')
  const dirty = !!(current || stage || text)
  const apimode = mode === 'offline' || mode === 'manual'
  const rows = stage?.rows || current?.decisions || []
  const unchanged =
    stage?.editOnly &&
    JSON.stringify(rows) === JSON.stringify(current?.decisions)
  const focus = rows.find((r) => r.field === active)
  const pending = stage?.suggestions.find((c) => c.field === active)
  const quotes = merged(focus?.evidence || [], pending?.evidence || [])
  const questions = openQuestions(rows)
  const localDraft: Snapshot = {
    messages: stage?.messages || [],
    version,
    decisions: rows,
    blockers: [],
    ready: false,
  }

  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 5000)
    request('/health', ctrl.signal)
      .then((r) => setMode(r.mode))
      .catch(() => setMode('offline'))
      .finally(() => clearTimeout(t))
    return () => ctrl.abort()
  }, [])
  useEffect(() => {
    if (!portalToken) {
      setPortalData(null)
      return
    }
    const ctrl = new AbortController()
    request('/v1/portal/' + portalToken, ctrl.signal)
      .then((d) => {
        setPortalData(d)
        setPortalErr('')
      })
      .catch((e) => setPortalErr(e.message || 'Approval link not found.'))
    return () => ctrl.abort()
  }, [portalToken])
  async function loadProjects() {
    const ctrl = new AbortController()
    try {
      const res = await request('/v1/projects', ctrl.signal)
      setProjects(res.projects || [])
      setPendingApprovals(res.pending_approvals || [])
    } catch {
      // Ignore if offline
    }
  }
  async function persistProject(
    nextHistory: Snapshot[],
    title: string,
    cName = clientName,
    cEmail = clientEmail,
  ) {
    if (mode === 'offline' || !nextHistory.length) return
    const ctrl = new AbortController()
    try {
      await request('/v1/projects', ctrl.signal, {
        id: projectId,
        title,
        client_name: cName,
        client_email: cEmail,
        history: nextHistory,
      })
    } catch {
      // Persistence is best-effort when API is offline
    }
  }
  async function openProject(id: string) {
    const ctrl = new AbortController()
    try {
      const p = await request('/v1/projects/' + id, ctrl.signal)
      setProjectId(p.id)
      setCustomTitle(p.title || '')
      setClientName(p.client_name || '')
      setClientEmail(p.client_email || '')
      setHistory(p.history || [])
      setStage(null)
      setReply(false)
      setText('')
      setDashboard(false)
      setView('brief')
      setPrevious(Math.max(0, (p.history?.length || 1) - 1))
      setCompareIdx(null)
      goTop()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open project.')
    }
  }
  async function removeProject(id: string) {
    const ctrl = new AbortController()
    try {
      await fetch('/v1/projects/' + id, { method: 'DELETE', signal: ctrl.signal })
      setProjects((prev) => prev.filter((p) => p.id !== id))
      setPendingApprovals((prev) => prev.filter((a) => a.project_id !== id))
    } catch {
      // Ignore
    }
  }
  async function openClientPortal() {
    if (!current) return
    const ctrl = new AbortController()
    try {
      await request('/v1/projects', ctrl.signal, {
        id: projectId,
        title: project,
        client_name: clientName,
        client_email: clientEmail,
        history,
      })
      const p = await request(
        '/v1/projects/' + projectId + '/portal',
        ctrl.signal,
        { version: current.version },
      )
      setPortalToken(p.token)
      setModal('portal')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create portal link.')
    }
  }
  async function submitPortalResponse(action: 'approve' | 'request_changes') {
    if (!portalToken || !portalName.trim()) {
      setPortalErr('Enter your name before submitting.')
      return
    }
    setPortalBusy(true)
    setPortalErr('')
    const ctrl = new AbortController()
    try {
      const updated = await request(
        '/v1/portal/' + portalToken + '/respond',
        ctrl.signal,
        { action, client_name: portalName.trim(), comment: portalComment.trim() },
      )
      setPortalData(updated)
      if (action === 'approve' && current?.version === updated.version) {
        setHistory((prev) =>
          prev.map((s) =>
            s.version === updated.version ? updated.snapshot : s,
          ),
        )
      }
    } catch (e) {
      setPortalErr(e instanceof Error ? e.message : 'Could not submit response.')
    } finally {
      setPortalBusy(false)
    }
  }
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirty) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function cancel() {
    controller.current?.abort()
    controller.current = null
    setBusy(false)
    setError('')
  }
  function discard() {
    cancel()
    setStage(null)
    setEditor(null)
    setText('')
    setReply(false)
    setModal(null)
    goTop()
  }
  function reset() {
    discard()
    setHistory([])
    setView('questions')
    setActive('scope')
    setSkip([])
    setPrevious(0)
    setCompareIdx(null)
    setDashboard(false)
    setCustomTitle('')
    setClientName('')
    setClientEmail('')
    setProjectId('proj-' + (crypto.randomUUID?.().slice(0, 8) || Date.now()))
  }
  async function run(
    path: string,
    payload: object,
    apply: (data: any) => void,
    failed: (error: ApiError) => void,
  ) {
    if (controller.current) return
    const ctrl = new AbortController()
    controller.current = ctrl
    setBusy(true)
    setError('')
    const timer = setTimeout(() => ctrl.abort(), 45000)
    const request_id = crypto.randomUUID?.() || Date.now().toString()
    try {
      const data = await request(path, ctrl.signal, { ...payload, request_id })
      if (controller.current !== ctrl) return
      if (data.request_id !== request_id) throw new Error()
      apply(data)
    } catch (e) {
      if (controller.current !== ctrl) return
      const err =
        e instanceof ApiError
          ? e
          : new ApiError(
              'No verified response from the server. Your work is still here.',
              0,
            )
      if (err.code === 429) setWait(Date.now() + err.wait * 1000)
      failed(err)
    } finally {
      clearTimeout(timer)
      if (controller.current === ctrl) {
        controller.current = null
        setBusy(false)
      }
    }
  }
  function analyze(manual: boolean) {
    if (mode === 'loading')
      return setError('Please wait for the connection check.')
    if (!text.trim())
      return setError('Enter a message or load the bakery example.')
    if ([...text].length > 4000)
      return setError('Shorten this message to 4,000 characters or fewer.')
    const next = [...messages, { id: 'm' + messages.length, text }]
    if (
      next.length > 10 ||
      next.reduce((n, m) => n + [...m.text].length, 0) > 16000
    )
      return setError(
        'Session limit reached. Copy your brief before starting over.',
      )
    function review(out?: Output, notice = '', creep: ScopeCreepAlert[] = []) {
      setStage({
        messages: next,
        rows: current?.decisions || blank(),
        suggestions: out?.changes || [],
        warnings: out?.warnings || [],
        scopeCreep: creep,
        notice,
        checked: false,
        editOnly: false,
      })
      setActive(out?.changes[0]?.field || 'scope')
      setError('')
      goTop()
    }
    if (manual)
      return review(
        undefined,
        'Manual review · Select a decision to enter its value and source evidence.',
      )
    if (Date.now() < waitUntil)
      return setError('Please wait before retrying, or choose manual review.')
    run(
      '/v1/analyze',
      {
        base_version: version - 1,
        messages: next,
        current: current?.decisions || [],
      },
      (out) => {
        if (out.base_version !== version - 1 || !Array.isArray(out.changes))
          throw new Error()
        review(out)
        if (next.length > 1 && current?.decisions) {
          const scCtrl = new AbortController()
          request('/v1/scope-creep', scCtrl.signal, {
            request_id: crypto.randomUUID?.() || Date.now().toString(),
            messages: next,
            current: current.decisions,
          })
            .then((sc) => {
              if (sc?.alerts?.length) {
                setStage((prev) =>
                  prev ? { ...prev, scopeCreep: sc.alerts } : prev,
                )
              }
            })
            .catch(() => {})
        }
      },
      (err) =>
        [413, 422].includes(err.code)
          ? setError(err.message)
          : review(undefined, err.message),
    )
  }
  function editExisting(key?: Key) {
    setStage({
      messages,
      rows,
      suggestions: [],
      warnings: [],
      checked: false,
      notice: 'Edit decisions or questions, then save a new version.',
      editOnly: true,
    })
    setActive(key || 'scope')
    if (key) setEditor(key)
    goTop()
  }
  function decide(row: Row) {
    if (!stage || busy) return
    const updated = resolve(stage, row)
    setStage(updated)
    setActive(updated.suggestions[0]?.field || row.field)
    setEditor(null)
    setError('')
  }
  function accept(r: Row, c: Change) {
    if (c.status === 'disputed') {
      const evidence = merged(r.evidence, c.evidence)
      if (evidence.length < 2 || evidence.length > 4) return setEditor(r.field)
      return decide({
        ...r,
        value: null,
        evidence,
        status: 'disputed',
        question:
          r.field === 'commerce' && isSample
            ? 'Should deposits be accepted online, or should all payments stay offline?'
            : r.question,
      })
    }
    decide({
      ...r,
      value: c.value,
      evidence: c.evidence,
      status: c.status === 'unclear' ? 'unclear' : 'confirmed',
    })
  }
  function save() {
    if (!stage || unchanged || stage.suggestions.length || !stage.checked)
      return
    run(
      '/v1/check',
      { version, messages: stage.messages, decisions: stage.rows },
      (out) => {
        if (
          out.version !== version ||
          !Array.isArray(out.blockers) ||
          out.ready !== (out.blockers.length === 0)
        )
          throw new Error()
        const nextHistory = [
          ...history,
          {
            messages: stage.messages,
            decisions: stage.rows,
            version,
            ready: out.ready,
            blockers: out.blockers,
          },
        ]
        setHistory(nextHistory)
        persistProject(nextHistory, project)
        setStage(null)
        setSkip([])
        setReply(false)
        setText('')
        setView(out.ready ? 'brief' : 'questions')
        setPrevious(version - 1)
        setCompareIdx(null)
        setActive(out.blockers[0] || 'scope')
        goTop()
      },
      (e) => setError(e.message + ' Save again when the check is available.'),
    )
  }
  function approve() {
    if (!stage && !reply && current?.ready && !current.approved) {
      const nextHistory = history.map((s) =>
        s === current ? { ...s, approved: new Date().toISOString() } : s,
      )
      setHistory(nextHistory)
      persistProject(nextHistory, project)
    }
    setModal(null)
  }
  const nav: [View, string, typeof FileText][] = [
    ['questions', 'Questions', MessagesSquare],
    ['brief', 'Brief', FileText],
    ['history', 'History', History],
  ]
  const ordered = [...rows].sort(
    (a, b) =>
      Number(!!stage?.suggestions.some((c) => c.field === b.field)) -
      Number(!!stage?.suggestions.some((c) => c.field === a.field)),
  )
  const shown = (view === 'history' ? history[previous] : current)!

  return (
    <>
      <header>
        <div className="containerx between">
          <div className="logo">
            <img src="/mark.svg" alt="" />
            Scope<span>Wise</span>
          </div>
          <div className="flex gap-4 items-center">
            <span className={'mode ' + mode}>
              {mode === 'fixture' ? <FlaskConical /> : <i />}
              {modeNames[mode]}
            </span>
            {!portalToken && (
              <button
                className="headbtn"
                onClick={() => {
                  loadProjects()
                  setDashboard((d) => !d)
                }}
                aria-label="Projects"
              >
                <FolderKanban />
                <span>Projects</span>
              </button>
            )}
            <button
              className="headbtn"
              onClick={() => setModal('help')}
              aria-label="Help"
            >
              <CircleHelp />
              <span>Help</span>
            </button>
            {dirty && (
              <button
                className="headbtn"
                onClick={() => setModal('reset')}
                aria-label="Reset"
              >
                <RotateCcw />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="containerx">
        {portalToken && modal !== 'portal' ? (
          <section className="card" style={{ maxWidth: 760, margin: '0 auto' }}>
            <div className="between wrap gap-3 mb-4">
              <div>
                <p className="small">CLIENT APPROVAL PORTAL</p>
                <h1>{portalData?.title || 'Project brief'}</h1>
              </div>
              {portalData && (
                <span className={'chip ' + (portalData.status === 'approved' ? 'confirmed' : portalData.status === 'changes_requested' ? 'disputed' : 'pending')}>
                  {portalData.status === 'approved'
                    ? 'Approved'
                    : portalData.status === 'changes_requested'
                      ? 'Changes requested'
                      : 'Awaiting sign-off'}
                </span>
              )}
            </div>
            {portalErr && <p className="notice" role="alert">{portalErr}</p>}
            {portalData ? (
              <>
                <p className="sub">
                  Version {portalData.version} · Readiness{' '}
                  {readinessScore(portalData.snapshot.decisions).score}%
                </p>
                <div className="brief">
                  {formatBrief(portalData.snapshot, portalData.title)
                    .split('\n\n')
                    .slice(1)
                    .map((part, i) => {
                      const [h, ...rest] = part.split('\n')
                      return (
                        <div key={i}>
                          <h3>{h}</h3>
                          <p>{rest.join('\n')}</p>
                        </div>
                      )
                    })}
                </div>
                <div className="flex gap-3 flex-wrap mt-4">
                  <button
                    className="secondary"
                    onClick={() =>
                      exportBriefPdf(portalData.snapshot, portalData.title)
                    }
                  >
                    <Download />
                    Export PDF
                  </button>
                  {window.location.search.includes('portal=') ? null : (
                    <button
                      className="secondary"
                      onClick={() => setPortalToken(null)}
                    >
                      <ArrowLeft />
                      Back to workspace
                    </button>
                  )}
                </div>
                {portalData.status === 'pending' ? (
                  <div className="mt-6" style={{ borderTop: '1px solid #e6e7f0', paddingTop: 18 }}>
                    <h3>Sign off on Version {portalData.version}</h3>
                    <label>
                      Your name
                      <input
                        type="text"
                        placeholder="e.g. Asha Rao"
                        value={portalName}
                        onChange={(e) => setPortalName(e.target.value)}
                      />
                    </label>
                    <label>
                      Notes or requested changes (optional)
                      <textarea
                        rows={3}
                        placeholder="Add any approval notes or scope changes..."
                        value={portalComment}
                        onChange={(e) => setPortalComment(e.target.value)}
                      />
                    </label>
                    <div className="actions mt-4">
                      <button
                        className="secondary"
                        disabled={portalBusy}
                        onClick={() => submitPortalResponse('request_changes')}
                      >
                        Request changes
                      </button>
                      <button
                        className="primary"
                        disabled={portalBusy}
                        onClick={() => submitPortalResponse('approve')}
                      >
                        <ShieldCheck />
                        Approve Version {portalData.version}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="notice mt-6">
                    <b>
                      {portalData.status === 'approved'
                        ? `Approved by ${portalData.client_name}`
                        : `Changes requested by ${portalData.client_name}`}
                    </b>
                    {portalData.responded_at &&
                      ` on ${new Date(portalData.responded_at).toLocaleString()}.`}
                    {portalData.comment && ` Note: "${portalData.comment}"`}
                  </div>
                )}
              </>
            ) : (
              !portalErr && <p className="sub">Loading client portal…</p>
            )}
          </section>
        ) : dashboard ? (
          (() => {
            const uniqueClients = [
              ...new Set(
                projects.map((p) => p.client_name).filter(Boolean),
              ),
            ]
            const approvedCount = projects.filter(
              (p) => p.approved_version !== null,
            ).length
            const filtered = projects.filter((p) => {
              if (dashClient !== 'all' && p.client_name !== dashClient)
                return false
              if (dashFilter === 'pending' && !(p.pending_approvals || 0))
                return false
              if (dashFilter === 'ready' && (!p.ready || p.approved_version))
                return false
              if (dashFilter === 'approved' && !p.approved_version) return false
              if (dashFilter === 'draft' && p.ready) return false
              if (dashQuery.trim()) {
                const q = dashQuery.toLowerCase()
                return (
                  p.title.toLowerCase().includes(q) ||
                  p.client_name.toLowerCase().includes(q) ||
                  p.client_email.toLowerCase().includes(q)
                )
              }
              return true
            })
            return (
              <>
                <div className="heading between wrap gap-4">
                  <div>
                    <h1>Project dashboard</h1>
                    <p>
                      Manage clients, active briefs, and pending client
                      approvals.
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      className="secondary"
                      onClick={() => setDashboard(false)}
                    >
                      <ArrowLeft />
                      Back to workspace
                    </button>
                    <button
                      className="primary"
                      onClick={() => {
                        reset()
                        setDashboard(false)
                      }}
                    >
                      <Plus />
                      New project
                    </button>
                  </div>
                </div>
                <div className="kpi-grid">
                  <div className="card kpi-card">
                    <span className="small">Projects</span>
                    <b>{projects.length}</b>
                  </div>
                  <div className="card kpi-card">
                    <span className="small">Clients</span>
                    <b>{uniqueClients.length}</b>
                  </div>
                  <div className="card kpi-card">
                    <span className="small">Pending approvals</span>
                    <b>{pendingApprovals.length}</b>
                  </div>
                  <div className="card kpi-card">
                    <span className="small">Approved</span>
                    <b>{approvedCount}</b>
                  </div>
                </div>
                {!!pendingApprovals.length && (
                  <section className="card mt-4" aria-label="Pending approvals">
                    <h2 className="mb-3">
                      Pending client approvals ({pendingApprovals.length})
                    </h2>
                    <div className="pending-list">
                      {pendingApprovals.map((a) => (
                        <div className="pending-row" key={a.token}>
                          <div>
                            <b>
                              {a.project_title} · Version {a.version}
                            </b>
                            <p className="small">
                              {a.client_name || 'Unassigned client'}
                              {a.client_email ? ` (${a.client_email})` : ''} ·
                              Sent {new Date(a.created_at).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            <CopyButton
                              label="Copy link"
                              text={
                                window.location.origin + '/?portal=' + a.token
                              }
                            />
                            <button
                              className="primary"
                              onClick={() => {
                                setPortalToken(a.token)
                                setDashboard(false)
                              }}
                            >
                              <ExternalLink />
                              Open portal
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                <div className="dash-toolbar mt-6">
                  <input
                    type="search"
                    placeholder="Search projects or clients…"
                    value={dashQuery}
                    onChange={(e) => setDashQuery(e.target.value)}
                    aria-label="Search projects or clients"
                  />
                  <select
                    aria-label="Filter by client"
                    value={dashClient}
                    onChange={(e) => setDashClient(e.target.value)}
                  >
                    <option value="all">All clients</option>
                    {uniqueClients.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2 flex-wrap mt-3">
                  {(
                    [
                      ['all', 'All'],
                      ['pending', 'Pending approval'],
                      ['ready', 'Ready for review'],
                      ['approved', 'Approved'],
                      ['draft', 'Drafts'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      className={dashFilter === k ? 'primary' : 'secondary'}
                      onClick={() => setDashFilter(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!filtered.length ? (
                  <div className="card mt-4">
                    <p className="sub">
                      {projects.length
                        ? 'No projects match the current filter.'
                        : 'No saved projects yet. Save any version in the workspace and it will appear here automatically.'}
                    </p>
                  </div>
                ) : (
                  <div className="dash-grid">
                    {filtered.map((p) => (
                      <div className="card dash-card" key={p.id}>
                        <div className="between">
                          <div>
                            <h3>{p.title}</h3>
                            <p className="small">
                              {p.client_name || 'Unassigned client'}
                              {p.client_email ? ` · ${p.client_email}` : ''}
                            </p>
                          </div>
                          <span
                            className={
                              'chip ' +
                              (p.approved_version
                                ? 'confirmed'
                                : p.ready
                                  ? 'pending'
                                  : 'unclear')
                            }
                          >
                            {p.approved_version
                              ? `Approved v${p.approved_version}`
                              : p.ready
                                ? `Ready v${p.version}`
                                : `Draft v${p.version}`}
                          </span>
                        </div>
                        {(p.pending_approvals || 0) > 0 && (
                          <p className="small" style={{ color: '#92400e' }}>
                            {p.pending_approvals} pending client{' '}
                            {p.pending_approvals === 1 ? 'approval' : 'approvals'}
                          </p>
                        )}
                        <div>
                          <div className="between small mb-1">
                            <span>Readiness score</span>
                            <b>{p.score}%</b>
                          </div>
                          <div className="progress">
                            <div style={{ width: p.score + '%' }} />
                          </div>
                        </div>
                        <p className="small">
                          Updated {new Date(p.updated_at).toLocaleString()}
                        </p>
                        <div className="between mt-2">
                          <button
                            className="primary"
                            onClick={() => openProject(p.id)}
                          >
                            Open
                          </button>
                          <button
                            className="square"
                            aria-label={'Delete ' + p.title}
                            onClick={() => removeProject(p.id)}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          })()
        ) : starting ? (
          <>
            <div className="heading">
              {reply && (
                <button
                  className="plain mb-4"
                  onClick={() => (text ? setModal('discard') : discard())}
                >
                  <ArrowLeft />
                  Back to version {version - 1}
                </button>
              )}
              <h1>{reply ? 'Add a client reply' : 'Start a new brief'}</h1>
              <p>
                {reply
                  ? 'Compare new information with your saved scope. Approval is paused during review.'
                  : 'Turn a client’s message into a clear project brief you can both approve.'}
              </p>
            </div>
            <div className="layout intake">
              <Entry
                {...{ text, reply, busy, error }}
                live={mode === 'live'}
                sample={nextSample(messages)}
                setText={(s) => {
                  setText(s)
                  setError('')
                }}
                cancel={() =>
                  busy ? cancel() : text ? setModal('discard') : discard()
                }
                manual={apimode}
                analyze={analyze}
              />
              {reply && current ? (
                <SourcePane messages={messages} quotes={[]} />
              ) : (
                <Guide />
              )}
            </div>
            {mode === 'fixture' && (
              <div className="demotip">
                <FlaskConical />
                The bakery example includes guided suggestions. Other requests
                open in manual review.
              </div>
            )}
            {mode === 'offline' && (
              <p className="notice">
                The API is offline. You can prepare a draft, but saving requires
                a connection.
              </p>
            )}
          </>
        ) : stage ? (
          <>
            <div className="heading between wrap gap-4">
              <div aria-live="polite">
                <h1>
                  Review{' '}
                  {stage.editOnly
                    ? 'decisions'
                    : version === 1
                      ? 'the request'
                      : 'reply changes'}
                </h1>
                <p>
                  {project} · Draft {version} · {stage.suggestions.length}{' '}
                  suggestions left
                </p>
              </div>
              <button className="secondary" onClick={() => setModal('discard')}>
                <X />
                Discard draft
              </button>
            </div>
            <div className="layout workspace">
              <div>
                <SourcePane
                  reviewing
                  messages={stage.messages}
                  quotes={quotes}
                />
                {stage.notice && <p className="notice">{stage.notice}</p>}
                {!!stage.scopeCreep?.length && (
                  <div className="card creep-card" role="region" aria-label="Scope creep alerts">
                    <h3 className="flex items-center gap-2">
                      <ShieldAlert />
                      Scope creep detected ({stage.scopeCreep.length})
                    </h3>
                    {stage.scopeCreep.map((a) => (
                      <div className="creep-item" key={a.field}>
                        <div className="between gap-2">
                          <b>{labels[a.field]} · {a.summary}</b>
                          <span className={'sev ' + a.severity}>{a.severity}</span>
                        </div>
                        <p className="small mt-1">{a.impact}</p>
                        <p className="small mt-1">
                          Quote: “{a.evidence.quote}”
                        </p>
                        <button
                          className="plain mt-1"
                          onClick={() => {
                            setActive(a.field)
                            setEditor(a.field)
                          }}
                        >
                          Review {labels[a.field]}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {stage.warnings.map((w) => (
                  <p className="notice" key={w.field}>
                    {labels[w.field]} · {w.code.replaceAll('_', ' ')}. Check the
                    source manually.
                  </p>
                ))}
                <div className="card savepanel">
                  <h3>Save version {version}</h3>
                  {unchanged ? (
                    <p className="sub">Make a change to save a new version.</p>
                  ) : stage.suggestions.length > 0 ? (
                    <p className="sub">Review each suggestion before saving.</p>
                  ) : (
                    <label className="tick my-4">
                      <input
                        type="checkbox"
                        checked={stage.checked}
                        disabled={busy}
                        onChange={(e) =>
                          setStage({ ...stage, checked: e.target.checked })
                        }
                      />
                      I checked the full message, including any gaps or
                      conflicting details.
                    </label>
                  )}
                  {error && (
                    <p className="notice" role="alert">
                      {error}
                    </p>
                  )}
                  <button
                    className="primary w-full"
                    disabled={
                      busy ||
                      unchanged ||
                      !stage.checked ||
                      !!stage.suggestions.length
                    }
                    onClick={save}
                  >
                    {busy ? 'Checking…' : 'Save version ' + version}
                    <ArrowRight />
                  </button>
                  <div className="mt-3 flex gap-3 flex-wrap">
                    <CopyButton
                      label="Copy draft"
                      text={formatBrief(localDraft, project, true)}
                      className="plain"
                    />
                    {stage.notice && !stage.editOnly && (
                      <button
                        className="plain"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              'Return to the message and discard unsaved review edits?',
                            )
                          ) {
                            setStage(null)
                            setError('')
                            goTop()
                          }
                        }}
                      >
                        <Undo2 />
                        Back to message
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <section
                className="card decisions"
                id="decision-list"
                tabIndex={-1}
              >
                <h2>
                  <ListChecks />
                  Decisions{' '}
                  <span className="muted small">{rows.length} fields</span>
                </h2>
                {ordered.map((r) => {
                  const c = stage.suggestions.find((x) => x.field === r.field)
                  const open = r.field === active
                  return (
                    <div
                      className={'decision ' + (open ? 'active' : '')}
                      key={r.field}
                    >
                      <button
                        className="rowtitle"
                        aria-expanded={open}
                        onClick={() => setActive(r.field)}
                      >
                        <span>{labels[r.field]}</span>
                        <span className={'chip ' + (c ? 'pending' : r.status)}>
                          {c ? 'Review' : r.status}
                        </span>
                        <ChevronDown className={open ? 'rotate-180' : ''} />
                      </button>
                      {open && (
                        <div className="detail">
                          <div className="between">
                            <h4>{r.priority} priority</h4>
                            <SourceLink />
                          </div>
                          {r.value && (
                            <p>
                              <b>{c ? 'Previous' : 'Confirmed'}</b> · {r.value}
                            </p>
                          )}
                          {c?.value && (
                            <p>
                              <b>Proposed</b> · {c.value}
                            </p>
                          )}
                          {(c || r.status !== 'confirmed') && (
                            <p>{r.question}</p>
                          )}
                          {c && <p className="small">{c.reason}</p>}
                          {quotes.map((q) => (
                            <blockquote key={q.source + q.quote}>
                              {q.source === 'm0'
                                ? 'Request'
                                : 'Reply ' + q.source.slice(1)}{' '}
                              · “{q.quote}”
                            </blockquote>
                          ))}
                          <div className="actions">
                            {c && (
                              <button
                                disabled={busy}
                                className="primary"
                                onClick={() => accept(r, c)}
                              >
                                <Check />
                                {c.status === 'pending_review'
                                  ? 'Confirm'
                                  : c.status === 'disputed'
                                    ? 'Mark disputed'
                                    : 'Keep open'}
                              </button>
                            )}
                            <button
                              disabled={busy}
                              className="secondary"
                              onClick={() => setEditor(r.field)}
                            >
                              <Pencil />
                              Edit
                            </button>
                            {c && (
                              <button
                                className="plain"
                                disabled={busy}
                                onClick={() =>
                                  c.status === 'disputed' ||
                                  r.status === 'confirmed'
                                    ? setModal('conflict')
                                    : decide(r)
                                }
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
                {stage.suggestions.length === 0 && (
                  <a className="jump mt-4" href="#sources">
                    Back to source & save
                  </a>
                )}
              </section>
            </div>
          </>
        ) : (
          current && (
            <>
              <div className="heading between wrap gap-4">
                <div>
                  <div className="flex items-center gap-2 wrap">
                    <h1>{project}</h1>
                    <button
                      className="plain"
                      onClick={() => setModal('project_info')}
                      aria-label="Edit project and client details"
                    >
                      <Pencil />
                      {clientName ? clientName : 'Assign client'}
                    </button>
                  </div>
                  <p aria-live="polite">
                    Version {current.version} ·{' '}
                    {current.ready
                      ? current.approved
                        ? 'Approved'
                        : 'Ready for client review'
                      : current.blockers.length +
                        ' open ' +
                        (current.blockers.length === 1
                          ? 'decision'
                          : 'decisions')}
                  </p>
                </div>
                <div className="flex gap-3 flex-wrap">
                  <button className="secondary" onClick={() => editExisting()}>
                    <Pencil />
                    Edit decisions
                  </button>
                  <button
                    className="primary"
                    disabled={messages.length >= 10}
                    onClick={() => {
                      setReply(true)
                      goTop()
                    }}
                  >
                    <Plus />
                    Add reply
                  </button>
                </div>
              </div>
              {messages.length >= 10 && (
                <p className="notice">
                  Ten messages reached. Copy the brief before starting a new
                  session.
                </p>
              )}
              <div className="layout workspace">
                <div>
                  <SourcePane
                    messages={shown?.messages || messages}
                    quotes={view === 'questions' ? quotes : []}
                  />
                  <section className="card savepanel">
                    <h3>
                      {view === 'history' ? 'v' + shown.version + ' · ' : ''}
                      {shown.ready ? <CheckCircle2 /> : <TriangleAlert />}
                      {shown.ready
                        ? 'No open blockers'
                        : shown.blockers.length +
                          ' blocking ' +
                          (shown.blockers.length === 1
                            ? 'decision'
                            : 'decisions')}
                    </h3>
                    <div className="between small mt-2 mb-1">
                      <span>Readiness score</span>
                      <b>{readinessScore(shown.decisions).score}%</b>
                    </div>
                    <div className="progress">
                      <div
                        style={{
                          width: readinessScore(shown.decisions).score + '%',
                        }}
                      />
                    </div>
                    <p className="small">
                      {shown.ready
                        ? shown.approved
                          ? 'External approval is recorded for this version.'
                          : 'Share this version and wait for explicit client approval.'
                        : shown.blockers.map((k) => labels[k]).join(' · ')}
                    </p>
                  </section>
                </div>
                <section className="card result">
                  <div className="tabs">
                    {nav.map(([key, name, Icon]) => (
                      <button
                        key={key}
                        className={view === key ? 'chosen' : ''}
                        onClick={() => setView(key)}
                      >
                        <Icon />
                        {name}
                      </button>
                    ))}
                  </div>
                  {view === 'questions' ? (
                    <>
                      <div className="between wrap gap-3">
                        <h2>Open questions</h2>
                        <CopyButton
                          text={questionList(rows, skip)}
                          label="Copy questions"
                        />
                      </div>
                      <p className="sub">
                        Select the questions to send in your client
                        conversation.
                      </p>
                      {!questions.length && (
                        <p className="notice">
                          All fields are confirmed. Open the brief to prepare it
                          for review.
                        </p>
                      )}
                      {questions.map((r) => (
                        <div className="qrow" key={r.field}>
                          <input
                            type="checkbox"
                            aria-label={'Include ' + labels[r.field]}
                            checked={!skip.includes(r.field)}
                            onChange={() =>
                              setSkip(
                                skip.includes(r.field)
                                  ? skip.filter((k) => k !== r.field)
                                  : [...skip, r.field],
                              )
                            }
                          />
                          <button
                            className="qtext"
                            onClick={() => setActive(r.field)}
                          >
                            <span>
                              {labels[r.field]} ·{' '}
                              {r.status === 'disputed'
                                ? 'Disputed'
                                : r.priority}
                            </span>
                            {r.question}
                          </button>
                          <button
                            className="square"
                            aria-label={'Edit ' + labels[r.field]}
                            onClick={() => editExisting(r.field)}
                          >
                            <Pencil />
                          </button>
                        </div>
                      ))}
                    </>
                  ) : (
                    shown && (
                      <>
                        {view === 'history' && (
                          <>
                            <label>
                              Saved versions
                              <select
                                value={previous}
                                onChange={(e) =>
                                  setPrevious(Number(e.target.value))
                                }
                              >
                                {history.map((h, i) => (
                                  <option key={i} value={i}>
                                    Version {i + 1} · {status(h)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <p className="sub">
                              Read-only snapshot · {shown.messages.length}{' '}
                              messages
                            </p>
                            {history.length >= 2 && (
                              <div className="mb-4">
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    setCompareIdx(
                                      compareIdx === null
                                        ? Math.max(0, previous - 1)
                                        : null,
                                    )
                                  }
                                >
                                  <GitCompare />
                                  {compareIdx === null
                                    ? 'Compare versions'
                                    : 'Hide comparison'}
                                </button>
                                {compareIdx !== null &&
                                  (() => {
                                    const baseSnap = history[compareIdx]
                                    const diff = compareSnapshots(
                                      baseSnap,
                                      shown,
                                    )
                                    const changed = diff.diffs.filter(
                                      (d) => d.changed,
                                    )
                                    return (
                                      <div className="mt-3">
                                        <label>
                                          Compare against
                                          <select
                                            value={compareIdx}
                                            onChange={(e) =>
                                              setCompareIdx(
                                                Number(e.target.value),
                                              )
                                            }
                                          >
                                            {history.map((h, i) => (
                                              <option key={i} value={i}>
                                                Version {h.version} · {status(h)}
                                              </option>
                                            ))}
                                          </select>
                                        </label>
                                        <p className="small">
                                          Readiness:{' '}
                                          <b>
                                            {diff.scoreDelta >= 0 ? '+' : ''}
                                            {diff.scoreDelta}%
                                          </b>{' '}
                                          · Blockers:{' '}
                                          <b>
                                            {diff.blockerDelta >= 0 ? '+' : ''}
                                            {diff.blockerDelta}
                                          </b>{' '}
                                          · {changed.length} changed{' '}
                                          {changed.length === 1
                                            ? 'field'
                                            : 'fields'}
                                        </p>
                                        <div className="diff-table">
                                          {changed.length === 0 ? (
                                            <p className="sub">
                                              No decision differences between v
                                              {baseSnap.version} and v
                                              {shown.version}.
                                            </p>
                                          ) : (
                                            changed.map((d) => (
                                              <div
                                                className="diff-row"
                                                key={d.field}
                                              >
                                                <b>{d.label}</b>
                                                <div className="diff-cols small">
                                                  <div>
                                                    <span className="muted">
                                                      v{baseSnap.version} (
                                                      {d.oldRow.status})
                                                    </span>
                                                    <p>
                                                      {d.oldRow.value || '—'}
                                                    </p>
                                                  </div>
                                                  <div>
                                                    <span className="muted">
                                                      v{shown.version} (
                                                      {d.newRow.status})
                                                    </span>
                                                    <p>
                                                      {d.newRow.value || '—'}
                                                    </p>
                                                  </div>
                                                </div>
                                              </div>
                                            ))
                                          )}
                                        </div>
                                      </div>
                                    )
                                  })()}
                              </div>
                            )}
                          </>
                        )}
                        <div className="between wrap gap-2">
                          <h2>
                            Version {shown.version} · {status(shown)}
                          </h2>
                          <div className="flex gap-2 flex-wrap">
                            <button
                              className="secondary"
                              onClick={() => exportBriefPdf(shown, project)}
                            >
                              <Download />
                              Export PDF
                            </button>
                            <CopyButton
                              label="Copy brief"
                              text={formatBrief(shown, project)}
                            />
                          </div>
                        </div>
                        <div className="brief">
                          {formatBrief(shown, project)
                            .split('\n\n')
                            .slice(1)
                            .map((part, i) => {
                              const [h, ...rest] = part.split('\n')
                              return (
                                <div key={i}>
                                  <h3>{h}</h3>
                                  <p>{rest.join('\n')}</p>
                                </div>
                              )
                            })}
                        </div>
                        {view === 'brief' && !current.approved && (
                          <div className="flex gap-3 flex-wrap items-center">
                            <button
                              disabled={!current.ready}
                              className="primary"
                              onClick={() => setModal('approve')}
                            >
                              <ShieldCheck />
                              Record approval
                            </button>
                            {current.ready && mode !== 'offline' && (
                              <button
                                className="secondary"
                                onClick={openClientPortal}
                              >
                                <ExternalLink />
                                Client portal
                              </button>
                            )}
                            {!current.ready && (
                              <p className="sub">
                                Resolve all blockers before recording approval.
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    )
                  )}
                </section>
              </div>
            </>
          )
        )}
      </main>
      <footer className="containerx between">
        <span>ScopeWise · Team Olympus</span>
        <span>
          <LockKeyhole />
          Session only · Copy before leaving
        </span>
      </footer>
      {editor && stage && (
        <Editor
          row={rows.find((r) => r.field === editor)!}
          messages={stage.messages}
          change={stage.suggestions.find((c) => c.field === editor)}
          close={() => setEditor(null)}
          save={decide}
        />
      )}
      {modal && (
        <Dialog
          title={
            modal === 'help'
              ? 'Using ScopeWise'
              : modal === 'approve'
                ? 'Record external approval?'
                : modal === 'portal'
                  ? 'Client approval portal'
                  : modal === 'project_info'
                    ? 'Project & client details'
                    : modal === 'reset'
                      ? 'Reset this session?'
                      : modal === 'conflict'
                        ? 'Keep the previous decision?'
                        : 'Discard unsaved work?'
          }
          close={() => {
            if (modal === 'portal' && !window.location.search.includes('portal=')) {
              setPortalToken(null)
            }
            setModal(null)
          }}
        >
          {modal === 'project_info' ? (
            <div className="help">
              <label>
                Project name
                <input
                  type="text"
                  placeholder="e.g. Bakery website"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
              </label>
              <label>
                Client name
                <input
                  type="text"
                  placeholder="e.g. Asha Rao / Sweet Crumb Bakery"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <label>
                Client email (optional)
                <input
                  type="email"
                  placeholder="e.g. asha@sweetcrumb.example"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                />
              </label>
              <div className="actions mt-4">
                <button className="secondary" onClick={() => setModal(null)}>
                  Cancel
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    persistProject(
                      history,
                      customTitle.trim() || project,
                      clientName,
                      clientEmail,
                    )
                    setModal(null)
                  }}
                >
                  Save details
                </button>
              </div>
            </div>
          ) : modal === 'portal' && portalToken ? (
            <div className="help">
              <p>
                Share this link with your client so they can review Version{' '}
                {current?.version}, download the PDF, and approve or request
                changes directly.
              </p>
              <input
                type="text"
                readOnly
                value={window.location.origin + '/?portal=' + portalToken}
                onFocus={(e) => e.target.select()}
              />
              <div className="actions mt-4">
                <CopyButton
                  label="Copy portal link"
                  text={window.location.origin + '/?portal=' + portalToken}
                />
                <button
                  className="primary"
                  onClick={() => setModal(null)}
                >
                  <ExternalLink />
                  Open portal preview
                </button>
              </div>
            </div>
          ) : modal === 'help' ? (
            <div className="help">
              <p>
                <b>1. Start with fictional text.</b> In demo mode load the
                bakery request, then use “Load next reply” for each step. In
                live mode Gemini proposes facts and checks their meaning.
              </p>
              <p>
                <b>2. Review every change.</b> Confirm supported facts. For
                manual entry use Edit, choose Confirmed, enter your
                interpretation and select its exact passage. Mark contradictions
                disputed with both quotes.
              </p>
              <p>
                <b>3. Save and share.</b> Copy open questions, paste replies and
                review each version. Record approval only after sign-off outside
                the app. A new version needs fresh approval.
              </p>
              <p>
                All drafts live in this tab. Copy your work before refreshing.
                The app never sends messages to clients.
              </p>
            </div>
          ) : (
            <>
              <p>
                {modal === 'approve'
                  ? 'Only continue if the client explicitly approved version ' +
                    current?.version +
                    ' outside ScopeWise. This records your confirmation in this session.'
                  : modal === 'reset'
                    ? 'All messages, drafts and approval records in this tab will be cleared.'
                    : modal === 'conflict'
                      ? 'Only reject this suggestion if you checked both sources and the earlier decision still applies. An unresolved conflict must stay disputed.'
                      : 'Unsaved text and decisions will be lost. The previous saved version stays unchanged.'}
              </p>
              <div className="actions mt-6">
                <button className="secondary" onClick={() => setModal(null)}>
                  Cancel
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    if (modal === 'approve') approve()
                    else if (modal === 'reset') reset()
                    else if (modal === 'conflict' && focus) {
                      decide(focus)
                      setModal(null)
                    } else discard()
                  }}
                >
                  {modal === 'approve'
                    ? 'Client approved this version'
                    : modal === 'reset'
                      ? 'Reset session'
                      : modal === 'conflict'
                        ? 'Keep previous decision'
                        : 'Discard'}
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
