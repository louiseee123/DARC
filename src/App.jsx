import { useCallback, useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { isDatabaseReady } from './lib/supabase'
import { Layout } from './components/Layout'
import { Toaster, Spinner } from './components/ui'
import { Login } from './pages/Login'
import { SetupRequired } from './pages/SetupRequired'
import { Dashboard } from './pages/Dashboard'
import { Checklist } from './pages/Checklist'
import { Analytics } from './pages/Analytics'
import { Personnel } from './pages/Personnel'
import { Evaluators } from './pages/Evaluators'
import { Sections } from './pages/Sections'
import { History } from './pages/History'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { Kiosk } from './pages/Kiosk'

const ADMIN_PAGES = ['dashboard', 'checklist', 'analytics', 'sections', 'personnel', 'evaluators', 'history', 'reports', 'settings', 'kiosk']
const EVAL_PAGES = ['dashboard', 'checklist', 'analytics', 'personnel', 'history', 'reports', 'kiosk']

function Shell() {
  const { user, loading, logout } = useAuth()
  const [page, setPage] = useState('dashboard')

  const allowed = user?.role === 'admin' ? ADMIN_PAGES : EVAL_PAGES
  const activePage = allowed.includes(page) ? page : 'dashboard'

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spinner />
      </div>
    )
  }

  if (!user) return <Login />

  // Kiosk mode renders outside the app shell: no sidebar, no chrome.
  if (activePage === 'kiosk') return <Kiosk user={user} onExit={() => setPage('dashboard')} />

  return (
    <Layout user={user} page={activePage} setPage={setPage} onLogout={logout}>
      {activePage === 'dashboard' && <Dashboard user={user} go={setPage} />}
      {activePage === 'checklist' && <Checklist user={user} />}
      {activePage === 'analytics' && <Analytics user={user} />}
      {activePage === 'sections' && user.role === 'admin' && <Sections user={user} />}
      {activePage === 'personnel' && <Personnel user={user} />}
      {activePage === 'evaluators' && user.role === 'admin' && <Evaluators user={user} />}
      {activePage === 'history' && <History user={user} />}
      {activePage === 'reports' && <Reports user={user} />}
      {activePage === 'settings' && user.role === 'admin' && <Settings user={user} />}
    </Layout>
  )
}

export default function App() {
  const [dbReady, setDbReady] = useState(null) // null = checking

  const check = useCallback(async () => {
    setDbReady(null)
    setDbReady(await isDatabaseReady())
  }, [])

  useEffect(() => {
    check()
  }, [check])

  if (dbReady === null) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spinner />
      </div>
    )
  }

  if (dbReady === false) {
    return (
      <>
        <SetupRequired onRetry={check} />
        <Toaster />
      </>
    )
  }

  return (
    <AuthProvider>
      <Shell />
      <Toaster />
    </AuthProvider>
  )
}
