import { useEffect, useMemo, useState } from 'react'
import { Icon } from './icons'
import { CommandPalette } from './CommandPalette'
import { initials } from '../lib/utils'
import { supabase } from '../lib/supabase'
import { Modal, toast } from './ui'

function ChangePasswordModal({ onClose }) {
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (pw.length < 6) return toast('Password must be at least 6 characters.', 'err')
    if (pw !== confirm) return toast('Passwords do not match.', 'err')
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: pw })
      if (error) throw error
      toast('Password updated.')
      onClose()
    } catch (err) {
      toast(err.message || 'Failed to update password.', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Change Password" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field">
          <label>New Password</label>
          <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" />
        </div>
        <div className="field">
          <label>Confirm New Password</label>
          <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
        </div>
        <div className="modal-footer" style={{ border: 'none', padding: '10px 0 0', background: 'none' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Updating…' : 'Update Password'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

const ADMIN_NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { key: 'checklist', label: 'Daily DARC Monitoring', icon: 'clipboard' },
  { key: 'analytics', label: 'Analytics', icon: 'chart' },
  { key: 'sections', label: 'Sections', icon: 'layers' },
  { key: 'personnel', label: 'Personnel Management', icon: 'users' },
  { key: 'evaluators', label: 'Evaluator Management', icon: 'shield' },
  { key: 'history', label: 'Historical Records', icon: 'history' },
  { key: 'reports', label: 'Reports', icon: 'file' },
  { key: 'settings', label: 'System Settings', icon: 'settings' },
  { key: 'kiosk', label: 'Live Board (Kiosk)', icon: 'target' },
]

const EVAL_NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { key: 'checklist', label: 'Daily DARC Checklist', icon: 'clipboard' },
  { key: 'analytics', label: 'Analytics', icon: 'chart' },
  { key: 'personnel', label: 'Personnel', icon: 'users' },
  { key: 'history', label: 'Submission History', icon: 'history' },
  { key: 'reports', label: 'Section Reports', icon: 'file' },
  { key: 'kiosk', label: 'Live Board (Kiosk)', icon: 'target' },
]

const TITLES = {
  dashboard: 'Dashboard',
  checklist: 'Daily DARC Monitoring',
  analytics: 'Analytics',
  sections: 'Sections',
  personnel: 'Personnel Management',
  evaluators: 'Evaluator Management',
  history: 'Historical Records',
  reports: 'Reports',
  settings: 'System Settings',
  kiosk: 'Live Board',
}

export function Layout({ user, page, setPage, onLogout, children }) {
  const [open, setOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [theme, setTheme] = useState(
    () => (typeof localStorage !== 'undefined' && localStorage.getItem('cdrrmo.theme')) || 'light'
  )

  // Theme: applied to <html data-theme> and remembered across visits.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('cdrrmo.theme', theme) } catch { /* ignore */ }
  }, [theme])

  // Ctrl/Cmd+K opens the palette from anywhere.
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const nav = user.role === 'admin' ? ADMIN_NAV : EVAL_NAV
  const go = (key) => {
    setPage(key)
    setOpen(false)
  }

  const commands = useMemo(
    () => [
      ...nav.map((n) => ({
        id: `go-${n.key}`,
        label: n.label,
        hint: 'Open page',
        icon: n.icon,
        group: 'Go to',
        run: () => go(n.key),
      })),
      { id: 'theme', label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`, hint: 'Appearance', icon: theme === 'dark' ? 'sun' : 'moon', group: 'Action', run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
      { id: 'kiosk', label: 'Open live board (kiosk)', hint: 'Full-screen compliance display', icon: 'target', group: 'Action', run: () => go('kiosk') },
      { id: 'pw', label: 'Change password', hint: 'Account security', icon: 'lock', group: 'Action', run: () => setPwOpen(true) },
      { id: 'logout', label: 'Log out', hint: 'End this session', icon: 'logout', group: 'Action', run: onLogout },
    ],
    [nav, theme, onLogout]
  )

  return (
    <div className="layout">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/assets/cdrrmo-logo.png" alt="CDRRMO Logo" />
          <div>
            <div className="brand-name">CDRRMO DARC</div>
            <div className="brand-sub">Monitoring System</div>
          </div>
        </div>

        <nav className="nav">
          <div className="nav-section">
            {user.role === 'admin' ? 'Super Admin' : 'Evaluator'}
          </div>
          {nav.map((item) => (
            <button
              key={item.key}
              className={`nav-item ${page === item.key ? 'active' : ''}`}
              onClick={() => go(item.key)}
            >
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
          <div className="nav-section">Account</div>
          <button className="nav-item" onClick={() => setPwOpen(true)}>
            <Icon name="lock" size={18} />
            <span>Change Password</span>
          </button>
          <button className="nav-item" onClick={onLogout}>
            <Icon name="logout" size={18} />
            <span>Logout</span>
          </button>
        </nav>

        <div className="sidebar-foot">
          City of Toledo, Cebu
          <br />
          CDRRMO · DARC Compliance Monitoring
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">
            <Icon name="menu" size={22} />
          </button>
          <div>
            <h1>{TITLES[page] || 'Dashboard'}</h1>
            <div className="crumb">CDRRMO DARC Monitoring System</div>
          </div>
          <div className="topbar-spacer" />
          <button
            className="cmdk-trigger"
            onClick={() => setCmdOpen(true)}
            title="Search and run commands (Ctrl+K)"
          >
            <Icon name="search" size={15} />
            <span>Search…</span>
            <kbd>⌘K</kbd>
          </button>
          <button
            className="topbar-icon"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
          </button>
          <div className="topbar-date">
            <Icon name="calendar" size={14} />
            {new Date().toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
          <div className="user-chip">
            <div style={{ textAlign: 'right' }}>
              <div className="u-name">{user.full_name}</div>
              <div className="u-role">
                {user.role === 'admin' ? 'City DRRM Officer (Super Admin)' : 'Section Evaluator'}
              </div>
            </div>
            <div className="avatar">{initials(user.full_name)}</div>
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={commands} />
    </div>
  )
}
