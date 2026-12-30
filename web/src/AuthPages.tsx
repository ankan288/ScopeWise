import { useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  User,
} from 'lucide-react'
import { ApiError, request } from './api'

export type AuthUser = {
  id: string
  full_name: string
  email: string
}

type AuthProps = {
  onSuccess: (user: AuthUser) => void
  onSwitch: () => void
  onBackHome: () => void
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function validatePassword(pw: string): string {
  if (pw.length < 8) return 'Password must be at least 8 characters long.'
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw))
    return 'Password must include at least one letter and one number.'
  return ''
}

export function LoginPage({ onSuccess, onSwitch, onBackHome }: AuthProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [forgotOpen, setForgotOpen] = useState(false)
  const [code,setCode]=useState('')
  const [replacement,setReplacement]=useState('')
  const [sent,setSent]=useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotBusy, setForgotBusy] = useState(false)
  const [forgotMsg, setForgotMsg] = useState('')
  const [forgotErr, setForgotErr] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const cleanEmail = email.trim()
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Enter a valid email address.')
      return
    }
    if (!password) {
      setError('Enter your password.')
      return
    }
    setBusy(true)
    try {
      const data = await request('/v1/auth/login', AbortSignal.timeout(15000), {
        email: cleanEmail,
        password,
      })
      onSuccess(data.user)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to log in right now. Check your connection and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault()
    setForgotErr('')
    setForgotMsg('')
    const cleanEmail = forgotEmail.trim()
    if (!EMAIL_RE.test(cleanEmail)) {
      setForgotErr('Enter a valid email address.')
      return
    }
    setForgotBusy(true)
    try {
      if(sent){
        await request('/v1/auth/reset-password',AbortSignal.timeout(15000),{token:code.trim(),new_password:replacement})
        setReplacement('');setCode('');setSent(false);setForgotOpen(false);setEmail(cleanEmail);setPassword('');setForgotMsg('')
        return
      }
      const res = await request(
        '/v1/auth/forgot-password',
        AbortSignal.timeout(15000),
        { email: cleanEmail },
      )
      setSent(true)
      setForgotMsg(
        res.message ||
          'If an account exists for that email, password reset instructions have been prepared.',
      )
    } catch (err) {
      setForgotErr(
        err instanceof ApiError
          ? err.message
          : 'Could not process the reset request. Please try again.',
      )
    } finally {
      setForgotBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-topbar containerx between">
        <button type="button" className="plain" onClick={onBackHome}>
          <ArrowLeft />
          Back to home
        </button>
        <div className="logo">
          <img src="/mark.svg" alt="" />
          Scope<span>Wise</span>
        </div>
      </div>

      <main className="auth-main">
        <section className="card auth-card" aria-label="Log in to ScopeWise">
          <div className="auth-header">
            <span className="auth-badge">
              <LockKeyhole />
              Workspace access
            </span>
            <h1>Welcome back</h1>
            <p>Log in to continue clarifying client requests and briefs.</p>
          </div>

          {!forgotOpen ? (
            <form onSubmit={handleSubmit} noValidate className="auth-form">
              <label>
                Email address
                <div className="input-icon-wrap">
                  <Mail className="input-icon" />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      setError('')
                    }}
                    disabled={busy}
                    required
                  />
                </div>
              </label>

              <label>
                <div className="between">
                  <span>Password</span>
                  <button
                    type="button"
                    className="plain auth-inline-link"
                    onClick={() => {
                      setForgotOpen(true)
                      setForgotEmail(email)
                      setForgotMsg('')
                      setForgotErr('')
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="input-icon-wrap">
                  <LockKeyhole className="input-icon" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setError('')
                    }}
                    disabled={busy}
                    required
                  />
                  <button
                    type="button"
                    className="pw-toggle"
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </label>

              {error && (
                <p role="alert" className="notice auth-error">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="primary auth-submit"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <Loader2 className="spin" />
                    Logging in…
                  </>
                ) : (
                  <>
                    Login
                    <ArrowRight />
                  </>
                )}
              </button>

              <p className="auth-switch">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  className="plain auth-inline-link"
                  onClick={onSwitch}
                >
                  Sign up
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleForgot} noValidate className="auth-form">
              <p className="small">
                Enter the email address for your account and we&apos;ll prepare
                password reset instructions.
              </p>
              <label>
                Email address
                <div className="input-icon-wrap">
                  <Mail className="input-icon" />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={forgotEmail}
                    onChange={(e) => {
                      setForgotEmail(e.target.value)
                      setForgotErr('')
                    }}
                    disabled={forgotBusy}
                    required
                  />
                </div>
              </label>

              {sent && <>
              <label>Reset code<input autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value)} /></label>
              <label>New password<input type="password" autoComplete="new-password" placeholder="At least 8 characters, letter & number" value={replacement} onChange={e=>setReplacement(e.target.value)} /></label>
              <button type="button" className="plain" onClick={()=>{setSent(false);setForgotMsg('');setCode('');setReplacement('')}}>Request another code</button>
              </>}
              {forgotErr && (
                <p role="alert" className="notice auth-error">
                  {forgotErr}
                </p>
              )}
              {forgotMsg && (
                <p role="status" className="notice auth-success">
                  <CheckCircle2 />
                  <span>{forgotMsg}</span>
                </p>
              )}

              <button
                type="submit"
                className="primary auth-submit"
                disabled={forgotBusy}
              >
                {forgotBusy ? (
                  <>
                    <Loader2 className="spin" />
                    Sending…
                  </>
                ) : (
                  sent ? 'Reset password' : 'Send reset instructions'
                )}
              </button>

              <p className="auth-switch">
                <button
                  type="button"
                  className="plain auth-inline-link"
                  onClick={() => setForgotOpen(false)}
                >
                  Back to login
                </button>
              </p>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}

