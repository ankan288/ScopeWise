import './workspace.css'
import { checkedAnalysis, fallbackAllowed, limitedChanges, limitedNotice, retrySuggestions } from './limitedAnalysis'
import { inspectRequest, software } from './requirements'
import { intakeRows, reviewLabel, reviewQuestion, prioritize, suggestionCount, scopeParts, selectedScope } from './review'
import { Skeleton, useAppearance, useToast } from './Feedback'
import Attachments from './Attachments'
import Intake from './Intake'
import Impact from './Impact'
import { useState, useRef, useEffect } from 'react'
import { MotionConfig } from 'motion/react'
import {
  KpiTile,
  ThemePicker,
  type CorbelTheme,
} from '@/components/ui/corbel-primitives'
import {
  ProjectFilters,
  type ProjectFilter,
} from '@/components/ui/filters'
import { UserDropdown } from '@/components/ui/user-dropdown'
import {
  Check,
  CircleHelp,
  Users,
  Clock,
  Search,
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
  UserCircle,
  GitCompare,
  ExternalLink,
  ShieldAlert,
  Trash2,
  LogOut,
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
import { PUBLIC_PATHS, publicPageFromPath } from './publicRoutes'
import type { AuthUser } from './AuthPages'
import {
  demo,
  labels,
  merged,
  resolve,
  openQuestions,
  questionList,
  nextSample,
  status,
  formatBrief,
  reviewTerms,
  readinessScore,
  compareSnapshots,
  portalLink,
  localLink,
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
import { ApiError, request, jobTimeout } from './api'

type View = 'questions' | 'brief' | 'history'
type Mode = 'fixture' | 'manual' | 'live' | 'offline' | 'limited' | 'loading'
type Modal =
  | 'help'
  | 'reset'
  | 'approve'
  | 'discard'
  | 'conflict'
  | 'portal'
  | 'project_info'
  | 'profile'
  | null
const modeNames = {
  fixture: 'Demo mode',
  live: 'AI live',
  manual: 'Manual mode',
  offline: 'Offline review',
  limited: 'Limited analysis',
  loading: 'Connecting',
}
function publicAppUrl() {
  try {
    const configured = import.meta.env.VITE_PUBLIC_APP_URL
    const url = new URL(configured || window.location.href)
    // Shared client portals should use the workspace URL, not an information page.
    if (!configured && publicPageFromPath(url.pathname) !== 'landing') {
      url.pathname = PUBLIC_PATHS.landing
    }
    if (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url.href
  } catch {
    // Fall back to the current deployment when the configured URL is invalid.
  }
  return window.location.href
}
const portalBaseUrl = publicAppUrl()
const goTop = () => window.scrollTo(0, 0)

type WorkspaceProps = {
  authUser: AuthUser | null
  portalToken: string | null
  setPortalToken: (token: string | null) => void
  onLogout: () => void
}

export default function Workspace({ authUser, portalToken, setPortalToken, onLogout }: WorkspaceProps) {
  const [invitations,setInvitations] = useState(false)
  const [inviteStatus,setInviteStatus] = useState('')
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNext, setPwNext] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')
  const [pwEditing, setPwEditing] = useState(false)
  const [userStatus, setUserStatus] = useState<'online' | 'focus' | 'offline'>('online')
  const [mode, setMode] = useState<Mode>('loading')
  const [history, setHistory] = useState<Snapshot[]>([])
  const draftKey = `scopewise.draft.${authUser?.id || 'local'}`
  const [stage, setStage] = useState<Stage | null>(null)
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(draftKey) || ''
    } catch {
      return ''
    }
  })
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
  const [liveUnavailable, setLiveUnavailable] = useState(false)
  useEffect(() => {
    if (!waitUntil) return
    const timer = window.setTimeout(() => setWait(0), Math.max(0, waitUntil - Date.now()))
    return () => window.clearTimeout(timer)
  }, [waitUntil])
  const [theme, setTheme] = useAppearance<CorbelTheme>('scopewise.theme', ['dark', 'light'],
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const { notify, notification } = useToast()
  const [loadingProjects, setLoadingProjects] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [undo, setUndo] = useState<{ before: Stage; after: Stage; field: Key } | null>(null)
  // Async scope checks can patch this draft without changing the reviewed rows.
  useEffect(() => {
    if (!stage || (undo && stage.rows !== undo.after.rows)) setUndo(null)
  }, [stage, undo])
  const [projectId, setProjectId] = useState(
    () => 'proj-' + (crypto.randomUUID?.() || Date.now()),
  )
  const [dashboard, setDashboard] = useState(false)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>(
    [],
  )
  const [dashFilters, setDashFilters] = useState<ProjectFilter[]>([])
  const [dashQuery, setDashQuery] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [compareIdx, setCompareIdx] = useState<number | null>(null)
  const [portalData, setPortalData] = useState<PortalData | null>(null)
  const [feedback, setFeedback] = useState<PortalData | null>(null)
  const [details, setDetails] = useState({ title: '', name: '', email: '' })
  const [projectError, setProjectError] = useState('')
  const [working, setWorking] = useState(false)
  const [portalName, setPortalName] = useState('')
  const [days,setDays]=useState(7)
  const [items,setItems]=useState<Record<string,{note:string,verdict:string}>>({})
  const [portalComment, setPortalComment] = useState('')
  const [portalBusy, setPortalBusy] = useState(false)
  const [portalErr, setPortalErr] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)
  const scopeAttempt = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const current = history.at(-1)
  const version = (current?.version || 0) + 1
  const messages = current?.messages || []
  const starting = !stage && (!current || reply)
  const isSample = (stage?.messages || messages)[0]?.text === demo[0].text
  const application = software.test(stage?.messages[0]?.text || messages[0]?.text || text)
  const project =
    customTitle.trim() || (isSample ? 'Bakery website' : application ? 'Software project' : 'Website project')
  const dirty = !!(stage || text || working)
  const limited = stage?.analysisFailed && mode !== 'fixture'
  const rows = stage?.rows || current?.decisions || []
  const notes = stage?.notes ?? current?.notes ?? []
  const unchanged =
    stage?.editOnly &&
    JSON.stringify(notes) === JSON.stringify(current?.notes ?? []) &&
    JSON.stringify(rows) === JSON.stringify(current?.decisions)
  const focus = rows.find((r) => r.field === active)
  const pending = stage?.suggestions.find((c) => c.field === active)
  const quotes = merged(focus?.evidence || [], pending?.evidence || [])
  const editing = stage?.suggestions.find(c => c.field === editor)
  const editingParts = editing && (mode === 'live' || limited) && !rows.find(r => r.field === editor)?.value
    ? scopeParts(editing) : []
  const editingSelection = editingParts.length ? selectedScope(editingParts, stage?.omittedScope ?? []) : null
  const questions = openQuestions(rows)
  const localDraft: Snapshot = {
    messages: stage?.messages || [],
    version,
    decisions: rows,
    notes,
    blockers: [],
    ready: false,
  }

  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 5000)
    request('/health', ctrl.signal)
      .then((r) => {
        setInvitations(Boolean(r.invitations))
        setMode(r.mode === 'live' ? (r.live_ready === false ? 'limited' : 'live') :
          r.mode === 'manual' || r.mode === 'fixture' ? r.mode : 'offline')
      })
      .catch(() => setMode('offline'))
      .finally(() => clearTimeout(t))
    return () => ctrl.abort()
  }, [])
  useEffect(() => {
    setPortalData(null)
    setPortalName('')
    setItems({})
    setPortalComment('')
    setPortalErr('')
    if (!portalToken) return
    if (!/^[a-zA-Z0-9_-]+$/.test(portalToken)) {
      setPortalErr('This approval link is incomplete. Ask for a new link.')
      return
    }
    const ctrl = new AbortController()
    request('/v1/portal/' + portalToken, ctrl.signal)
      .then((d) => {
        if (ctrl.signal.aborted) return
        setPortalData(d)
        setPortalErr('')
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setPortalErr(
            e instanceof ApiError && e.code === 404
              ? 'Approval link not found on this server. Ask the project owner for the current link.'
              : 'Could not reach the approval service. Check the connection and try again.',
          )
      })
    return () => ctrl.abort()
  }, [portalToken])
  async function projectAction(action: () => Promise<void>) {
    if (working) return
    setWorking(true)
    setProjectError('')
    try {
      await action()
    } catch (e) {
      setProjectError(
        e instanceof ApiError
          ? e.message
          : 'Unable to reach project storage. Check the connection and retry.',
      )
    } finally {
      setWorking(false)
    }
  }
  useEffect(()=>{
    if(!current?.ready || current.approved || feedback || dirty || reply || modal || dashboard || portalToken || view!=='brief') return
    const ctrl=new AbortController()
    const timer=setInterval(async()=>{
      if(document.hidden)return
      try{
        const p=await request('/v1/projects/'+projectId,ctrl.signal)
        if(ctrl.signal.aborted || p.version!==current.version)return
        const response=p.portals.find((r:PortalData)=>r.version===p.version && r.status==='changes_requested')
        if(response)setFeedback(response)
        if(p.history.at(-1)?.approved)setHistory(p.history)
      }catch{/* Manual refresh remains available if a background check fails. */}
    },10000)
    return ()=>{clearInterval(timer);ctrl.abort()}
  },[current,projectId,dirty,feedback,reply,modal,dashboard,portalToken,view])
  async function loadProjects() {
    setLoadingProjects(true)
    try {
      await projectAction(async () => {
        const res = await request('/v1/projects', AbortSignal.timeout(30000))
        setProjects(res.projects)
        setPendingApprovals(res.pending_approvals)
      })
    } finally {
      setLoadingProjects(false)
    }
  }
  async function persistProject(
    nextHistory: Snapshot[],
    signal: AbortSignal,
    info = { title: project, name: clientName, email: clientEmail },
  ): Promise<Snapshot[]> {
    const saved = await request('/v1/projects', signal, {
      id: projectId,
      title: info.title,
      client_name: info.name,
      client_email: info.email,
      history: nextHistory,
    })
    if (
      !saved.history ||
      saved.id !== projectId ||
      saved.version !== nextHistory.at(-1)?.version
    )
      throw new ApiError('Project save could not be verified. Please retry.', 0)
    return saved.history
  }
  function saveDetails() {
    projectAction(async () => {
      const info = {
        title:
          details.title.trim() ||
          (isSample ? 'Bakery website' : application ? 'Software project' : 'Website project'),
        name: details.name.trim(),
        email: details.email.trim(),
      }
      const saved = await persistProject(
        history,
        AbortSignal.timeout(30000),
        info,
      )
      setHistory(saved)
      setCustomTitle(info.title)
      setClientName(info.name)
      setClientEmail(info.email)
      notify('Project details saved')
      setModal(null)
    })
  }
  function openProject(id: string) {
    if (
      (text || stage) &&
      !window.confirm('Discard the unsaved draft and open this project?')
    )
      return
    projectAction(async () => {
      const p = await request('/v1/projects/' + id, AbortSignal.timeout(30000))
      cancel()
      setProjectId(p.id)
      setCustomTitle(p.title)
      setClientName(p.client_name)
      setClientEmail(p.client_email)
      setHistory(p.history)
      setFeedback(
        p.portals.find(
          (r: PortalData) =>
            r.version === p.version && r.status === 'changes_requested',
        ) || null,
      )
      setSkip([])
      setActive(p.history.at(-1)?.blockers[0] || 'scope')
      setStage(null)
      setReply(false)
      setText('')
      setDashboard(false)
      setView('brief')
      setPrevious(p.history.length - 1)
      setCompareIdx(null)
      goTop()
    })
  }
  function removeProject(id: string) {
    if (
      !window.confirm(
        'Delete this saved project, its history and all its approval links?',
      )
    )
      return
    projectAction(async () => {
      // Keep both lists for recovery until the API confirms the deletion.
      setRemoving(true)
      setProjects(projects.filter(p => p.id !== id))
      setPendingApprovals(pendingApprovals.filter(a => a.project_id !== id))
      try {
        const res = await request('/v1/projects/' + id, AbortSignal.timeout(30000), undefined, 'DELETE')
        if (!res.deleted) throw new ApiError('Could not verify deletion. Refresh Projects to check.', 0)
        if (id === projectId) {
          reset()
          setDashboard(true)
        }
        if (projects.length === 1) {
          setDashFilters([])
          setDashQuery('')
        }
        notify('Project deleted')
      } catch (err) {
        setProjects(projects)
        setPendingApprovals(pendingApprovals)
        throw err
      } finally {
        setRemoving(false)
      }
    })
  }
  function openClientPortal() {
    setInviteStatus('')
    if (!current?.ready || current.approved || feedback) return
    projectAction(async () => {
      const p = await request(
        '/v1/projects/' + projectId + '/portal',
        AbortSignal.timeout(30000),
        { version: current.version, days },
      )
      setPortalToken(p.token)
      setModal('portal')
    })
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
        {
          action,
          client_name: portalName.trim(),
          items, comment: portalComment.trim(),
        },
      )
      setPortalData(updated)
      if (
        updated.project_id === projectId &&
        current?.version === updated.version
      ) {
        if (action === 'request_changes') setFeedback(updated)
        setHistory((prev) =>
          prev.map((s) =>
            s.version === updated.version ? updated.snapshot : s,
          ),
        )
      }
    } catch (e) {
      setPortalErr(
        e instanceof Error ? e.message : 'Could not submit response.',
      )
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
  useEffect(() => {
    if (stage || reply || history.length) return
    try {
      if (text) localStorage.setItem(draftKey, text)
      else localStorage.removeItem(draftKey)
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }, [draftKey, history.length, reply, stage, text])

  function discard() {
    cancel()
    setStage(null)
    setEditor(null)
    setText('')
    try {
      localStorage.removeItem(draftKey)
    } catch {
      // Ignore storage errors.
    }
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
    setPortalToken(null)
    setFeedback(null)
    setProjectError('')
    setCustomTitle('')
    setClientName('')
    setClientEmail('')
    setProjectId('proj-' + (crypto.randomUUID?.() || Date.now()))
  }
  async function run(
    path: string,
    payload: object,
    apply: (data: any, signal: AbortSignal) => void | Promise<void>,
    failed: (error: ApiError) => void,
  ) {
    if (controller.current) return
    const ctrl = new AbortController()
    controller.current = ctrl
    setBusy(true)
    setError('')
    const queued = path === '/v1/analyze'
    const timer = setTimeout(() => ctrl.abort(), queued ? jobTimeout : 120000)
    const request_id = crypto.randomUUID?.() || Date.now().toString()
    try {
      const data = await request(path, ctrl.signal, queued ? payload : { ...payload, request_id }, 'POST', authUser?.id)
      if (controller.current !== ctrl) return
      if (!queued && data.request_id !== request_id) throw new Error()
      await apply(data, ctrl.signal)
    } catch (e) {
      if (controller.current !== ctrl) return
      const err =
        e instanceof ApiError
          ? e
          : new ApiError(
              'No verified response from the server. Your work is still here.',
              0,
            )
      if (queued && err.code === 429) setWait(Date.now() + err.wait * 1000)
      failed(err)
    } finally {
      clearTimeout(timer)
      if (controller.current === ctrl) {
        controller.current = null
        setBusy(false)
      }
    }
  }
  async function checkScope(next: Stage['messages'], rulesOnly: boolean) {
    if (next.length < 2 || !current?.decisions) return
    const attempt = ++scopeAttempt.current
    const update = (patch: Partial<Stage>) => setStage(prev =>
      prev?.messages === next && attempt === scopeAttempt.current ? { ...prev, ...patch } : prev)
    update({ scopeChecking: true, rulesOnly })
    try {
      const request_id = crypto.randomUUID?.() || Date.now().toString()
      const sc = await request('/v1/scope-creep' + (rulesOnly ? '?rules_only=true' : ''),
        AbortSignal.timeout(20000), { request_id, messages: next, current: current.decisions })
      if (sc?.request_id !== request_id || !Array.isArray(sc.alerts)) throw new Error()
      const partial = !rulesOnly && mode === 'live' && sc.mode !== 'live'
      update({ scopeCreep: sc.alerts, scopeChecking: false,
        scopeError: partial ? 'Only basic scope checks ran. The AI check was unavailable.' : undefined })
    } catch (e) {
      update({ scopeChecking: false, scopeError: e instanceof ApiError && e.code === 429
        ? 'Scope check is busy. Try again in ' + e.wait + ' seconds.' : 'Scope check failed. Review changes before saving.' })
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
    function review(
      out?: Output,
      notice = '',
      creep: ScopeCreepAlert[] = [],
      analysisFailed = false,
    ) {
      setStage({
        messages: next,
        rows: prioritize(current?.decisions || intakeRows(next[0].text), next.map(m => m.text).join(' '), out?.changes),
        suggestions: out?.changes || [],
        warnings: out?.warnings || [],
        scopeCreep: creep,
        notice,
        checked: false,
        editOnly: false,
        analysisFailed,
      })
      setActive(out?.changes[0]?.field || 'scope')
      setError('')
      void checkScope(next, manual || analysisFailed)
      goTop()
    }
    function reviewLimited() {
      const changes = limitedChanges(next[next.length - 1], current?.decisions)
      review({request_id: 'local', base_version: version - 1, changes, warnings: []},
        limitedNotice, [], true)
    }
    if (manual)
      return review(
        undefined,
        'Manual review · Select a decision to enter its value and source evidence.',
      )
    if (mode === 'limited' || mode === 'offline' || (mode === 'live' && Date.now() < waitUntil))
      return reviewLimited()
    run(
      '/v1/analyze',
      {
        base_version: version - 1,
        messages: next,
        current: current?.decisions || [],
      },
      (out) => {
        out = checkedAnalysis(out, next, version - 1, mode === 'live')
        setLiveUnavailable(false)
        review(out)
      },
      (err) => {
        if (mode === 'live' && fallbackAllowed(err.code)) {
          setLiveUnavailable(true)
          return reviewLimited()
        }
        if (mode !== 'fixture' || [413, 422].includes(err.code)) return setError(err.message)
        review(undefined, err.message, [], true)
      },
    )
  }
  async function retryAnalysis() {
    if (!stage || busy || Date.now() < waitUntil) return
    if (stage.analysisFailed && !window.confirm(
      'Retry AI analysis? Reviewed decisions will stay. New suggestions may replace unchecked items.',
    )) return
    if (mode === 'limited' || mode === 'offline') {
      // Recheck availability without resubmitting a private message to a
      // different mode. Guard against a reset during the health request.
      const ctrl = new AbortController()
      controller.current = ctrl
      setBusy(true)
      try {
        const health = await request('/health', AbortSignal.any([ctrl.signal, AbortSignal.timeout(5000)]))
        if (controller.current !== ctrl) return
        if (health.mode !== 'live' || health.live_ready === false) throw new Error()
        setMode('live')
      } catch {
        if (controller.current === ctrl)
          setStage(prev => prev ? {...prev, notice: limitedNotice + ' Retry failed. Your draft is unchanged.'} : prev)
        return
      } finally {
        if (controller.current === ctrl) {
          controller.current = null
          setBusy(false)
        }
      }
    }
    const msgs = stage.messages
    run(
      '/v1/analyze',
      {
        base_version: version - 1,
        messages: msgs,
        current: current?.decisions || [],
      },
      (out) => {
        out = checkedAnalysis(out, msgs, version - 1, mode !== 'fixture')
        setLiveUnavailable(false)
        const suggestions = retrySuggestions(stage, out.changes)
        setUndo(null)
        setEditor(null)
        setStage({
          messages: msgs,
          notes,
          reviewed: stage.reviewed,
          rows: prioritize(stage.rows, msgs.map(m => m.text).join(' '), suggestions),
          suggestions,
          warnings: out.warnings || [],
          scopeCreep: [],
          notice: '',
          checked: false,
          editOnly: false,
          analysisFailed: false,
        })
        void checkScope(msgs, false)
        setActive(suggestions[0]?.field || 'scope')
        setError('')
      },
      (err) => {
        if (mode === 'live' && fallbackAllowed(err.code)) {
          setLiveUnavailable(true)
        }
        setStage((prev) =>
          prev ? { ...prev, notice: limitedNotice + (err.code === 401 ? ' Sign in again to retry. Copy your draft before leaving.' : ' Retry failed. Your draft is unchanged.'), analysisFailed: true } : prev,
        )
      },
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
    const updated = resolve(stage, row.field === 'commerce' && row.status !== 'missing' ? { ...row, priority: 'high' } : row)
    setUndo({ before: stage, after: updated, field: row.field })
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
            : c.question || r.question,
      })
    }
    decide({
      ...r,
      value: c.value,
      evidence: c.evidence,
      status: c.status === 'unclear' ? 'unclear' : 'confirmed',
      question: c.question || r.question,
    })
  }
  function save() {
    if (history.length >= 30)
      return setError(
        'This project has reached 30 versions. Copy your draft before starting a new project.',
      )
    if (!stage || unchanged || stage.suggestions.length || !stage.checked)
      return
    run(
      '/v1/check',
      { version, messages: stage.messages, decisions: stage.rows },
      async (out, signal) => {
        if (
          out.version !== version ||
          !Array.isArray(out.blockers) ||
          out.ready !== (out.blockers.length === 0)
        )
          throw new Error()
        const nextHistory = [
          ...history,
          {
            orders: current?.orders,
            messages: stage.messages,
            decisions: stage.rows,
            notes,
            version,
            ready: out.ready,
            blockers: out.blockers,
          },
        ]
        const saved = await persistProject(nextHistory, signal)
        if (signal.aborted) return
        // Clear only the draft we just saved, leaving newer edits in other tabs intact.
        if (!history.length) {
          try {
            if (localStorage.getItem(draftKey) === stage.messages[0]?.text)
              localStorage.removeItem(draftKey)
          } catch {
            // Storage can be unavailable in restricted browsers.
          }
        }
        setHistory(saved)
        notify('Version ' + version + ' saved')
        setFeedback(null)
        setProjectError('')
        setStage(null)
        setSkip([])
        setReply(false)
        setText('')
        setView(out.ready ? 'brief' : 'questions')
        setPrevious(nextHistory.length - 1)
        setCompareIdx(null)
        setActive(out.blockers[0] || 'scope')
        goTop()
      },
      (e) => setError(e.message + ' Save again when the check is available.'),
    )
  }
  function approve() {
    if (!stage && !reply && !feedback && current?.ready && !current.approved) {
      const nextHistory = history.map((s) =>
        s === current ? { ...s, approved: new Date().toISOString() } : s,
      )
      projectAction(async () =>
        setHistory(
          await persistProject(nextHistory, AbortSignal.timeout(30000)),
        ),
      )
    }
    setModal(null)
  }
  async function downloadPdf(snapshot: Snapshot, title: string) {
    if (pdfBusy) return
    setPdfBusy(true)
    const report = portalToken ? setPortalErr : setProjectError
    report('')
    try {
      const { exportBriefPdf } = await import('./pdf')
      exportBriefPdf(snapshot, title)
      notify('PDF prepared')
    } catch {
      report('Could not load PDF export. Check your connection and try again.')
    } finally {
      setPdfBusy(false)
    }
  }
  async function logout() {
    try {
      await request('/v1/auth/logout', AbortSignal.timeout(5000), {})
    } catch {
      // Clear local session even if the server is unreachable.
    }
    setProjects([])
    setPendingApprovals([])
    setDashFilters([])
    setDashQuery('')
    reset()
    onLogout()
  }
  const nav: [View, string, typeof FileText][] = [
    ['questions', 'Questions', MessagesSquare],
    ['brief', 'Brief', FileText],
    ['history', 'History', History],
  ]
  const sourceReview = inspectRequest(stage?.messages || messages, rows, stage?.suggestions)
  const noteIndex = (item: typeof sourceReview.items[number]) => notes.findIndex(n =>
    n.source === item.source && n.label === item.label && n.quote === item.quote)
  const gaps = sourceReview.items.filter(item => !item.covered && noteIndex(item) === -1)
  const sourcePanel = !isSample && sourceReview.items.length > 0 && (
    <>
      {sourceReview.risks.map(risk => <p key={risk} className="notice">{risk}</p>)}
      <details className="decision" style={{overflowWrap:"anywhere"}} open={sourceReview.items.some(i => ['Excluded','Optional','Conditional','Future scope','Disputed'].includes(i.kind))}>
        <summary className="rowtitle">Source review · {sourceReview.items.length} {sourceReview.items.length === 1 ? 'item' : 'items'} · {gaps.length} to check</summary>
        <div className="detail">
          <p className="small">Check these source notes against the decisions. Included notes appear separately in the brief and PDF. They do not approve features.</p>
          {sourceReview.items.map((item,i) => (
            <details key={item.source + '-' + i}>
              <summary><span style={{minWidth:0}}><b style={{whiteSpace:"nowrap"}}>{item.kind}</b> · {item.label}{noteIndex(item) >= 0 ? ' · Included' : !item.covered && ' · Check source'}</span></summary>
              {stage && <label className="tick">
                <input type="checkbox" checked={noteIndex(item) >= 0}
                  disabled={busy || (notes.length >= 100 && noteIndex(item) < 0)}
                  onChange={e => {
                    const {source, label, quote, kind} = item
                    setStage({...stage, checked:false, notes:e.target.checked
                      ? [...notes, {source, label, quote, kind}]
                      : notes.filter((_, j) => j !== noteIndex(item))})
                  }}/>
                Include as a source note
              </label>}
              <blockquote>{item.source} · “{item.quote}”</blockquote>
            </details>
          ))}
        </div>
      </details>
    </>
  )
  const ordered = [...rows].sort(
    (a, b) =>
      Number(!!stage?.suggestions.some((c) => c.field === b.field)) -
      Number(!!stage?.suggestions.some((c) => c.field === a.field)) ||
      ['high', 'medium', 'low'].indexOf(a.priority) - ['high', 'medium', 'low'].indexOf(b.priority),
  )
  const shown = (view === 'history' ? history[previous] : current)!

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-theme={theme}
        data-palette={portalToken ? 'forest' : 'slate'}
        className="cb relative isolate min-h-screen"
      >
        <header>
        <div className="containerx between">
          <div className="logo">
            <img src={portalToken ? '/mark-forest.svg' : '/mark-slate.svg'} width={40} height={40} alt="" />
            Scope<span>Wise</span>
          </div>
          <div className="workspace-nav">
            <span
              className={
                'mode ' +
                (mode === 'live' && liveUnavailable ? 'offline' : mode)
              }
            >
              {mode === 'fixture' ? <FlaskConical /> : <i />}
              {limited ? 'Limited analysis' : mode === 'live' && liveUnavailable
                ? 'AI unavailable'
                : modeNames[mode]}
            </span>
            {!portalToken && (
              <button
                className="headbtn"
                onClick={() => {
                  loadProjects()
                  setDashboard((d) => !d)
                }}
                disabled={busy || working}
                aria-label="Projects"
                aria-pressed={dashboard}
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
            {(current || dirty) && !portalToken && (
              <button
                className="headbtn"
                onClick={() => setModal('reset')}
                disabled={working}
                aria-label="Reset"
              >
                <RotateCcw />
                <span>Reset</span>
              </button>
            )}
            {authUser && !portalToken && (
              <>
                <UserDropdown
                  user={{
                    name: authUser.full_name,
                    username: authUser.email,
                    initials:
                      authUser.full_name
                        .trim()
                        .split(/\s+/)
                        .map((p) => p[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase() || 'U',
                    status: userStatus,
                  }}
                  selectedStatus={userStatus}
                  onStatusChange={(s) =>
                    setUserStatus(s as 'online' | 'focus' | 'offline')
                  }
                  onAction={(action) => {
                    if (action === 'profile' || action === 'change-password') {
                      setPwCurrent('')
                      setPwNext('')
                      setPwConfirm('')
                      setPwError('')
                      setPwSuccess('')
                      setPwEditing(action === 'change-password')
                      setModal('profile')
                    } else if (action === 'appearance') {
                      setTheme(theme === 'dark' ? 'light' : 'dark')
                    } else if (action === 'help') {
                      setModal('help')
                    } else if (action === 'logout') {
                      logout()
                    } else if (action === 'upgrade' || action === 'referrals') {
                      notify('Coming soon')
                    }
                  }}
                />
                <button
                  className="headbtn"
                  onClick={logout}
                  disabled={working}
                  aria-label="Log out"
                >
                  <LogOut />
                  <span>Log out</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      {notification}
      <main className="containerx sw-view" key={portalToken ? 'portal' : dashboard ? 'projects' : starting ? 'entry' : stage ? 'review' : view}>
        {projectError && !modal && !portalToken && (
          <p role="alert" className="notice">
            {projectError}
          </p>
        )}
        {portalToken && modal !== 'portal' ? (
          <section className="card client-review">
            <div className="between wrap gap-3 mb-4">
              <div>
                <p className="small">Client approval portal</p>
                <h1>{portalData?.title || 'Project brief'}</h1>
              </div>
              {portalData && (
                <span
                  className={
                    'chip ' +
                    (portalData.status === 'approved'
                      ? 'confirmed'
                      : portalData.status === 'changes_requested'
                        ? 'disputed'
                        : 'pending')
                  }
                >
                  {portalData.status === 'approved'
                    ? 'Approved'
                    : portalData.status === 'superseded'
                      ? 'Superseded'
                      : portalData.status === 'changes_requested'
                        ? 'Changes requested'
                        : 'Awaiting sign-off'}
                </span>
              )}
            </div>
            {portalErr && (
              <p className="notice" role="alert">
                {portalErr}
              </p>
            )}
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
                    disabled={pdfBusy}
                    onClick={() =>
                      downloadPdf(portalData.snapshot, portalData.title)
                    }
                  >
                    <Download />
                    {pdfBusy ? 'Preparing PDF…' : 'Export PDF'}
                  </button>
                  {window.location.search.includes('portal=') ? null : (
                    <button
                      className="secondary"
                      disabled={portalBusy}
                      onClick={() => setPortalToken(null)}
                    >
                      <ArrowLeft />
                      Back to workspace
                    </button>
                  )}
                </div>
                {portalData.status === 'superseded' ? (
                  <p className="notice">
                    This version is closed. Ask the owner for the current link.
                  </p>
                ) : portalData.status === 'pending' ? (
                  <div className="sign-off">
                    <h3>Sign off on Version {portalData.version}</h3>
                    <label>
                      Your name
                      <input
                        type="text"
                        maxLength={120}
                        placeholder="e.g. Asha Rao"
                        value={portalName}
                        onChange={(e) => setPortalName(e.target.value)}
                      />
                    </label>
                    <details className="my-3"><summary>Review individual requirements</summary>
                      {portalData.snapshot.decisions.filter(r=>r.status==='confirmed').map(({field,value})=>{
                        const item=items[field]||{note:'',verdict:'Comment'}
                        return <div key={field} className="my-3"><strong>{labels[field]}</strong><p>{reviewTerms(portalData.snapshot)[field] || value}</p>
                          <select aria-label={labels[field]+' decision'} value={items[field]?.verdict||''} onChange={e=>{const copy={...items};if(e.target.value)copy[field]={...item,verdict:e.target.value};else delete copy[field];setItems(copy)}}>
                            <option value="">Skip</option><option>Accept</option><option>Revise</option><option>Comment</option>
                          </select>
                          <input aria-label={labels[field]+' note'} placeholder="Optional comment" maxLength={240} value={item.note} onChange={e=>setItems({...items,[field]:{...item,note:e.target.value}})}/>
                        </div>
                      })}
                    </details>
                    <label>
                      Notes or requested changes (optional)
                      <textarea
                        rows={3}
                        maxLength={2000}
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
              !portalErr && <Skeleton label="Loading client portal…" />
            )}
          </section>
        ) : dashboard ? (
          (() => {
            const uniqueClients = [
              ...new Set(projects.map((p) => p.client_name).filter(Boolean)),
            ]
            const approvedCount = projects.filter(
              (p) => p.approved_version !== null,
            ).length
            const filtered = projects.filter((p) => {
              const pStatus = p.changes_requested ? "Changes requested" :
                (p.pending_approvals || 0) > 0
                  ? 'Pending approval'
                  : p.approved_version !== null
                    ? 'Approved'
                    : p.ready
                      ? 'Ready for review'
                      : 'Draft'
              const pClient = p.client_name || 'Unassigned client'
              const pReadiness =
                p.score >= 90
                  ? '90%+ Ready'
                  : p.score >= 50
                    ? '50–89% In progress'
                    : 'Under 50% Early'

              for (const f of dashFilters) {
                if (!f.value.length) continue
                const actual =
                  f.type === 'Status'
                    ? pStatus
                    : f.type === 'Client'
                      ? pClient
                      : pReadiness
                const matches =
                  f.type === 'Status' && f.value.includes('Pending approval')
                    ? (p.pending_approvals || 0) > 0 || f.value.includes(pStatus)
                    : f.value.includes(actual)
                if (f.operator === 'is not' ? matches : !matches) return false
              }
              if (dashQuery.trim()) {
                const q = dashQuery.trim().toLowerCase()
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
                      Open a brief or check who still needs to sign off.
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
                      className={projects.length ? "primary" : "secondary"}
                      disabled={working}
                      onClick={() => {
                        if (
                          (stage || text) &&
                          !window.confirm('Discard your unsaved work?')
                        )
                          return
                        reset()
                        setDashboard(false)
                      }}
                    >
                      <Plus />
                      New project
                    </button>
                  </div>
                </div>
                {loadingProjects ? <Skeleton label="Loading projects…" /> : projectError && !projects.length ? (
                  <div className="card sw-empty">
                    <h2>Projects couldn’t load</h2>
                    <button className="secondary" onClick={loadProjects}>Try again</button>
                  </div>
                ) : <>
                {projects.length > 0 && <>
                  <dl className="kpi-grid" aria-label="Project totals">
                    <KpiTile label="Projects" value={projects.length} icon={<FolderKanban />} />
                    <KpiTile label="Clients" value={uniqueClients.length} icon={<Users />} />
                    <KpiTile label="Pending approvals" value={pendingApprovals.length} icon={<Clock />} />
                    <KpiTile label="Approved" value={approvedCount} icon={<ShieldCheck />} />
                  </dl>
                  <details className="metrics">
                    <summary>Approval and revision details</summary>
                    <p className="small">
                  {Math.round(100*approvedCount/projects.length)}% approved · {projects.filter(p=>p.changes_requested).length} awaiting changes · {projects.reduce((sum,p)=>sum+p.version-1,0)} revisions · {pendingApprovals.filter(p=>Date.parse(p.expires_at)-Date.now()<86400000).length} reviews due within 24 hours
                    </p>
                  </details>
                </>}
                {projects.length > 0 && <div className="project-tools">
                  <label className="project-search"><Search aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search projects or clients…"
                    value={dashQuery}
                    onChange={(e) => setDashQuery(e.target.value)}
                    aria-label="Search projects or clients"
                  /></label>
                  <ProjectFilters
                    filters={dashFilters}
                    setFilters={setDashFilters}
                    clients={projects.some(p=>!p.client_name) ? [...uniqueClients, 'Unassigned client'] : uniqueClients}
                  />
                </div>}
                {!filtered.length ? (
                  <div className="card mt-4 sw-empty">
                    <FolderKanban aria-hidden="true" size={32} />
                    <h2>{removing ? 'Deleting project…' : projects.length ? 'No projects match the current filter.' : 'No saved projects yet'}</h2>
                    {!removing && (projects.length ? <>
                      <p className="sub">Try a different client or remove your filters.</p>
                      <button className="secondary" onClick={() => { setDashQuery(''); setDashFilters([]) }}>Clear search and filters</button>
                    </> : <>
                      <p className="sub">Start with a client message. Your first saved brief will appear here.</p>
                      <button className="primary" onClick={() => setDashboard(false)}>
                        {stage || text || current ? 'Return to your draft' : 'Start a brief'} <ArrowRight />
                      </button>
                    </>)}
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
                              (p.changes_requested ? 'disputed' : p.approved_version
                                ? 'confirmed'
                                : p.ready
                                  ? 'pending'
                                  : 'unclear')
                            }
                          >
                            {p.changes_requested ? 'Changes requested' : p.approved_version
                              ? `Approved v${p.approved_version}`
                              : p.ready
                                ? `Ready v${p.version}`
                                : `Draft v${p.version}`}
                          </span>
                        </div>
                        {(p.pending_approvals || 0) > 0 && (
                          <p className="small" style={{ color: 'var(--pending-ink, #92400e)' }}>
                            {p.pending_approvals} pending client{' '}
                            {p.pending_approvals === 1
                              ? 'approval'
                              : 'approvals'}
                          </p>
                        )}
                        {!p.changes_requested && <div>
                          <div className="between small mb-1">
                            <span>Readiness score</span>
                            <b>{p.score}%</b>
                          </div>
                          <div className="progress">
                            <div style={{ width: p.score + '%' }} />
                          </div>
                        </div>}
                        <p className="small">
                          Updated {new Date(p.updated_at).toLocaleString()}
                        </p>
                        <div className="between mt-2">
                          <button
                            className="secondary"
                            disabled={working}
                            onClick={() => openProject(p.id)}
                          >
                            Open
                          </button>
                          <button
                            className="square"
                            aria-label={'Delete ' + p.title}
                            disabled={working}
                            onClick={() => removeProject(p.id)}
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {!!pendingApprovals.length && (
                  <section className="card mt-4" aria-label="Pending approvals">
                    {localLink(portalBaseUrl) && (
                      <p className="notice">
                        Local links work on this computer only. Use a hosted
                        workspace for remote review.
                      </p>
                    )}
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
                              Due {new Date(a.expires_at).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            <CopyButton
                              label="Copy link"
                              text={portalLink(portalBaseUrl, a.token)}
                            />
                            {a.client_email && <a className="secondary" href={'mailto:'+encodeURIComponent(a.client_email)+'?subject=Review%20reminder&body='+encodeURIComponent('Please review '+a.project_title+' by '+new Date(a.expires_at).toLocaleString()+' '+portalLink(portalBaseUrl,a.token))}>Draft reminder</a>}
                            <button className="secondary" disabled={working} onClick={()=>{
                              if(confirm('Disable this approval link?'))projectAction(async()=>{
                                await request('/v1/portal/'+a.token+'/revoke',AbortSignal.timeout(10000),{})
                                const res=await request('/v1/projects',AbortSignal.timeout(10000))
                                setProjects(res.projects);setPendingApprovals(res.pending_approvals)
                              })
                            }}>Revoke link</button>
                            <button
                              className="secondary"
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
                </>}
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
              <div className="compose">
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
                  manual={mode === 'manual'}
                  analyze={analyze}
                />
                {!busy && <Intake live={mode === 'live'} append={value => {setText(prev => [prev,value].filter(Boolean).join('\n'));setError('')}}/>}
              </div>
              {reply && current ? (
                <SourcePane messages={messages} quotes={[]} />
              ) : (
                <details className="brief-guide" open>
                  <summary>How it works</summary>
                  <Guide />
                </details>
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
                  {project} · Draft {version} · {limited && 'Limited analysis · '}{suggestionCount(stage.suggestions.length)}
                </p>
              </div>
              <div className="sw-actions">
              <button className="secondary" disabled={busy || !undo || undo.after.rows !== stage.rows}
                onClick={() => {
                  if (!undo || undo.after.rows !== stage.rows) return
                  setStage({ ...stage, rows: undo.before.rows, reviewed: undo.before.reviewed, suggestions: undo.before.suggestions, checked: false })
                  setActive(undo.field)
                  setUndo(null)
                  setError('')
                  notify('Last decision undone')
                }}>
                <Undo2 /> Undo decision
              </button>
              <button className="secondary" onClick={() => setModal('discard')}>
                <X />
                Discard draft
              </button>
              </div>
            </div>
            <div className="layout workspace">
              <div>
                <SourcePane
                  reviewing
                  messages={stage.messages}
                  quotes={quotes}
                />
                {stage.notice && (
                  <div className="notice between wrap gap-2">
                    <span role="status">{stage.notice}</span>
                    {stage.analysisFailed && mode !== 'fixture' && (
                      <button
                        className="secondary"
                        disabled={busy || waitUntil > 0}
                        onClick={retryAnalysis}
                      >
                        {waitUntil ? 'Retry after ' + new Date(waitUntil).toLocaleTimeString() : 'Retry analysis'}
                      </button>
                    )}
                  </div>
                )}
                {stage.scopeError && (
                  <div role="alert" className="notice between wrap gap-2">
                    <span>{stage.scopeError}</span>
                    <button className="secondary" disabled={busy || stage.scopeChecking}
                      onClick={() => checkScope(stage.messages, !!stage.rulesOnly)}>
                      Retry scope check
                    </button>
                  </div>
                )}
                {!!stage.scopeCreep?.length && (
                  <div
                    className="card creep-card"
                    role="region"
                    aria-label="Scope creep alerts"
                  >
                    <h3 className="flex items-center gap-2">
                      <ShieldAlert />
                      Scope creep detected ({stage.scopeCreep.length})
                    </h3>
                    {stage.scopeCreep.map((a) => (
                      <div className="creep-item" key={a.field}>
                        <div className="between gap-2">
                          <b>
                            {labels[a.field]} · {a.summary}
                          </b>
                          <span className={'sev ' + a.severity}>
                            {a.severity}
                          </span>
                        </div>
                        <p className="small mt-1">{a.impact}</p>
                        <p className="small mt-1">
                          Quote: “{a.evidence.quote}”
                        </p>
                        <div className="flex gap-3 flex-wrap mt-1">
                          <button
                            className="plain"
                            onClick={() => {
                              setActive(a.field)
                              setEditor(a.field)
                            }}
                          >
                            Review {labels[a.field]}
                          </button>
                          <button
                            className="plain"
                            onClick={() => {
                              const row = rows.find((r) => r.field === a.field)
                              if (!row) return
                              const evidence = merged(row.evidence, [a.evidence])
                              if (evidence.length >= 2 && evidence.length <= 4) {
                                decide({
                                  ...row,
                                  status: 'disputed',
                                  value: null,
                                  evidence,
                                })
                              } else {
                                setActive(a.field)
                                setEditor(a.field)
                              }
                            }}
                          >
                            Flag dispute
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {stage.warnings.map((w) => (
                  <p className="notice" key={w.field}>
                    {labels[w.field]} · {w.code === 'unsupported'
                      ? 'The message does not support this proposal.'
                      : w.code === 'ambiguous_source'
                        ? 'The same words appear more than once.'
                        : 'The quote could not be matched to the message.'} Check the original wording.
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
                    className={stage.suggestions.length ? "secondary w-full" : "primary w-full"}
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
                      text={(limited ? limitedNotice + '\n\n' : '') + formatBrief(localDraft, project, true)}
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
                aria-labelledby="decision-title"
                tabIndex={-1}
              >
                <h2 id="decision-title">
                  <ListChecks />
                  Decisions{' '}
                  <span className="muted small">{rows.length} fields</span>
                </h2>
                {sourcePanel}
                {ordered.map((r) => {
                  const c = stage.suggestions.find((x) => x.field === r.field)
                  const open = r.field === active
                  const parts = c && (mode === 'live' || limited) && !r.value ? scopeParts(c) : []
                  const omitted = stage.omittedScope ?? []
                  const selection = parts.length ? selectedScope(parts, omitted) : null
                  return (
                    <div
                      className={'decision ' + (open ? 'active' : '')}
                      key={r.field}
                    >
                      <button
                        className="rowtitle"
                        aria-expanded={open}
                        aria-controls={open ? "decision-" + r.field : undefined}
                        onClick={() => setActive(r.field)}
                      >
                        <span>{application && r.field === 'scope' ? 'Application scope' : application && r.field === 'pages' ? 'Screens and workflows' : labels[r.field]}</span>
                        <span className={'chip ' + (c ? 'pending' : r.status)}>
                          {!c && stage.analysisFailed && !limited && r.status === 'missing'
                            ? 'Not analysed'
                            : reviewLabel(r, c)}
                        </span>
                        <ChevronDown className={open ? 'rotate-180' : ''} />
                      </button>
                      {open && (
                        <div className="detail" id={"decision-" + r.field}>
                          <div className="between">
                            <h4>{r.priority} priority</h4>
                            <SourceLink />
                          </div>
                          {r.value && (
                            <p>
                              <b>{c ? 'Previous' : 'Confirmed'}</b> · <span style={{whiteSpace:'pre-line'}}>{r.value}</span>
                            </p>
                          )}
                          {selection ? (
                            <fieldset className="grid gap-2">
                              <legend className="mb-2 font-semibold">Select requirements to confirm</legend>
                              {parts.map((part, i) => (
                                <label key={part.label} className="flex items-start gap-2">
                                  <input type="checkbox" disabled={busy}
                                    checked={!omitted.includes(i)}
                                    onChange={event => setStage({
                                      ...stage, checked: false,
                                      omittedScope: event.target.checked
                                        ? omitted.filter(index => index !== i)
                                        : [...omitted, i],
                                    })} />
                                  {part.label}
                                </label>
                              ))}
                            </fieldset>
                          ) : c?.value && (
                            <p>
                              <b>Proposed</b> · {c.value}
                            </p>
                          )}
                          {reviewLabel(r, c) !== 'Not applicable' && reviewQuestion(r, c) && <p>{reviewQuestion(r, c)}</p>}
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
                                disabled={busy || (!!selection && !selection.value)}
                                className="primary"
                                onClick={() => accept(r, selection ? { ...c, ...selection } : c)}
                              >
                                <Check />
                                {c.status === 'pending_review'
                                  ? selection ? 'Confirm selected' : 'Confirm'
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
                      disabled={working}
                      onClick={() => {
                        setProjectError('')
                        setDetails({
                          title: project,
                          name: clientName,
                          email: clientEmail,
                        })
                        setModal('project_info')
                      }}
                      aria-label="Edit project and client details"
                    >
                      <Pencil />
                      {clientName ? clientName : 'Assign client'}
                    </button>
                  </div>
                  <p aria-live="polite">
                    Version {current.version} ·{' '}
                    {feedback ? 'Changes requested' : current.ready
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
                  <button
                    className="secondary"
                    disabled={working}
                    onClick={() => editExisting()}
                  >
                    <Pencil />
                    Edit decisions
                  </button>
                  <button
                    className={view === 'brief' && current.ready && !current.approved && !feedback ? 'secondary' : 'primary'}
                    disabled={working || messages.length >= 10}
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
              {feedback && (
                <p className="notice">
                  Changes requested by {feedback.client_name} on version{' '}
                  {feedback.version}. {feedback.comment} Save a revision before
                  requesting sign-off again.{' '}
                  {feedback.comment && <button className="plain" onClick={()=>{ setText(feedback.comment || ''); setReply(true);goTop() }}>Review as reply</button>}
                </p>
              )}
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
                    {feedback && feedback.version===shown.version ? <p>Client revisions pending</p> : <>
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
                    </p></>}
                    {shown.approvalComment && <p className="whitespace-pre-wrap">Client notes · {shown.approvalComment}</p>}
                  </section>
                </div>
                <section className="card result">
                  <div className="tabs">
                    {nav.map(([key, name, Icon]) => (
                      <button
                        key={key}
                        aria-pressed={view === key}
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
                          <label className="question-toggle">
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
                          </label>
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
                                onChange={(e) => {
                                  setPrevious(Number(e.target.value))
                                  setCompareIdx(null)
                                }}
                              >
                                {history.map((h, i) => (
                                  <option key={i} value={i}>
                                    Version {h.version} · {status(h)}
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
                                        ? previous === 0
                                          ? 1
                                          : previous - 1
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
                                              <option
                                                disabled={i === previous}
                                                key={i}
                                                value={i}
                                              >
                                                Version {h.version} ·{' '}
                                                {status(h)}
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
                                                      <br />
                                                      {d.oldRow.priority} ·{' '}
                                                      {d.oldRow.question}
                                                    </p>
                                                  </div>
                                                  <div>
                                                    <span className="muted">
                                                      v{shown.version} (
                                                      {d.newRow.status})
                                                    </span>
                                                    <p>
                                                      {d.newRow.value || '—'}
                                                      <br />
                                                      {d.newRow.priority} ·{' '}
                                                      {d.newRow.question}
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
                              disabled={pdfBusy}
                              onClick={() => downloadPdf(shown, project)}
                            >
                              <Download />
                              {pdfBusy ? 'Preparing PDF…' : 'Export PDF'}
                            </button>
                            <CopyButton
                              label="Copy brief"
                              text={formatBrief(shown, project)}
                            />
                          </div>
                        </div>
                        {view === 'brief' && (
                          <button
                            className="plain mt-3"
                            disabled={working}
                            onClick={() => openProject(projectId)}
                          >
                            Refresh client response
                          </button>
                        )}
                          {view === 'brief' && (
                            <>
                            {sourcePanel}
                            <Impact
                              key={projectId + ':' + shown.version}
                              owner={authUser?.id || ''}
                              snapshot={shown}
                              title={project}
                              busy={working || history.length >= 30}
                              publish={(order) =>
                                projectAction(async () => {
                                  const next = {
                                    ...shown,
                                    version: shown.version + 1,
                                    approved: undefined,
                                    approvedBy: undefined,
                                    approvalComment: undefined,
                                    orders: [...(shown.orders || []), order],
                                  }
                                  const saved = await persistProject(
                                    [...history, next],
                                    AbortSignal.timeout(30000),
                                  )
                                  setHistory(saved)
                                  setPrevious(saved.length - 1)
                                  setFeedback(null)
                                  setCompareIdx(null)
                                })
                              }
                            />
                            <Attachments key={projectId} projectId={projectId} />
                            </>
                          )}
                        <div className="brief">
                          {formatBrief(shown, project, feedback?.version===shown.version)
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
                            {current.ready && !feedback && <label>New link expires in <select value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,3,7,14,30].map(d=><option key={d} value={d}>{d} days</option>)}</select></label>}
                            <button
                              disabled={!current.ready || !!feedback || working}
                              className="primary"
                              onClick={() => setModal('approve')}
                            >
                              <ShieldCheck />
                              Record approval
                            </button>
                            {current.ready &&
                              !feedback &&
                              mode !== 'offline' && (
                                <button
                                  className="secondary"
                                  disabled={working}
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
          Saved versions · Projects dashboard
        </span>
      </footer>
      {editor && stage && (
        <Editor
          row={rows.find((r) => r.field === editor)!}
          messages={stage.messages}
          change={editing && editingSelection ? { ...editing, ...editingSelection } : editing}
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
                  : modal === 'profile'
                    ? 'Profile & security'
                    : modal === 'project_info'
                      ? 'Project & client details'
                      : modal === 'reset'
                        ? 'Reset this session?'
                        : modal === 'conflict'
                          ? 'Keep the previous decision?'
                          : 'Discard unsaved work?'
          }
          close={() => {
            if (working || pwBusy) return
            if (
              modal === 'portal' &&
              !window.location.search.includes('portal=')
            ) {
              setPortalToken(null)
            }
            setModal(null)
          }}
        >
          {modal === 'profile' && authUser ? (
            <div className="help">
              <ThemePicker theme={theme} onTheme={setTheme} />
              <div
                className="card"
                style={{ padding: 14, marginBottom: 16, borderRadius: 12 }}
              >
                <div className="grid" style={{ gap: 12 }}>
                  <div>
                    <p className="small">Name</p>
                    <p style={{ fontWeight: 600 }}>{authUser.full_name}</p>
                  </div>
                  <div>
                    <p className="small">Email</p>
                    <p style={{ fontWeight: 600 }}>{authUser.email}</p>
                  </div>
                  <div>
                    <p className="small">Password</p>
                    <p style={{ fontWeight: 600, letterSpacing: '0.12em' }}>
                      ••••••••
                    </p>
                    {!pwEditing && (
                      <button
                        type="button"
                        className="secondary mt-2"
                        onClick={() => {
                          setPwError('')
                          setPwSuccess('')
                          setPwEditing(true)
                        }}
                      >
                        Change password
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {pwSuccess && (
                <p className="notice" role="status">
                  {pwSuccess}
                </p>
              )}
              {pwEditing ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    setPwError('')
                    setPwSuccess('')
                    if (!pwCurrent)
                      return setPwError('Enter your current password.')
                    if (
                      pwNext.length < 8 ||
                      !/[a-zA-Z]/.test(pwNext) ||
                      !/\d/.test(pwNext)
                    )
                      return setPwError(
                        'New password must be at least 8 characters and include a letter and a number.',
                      )
                    if (pwNext !== pwConfirm)
                      return setPwError('New passwords do not match.')
                    setPwBusy(true)
                    try {
                      const res = await request(
                        '/v1/auth/change-password',
                        AbortSignal.timeout(15000),
                        {
                          current_password: pwCurrent,
                          new_password: pwNext,
                        },
                      )
                      setPwCurrent('')
                      setPwNext('')
                      setPwConfirm('')
                      setPwEditing(false)
                      setPwSuccess(res.message || 'Password updated.')
                      notify('Password updated')
                    } catch (err) {
                      setPwError(
                        err instanceof Error
                          ? err.message
                          : 'Could not update password.',
                      )
                    } finally {
                      setPwBusy(false)
                    }
                  }}
                >
                  <h3 style={{ marginBottom: 8 }}>Change password</h3>
                  <label>
                    Current password
                    <input
                      type="password"
                      autoComplete="current-password"
                      disabled={pwBusy}
                      value={pwCurrent}
                      onChange={(e) => setPwCurrent(e.target.value)}
                    />
                  </label>
                  <label>
                    New password
                    <input
                      type="password"
                      autoComplete="new-password"
                      disabled={pwBusy}
                      value={pwNext}
                      onChange={(e) => setPwNext(e.target.value)}
                    />
                  </label>
                  <label>
                    Confirm new password
                    <input
                      type="password"
                      autoComplete="new-password"
                      disabled={pwBusy}
                      value={pwConfirm}
                      onChange={(e) => setPwConfirm(e.target.value)}
                    />
                  </label>
                  {pwError && (
                    <p className="notice" role="alert">
                      {pwError}
                    </p>
                  )}
                  <div className="actions mt-4">
                    <button
                      type="button"
                      className="secondary"
                      disabled={pwBusy}
                      onClick={() => {
                        setPwCurrent('')
                        setPwNext('')
                        setPwConfirm('')
                        setPwError('')
                        setPwEditing(false)
                      }}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary" disabled={pwBusy}>
                      {pwBusy ? 'Updating…' : 'Update password'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="actions mt-4">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setModal(null)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={working}
                    onClick={() => {
                      setModal(null)
                      logout()
                    }}
                  >
                    <LogOut />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          ) : modal === 'project_info' ? (
            <div className="help">
              <label>
                Project name
                <input
                  type="text"
                  placeholder="e.g. Bakery website"
                  maxLength={120}
                  value={details.title}
                  onChange={(e) =>
                    setDetails({ ...details, title: e.target.value })
                  }
                />
              </label>
              <label>
                Client name
                <input
                  type="text"
                  placeholder="e.g. Asha Rao / Sweet Crumb Bakery"
                  maxLength={120}
                  value={details.name}
                  onChange={(e) =>
                    setDetails({ ...details, name: e.target.value })
                  }
                />
              </label>
              <label>
                Client email (optional)
                <input
                  type="email"
                  placeholder="e.g. asha@sweetcrumb.example"
                  maxLength={160}
                  value={details.email}
                  onChange={(e) =>
                    setDetails({ ...details, email: e.target.value })
                  }
                />
              </label>
              {projectError && (
                <p className="notice" role="alert">
                  {projectError}
                </p>
              )}
              <div className="actions mt-4">
                <button
                  disabled={working}
                  className="secondary"
                  onClick={() => {
                    setProjectError('')
                    setModal(null)
                  }}
                >
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={working}
                  onClick={saveDetails}
                >
                  Save details
                </button>
              </div>
            </div>
          ) : modal === 'portal' && portalToken ? (
            <div className="help">
              <p>
                This link allows review of Version {current?.version}, download
                the PDF, and approve or request changes directly.
              </p>
              {localLink(portalBaseUrl) && (
                <p className="notice">
                  This link only works on this computer. For remote review, use
                  a hosted frontend connected to the same API and database.
                </p>
              )}
              <input
                aria-label="Approval link"
                type="text"
                readOnly
                value={portalLink(portalBaseUrl, portalToken)}
                onFocus={(e) => e.target.select()}
              />
              <div className="actions mt-4">
                <CopyButton
                  label="Copy portal link"
                  text={portalLink(portalBaseUrl, portalToken)}
                />
                {invitations && clientEmail && (
                  <button className="secondary" disabled={working || !!inviteStatus} onClick={()=>{
                    if (!confirm('Send this private review link to '+clientEmail+'?')) return
                    projectAction(async()=>{
                      await request('/v1/projects/'+projectId+'/invite/'+portalToken,AbortSignal.timeout(20000),{})
                      setInviteStatus('Invitation accepted by email provider.')
                    })
                  }}>Email review link</button>
                )}
                {inviteStatus && <p role="status">{inviteStatus}</p>}
                {projectError && <p role="alert">{projectError}</p>}
                <button className="primary" onClick={() => setModal(null)}>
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
                Saved versions stay on the server. Refreshing loses unsaved
                edits. The app never sends messages to clients.
              </p>
            </div>
          ) : (
            <>
              <p>
                {modal === 'approve'
                  ? 'Only continue if the client explicitly approved version ' +
                    current?.version +
                    ' outside ScopeWise. This saves your confirmation with the project.'
                  : modal === 'reset'
                    ? 'This clears your current workspace. Saved versions remain in Projects.'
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
      </div>
    </MotionConfig>
  )
}
