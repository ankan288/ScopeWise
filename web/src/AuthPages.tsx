import { useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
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
  const [invalid, setInvalid] = useState('')
  function flag(field: string, message: string) {
    setInvalid(field)
    setError(message)
    document.getElementById(field)?.focus()
  }
  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setInvalid('')
    setError('')
    const cleanEmail = email.trim()
    if (!EMAIL_RE.test(cleanEmail)) {
      flag('auth-email', 'Enter a valid email address.')
      return
    }
    if (!password) {
      flag('auth-password', 'Enter your password.')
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

  return (
    <div className="auth-shell">
      <div className="auth-topbar containerx between">
        <button type="button" className="plain" onClick={onBackHome}>
          <ArrowLeft />
          Back to home
        </button>
        <div className="logo">
          <img src="/mark.svg" width={40} height={40} alt="" />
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

            <form onSubmit={handleSubmit} noValidate className="auth-form">
              <label>
                Email address
                <div className="input-icon-wrap">
                  <Mail className="input-icon" />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    id="auth-email"
                    aria-invalid={invalid === 'auth-email' && !!error}
                    aria-describedby={invalid === 'auth-email' && error ? 'auth-error' : undefined}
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
                </div>
                <div className="input-icon-wrap">
                  <LockKeyhole className="input-icon" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    id="auth-password"
                    aria-invalid={invalid === 'auth-password' && !!error}
                    aria-describedby={invalid === 'auth-password' && error ? 'auth-error' : undefined}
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
                <p id="auth-error" role="alert" className="notice auth-error">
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
  const [invalid, setInvalid] = useState('')
  function flag(field: string, message: string) {
    setInvalid(field)
    setError(message)
    document.getElementById(field)?.focus()
  }

  const pwError = password ? validatePassword(password) : ''
  const mismatchError =
    confirmPassword && password !== confirmPassword
      ? 'Passwords do not match.'
      : ''

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setInvalid('')
    setError('')
    const cleanName = fullName.trim()
    const cleanEmail = email.trim()

    if (!cleanName) {
      flag('auth-name', 'Enter your full name.')
      return
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      flag('auth-email', 'Enter a valid email address.')
      return
    }
    const strengthErr = validatePassword(password)
    if (strengthErr) {
      flag('auth-password', strengthErr)
      return
    }
    if (password !== confirmPassword) {
      flag('auth-confirm', 'Passwords do not match.')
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
          <img src="/mark.svg" width={40} height={40} alt="" />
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
                  id="auth-name"
                  aria-invalid={invalid === 'auth-name' && !!error}
                  aria-describedby={invalid === 'auth-name' && error ? 'auth-error' : undefined}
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
                  id="auth-email"
                  aria-invalid={invalid === 'auth-email' && !!error}
                  aria-describedby={invalid === 'auth-email' && error ? 'auth-error' : undefined}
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
                  id="auth-password"
                  aria-invalid={invalid === 'auth-password' && !!error}
                  aria-describedby={invalid === 'auth-password' && error ? 'auth-error' : undefined}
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
                  id="auth-confirm"
                  aria-invalid={invalid === 'auth-confirm' && !!error}
                  aria-describedby={invalid === 'auth-confirm' && error ? 'auth-error' : undefined}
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
              <p id="auth-error" role="alert" className="notice auth-error">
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