export function RegisterPage({ onSuccess, onSwitch, onBackHome }: AuthProps) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pwError = password ? validatePassword(password) : ''
  const mismatchError =
    confirmPassword && password !== confirmPassword
      ? 'Passwords do not match.'
      : ''

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const cleanName = fullName.trim()
    const cleanEmail = email.trim()

    if (!cleanName) {
      setError('Enter your full name.')
      return
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Enter a valid email address.')
      return
    }
    const strengthErr = validatePassword(password)
    if (strengthErr) {
      setError(strengthErr)
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setBusy(true)
    try {
      const data = await request(
        '/v1/auth/register',
        AbortSignal.timeout(15000),
        {
          full_name: cleanName,
          email: cleanEmail,
          password,
        },
      )
      onSuccess(data.user)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to create your account right now. Please try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-topbar containerx between">
        <button type="button" className="plain" onClick={onBackHome}>
          <ArrowLeft />
          Back to home
        </button>
        <div className="logo">
          <img src="/mark.svg" alt="" />
          Scope<span>Wise</span>
        </div>
      </div>

      <main className="auth-main">
        <section
          className="card auth-card"
          aria-label="Create your ScopeWise account"
        >
          <div className="auth-header">
            <span className="auth-badge">
              <User />
              Get started
            </span>
            <h1>Create your account</h1>
            <p>
              Start turning vague client messages into clear, approvable project
              briefs.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="auth-form">
            <label>
              Full name
              <div className="input-icon-wrap">
                <User className="input-icon" />
                <input
                  type="text"
                  autoComplete="name"
                  placeholder="Asha Rao"
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value)
                    setError('')
                  }}
                  disabled={busy}
                  required
                />
              </div>
            </label>

            <label>
              Email address
              <div className="input-icon-wrap">
                <Mail className="input-icon" />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  maxLength={254}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setError('')
                  }}
                  disabled={busy}
                  required
                />
              </div>
            </label>

            <label>
              Password
              <div className="input-icon-wrap">
                <LockKeyhole className="input-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="At least 8 characters, letter & number"
                  maxLength={128}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setError('')
                  }}
                  disabled={busy}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </button>
              </div>
              {pwError ? (
                <span className="field-hint err">{pwError}</span>
              ) : (
                <span className="field-hint">
                  Use 8+ characters with at least one letter and one number.
                </span>
              )}
            </label>

            <label>
              Confirm password
              <div className="input-icon-wrap">
                <LockKeyhole className="input-icon" />
                <input
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    setError('')
                  }}
                  disabled={busy}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={
                    showConfirm ? 'Hide confirm password' : 'Show confirm password'
                  }
                  onClick={() => setShowConfirm((s) => !s)}
                >
                  {showConfirm ? <EyeOff /> : <Eye />}
                </button>
              </div>
              {mismatchError && (
                <span className="field-hint err">{mismatchError}</span>
              )}
            </label>

            {error && (
              <p role="alert" className="notice auth-error">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="primary auth-submit"
              disabled={busy}
            >
              {busy ? (
                <>
                  <Loader2 className="spin" />
                  Creating account…
                </>
              ) : (
                <>
                  Create Account
                  <ArrowRight />
                </>
              )}
            </button>

            <p className="auth-switch">
              Already have an account?{' '}
              <button
                type="button"
                className="plain auth-inline-link"
                onClick={onSwitch}
              >
                Log in
              </button>
            </p>
          </form>
        </section>
      </main>
    </div>
  )
}
