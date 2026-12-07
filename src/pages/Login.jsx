import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/icons'

export function Login() {
  const { login, refreshUser } = useAuth()
  const [mode, setMode] = useState('signin') // 'signin' | 'register'

  // ---- Sign in state ----
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // ---- Register state ----
  const [name, setName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConfirm, setRegConfirm] = useState('')
  const [role, setRole] = useState('evaluator')
  const [regSections, setRegSections] = useState([])
  const [sections, setSections] = useState([])
  const [regError, setRegError] = useState('')
  const [regBusy, setRegBusy] = useState(false)
  const [regSuccess, setRegSuccess] = useState('')

  // Load the section list for the registration checklist.
  useEffect(() => {
    supabase
      .from('sections')
      .select('id, section_name')
      .eq('status', 'active')
      .order('section_name')
      .then(({ data }) => setSections(data || []))
  }, [])

  function toggleSection(id) {
    setRegSections((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    )
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email.trim(), password, remember)
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.')
    } finally {
      setBusy(false)
    }
  }

  async function register(e) {
    e.preventDefault()
    setRegError('')
    setRegSuccess('')
    if (!name.trim()) return setRegError('Full name is required.')
    if (regPassword.length < 6) return setRegError('Password must be at least 6 characters.')
    if (regPassword !== regConfirm) return setRegError('Passwords do not match.')
    setRegBusy(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: regEmail.trim(),
        password: regPassword,
      })
      if (error) throw error
      const newUser = data.user
      if (!newUser) throw new Error('Registration failed. Please try again.')

      // If there is no session, Supabase requires email confirmation first.
      // The profile cannot be saved without an active session (RLS), so
      // registration cannot complete until "Confirm email" is turned OFF.
      if (!data.session) {
        throw new Error(
          'Email confirmation is ON in Supabase. Turn OFF "Confirm email" ' +
            '(Supabase Dashboard → Authentication → Providers → Email), ' +
            'then register again.'
        )
      }

      const { error: profErr } = await supabase.from('profiles').insert({
        id: newUser.id,
        full_name: name.trim(),
        email: regEmail.trim(),
        role,
      })
      if (profErr) throw profErr

      // Assign the evaluator to their selected sections (one evaluator
      // may cover multiple sections).
      if (role === 'evaluator' && regSections.length) {
        const rows = regSections.map((section_id) => ({
          evaluator_id: newUser.id,
          section_id,
        }))
        const { error: assignErr } = await supabase
          .from('evaluator_assignments')
          .insert(rows)
        if (assignErr) throw assignErr
      }

      // Load the new profile so the user is signed in right away.
      await refreshUser()
      setRegSuccess('Account created — you are now signed in.')
    } catch (err) {
      setRegError(err.message || 'Registration failed.')
    } finally {
      setRegBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-head">
          <div className="logos">
            <img src="/assets/toledo-seal.png" alt="City of Toledo Official Seal" />
            <img src="/assets/cdrrmo-logo.png" alt="CDRRMO Logo" />
          </div>
          <h1>CDRRMO DARC Monitoring System</h1>
          <div className="lh-sub">City Disaster Risk Reduction and Management Office</div>
          <div className="lh-tag">City of Toledo, Cebu</div>
        </div>

        {/* Mode tabs */}
        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab ${mode === 'signin' ? 'on' : ''}`}
            onClick={() => setMode('signin')}
          >
            <Icon name="lock" size={15} /> Sign In
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'register' ? 'on' : ''}`}
            onClick={() => setMode('register')}
          >
            <Icon name="user" size={15} /> Register
          </button>
        </div>

        {mode === 'signin' ? (
          <form className="login-body" onSubmit={submit}>
            <p className="small muted" style={{ marginTop: 0 }}>
              Sign in to monitor daily DARC submission compliance across all CDRRMO sections.
            </p>

            {error && (
              <div className="alert alert-err mb">
                <Icon name="alert" size={18} />
                <span>{error}</span>
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="username"
                placeholder="you@cdrrmo.toledo.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="input-wrap">
                <input
                  id="password"
                  className="input"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="input-eye"
                  onClick={() => setShowPw(!showPw)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  <Icon name={showPw ? 'eyeOff' : 'eye'} size={18} />
                </button>
              </div>
            </div>

            <div className="field check-row">
              <input
                id="remember"
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <label htmlFor="remember" style={{ margin: 0, fontWeight: 500 }}>
                Remember my session on this device
              </label>
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form className="login-body" onSubmit={register}>
            <p className="small muted" style={{ marginTop: 0 }}>
              Create a new account. New evaluator accounts must be assigned sections by the
              Super Admin before they can monitor any section.
            </p>

            {regError && (
              <div className="alert alert-err mb">
                <Icon name="alert" size={18} />
                <span>{regError}</span>
              </div>
            )}
            {regSuccess && (
              <div className="alert alert-info mb">
                <Icon name="check" size={18} />
                <span>{regSuccess}</span>
              </div>
            )}

            <div className="field">
              <label htmlFor="reg-name">Full Name</label>
              <input
                id="reg-name"
                className="input"
                type="text"
                autoComplete="name"
                placeholder="e.g. Juan Dela Cruz"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="reg-email">Email address</label>
              <input
                id="reg-email"
                className="input"
                type="email"
                autoComplete="email"
                placeholder="you@cdrrmo.toledo.local"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="reg-role">Account Role</label>
              <select
                id="reg-role"
                className="select"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="evaluator">Section Evaluator</option>
                <option value="admin">Super Admin (City DRRM Officer)</option>
              </select>
              <div className="hint">
                Super Admin has full access to all sections and settings. Evaluators are
                restricted to sections assigned by the Super Admin.
              </div>
            </div>

            {role === 'evaluator' && (
              <div className="field">
                <label>Sections to Evaluate</label>
                <div className="hint" style={{ marginBottom: 6 }}>
                  Tick every section this evaluator will monitor (one evaluator can cover
                  multiple sections).
                </div>
                {sections.length === 0 ? (
                  <p className="muted small">No sections available yet.</p>
                ) : (
                  <div className="pick-list" style={{ maxHeight: 220 }}>
                    {sections.map((s) => (
                      <label key={s.id} className={`pick-row ${regSections.includes(s.id) ? 'on' : ''}`}>
                        <input
                          type="checkbox"
                          checked={regSections.includes(s.id)}
                          onChange={() => toggleSection(s.id)}
                        />
                        <span className="pick-name">{s.section_name}</span>
                        {regSections.includes(s.id) && <Icon name="check" size={15} />}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="field">
              <label htmlFor="reg-password">Password</label>
              <input
                id="reg-password"
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="reg-confirm">Confirm Password</label>
              <input
                id="reg-confirm"
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={regConfirm}
                onChange={(e) => setRegConfirm(e.target.value)}
                required
              />
            </div>

            <button className="btn btn-orange btn-block" type="submit" disabled={regBusy}>
              {regBusy ? 'Creating account…' : 'Create Account'}
            </button>

            <div className="alert alert-warn mt">
              <Icon name="alert" size={18} />
              <span>
                Open registration lets anyone create an account. For production, restrict this
                page or remove it — the original design issues accounts through the Super Admin only.
              </span>
            </div>
          </form>
        )}

        <div className="login-foot">
          Authorized personnel only. Accounts are issued and managed by the City DRRM Officer.
        </div>
      </div>
    </div>
  )
}
