import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { logAudit } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null) // profile row
  const [loading, setLoading] = useState(true)

  async function loadProfile(sessionUser) {
    if (!sessionUser) {
      setUser(null)
      return null
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', sessionUser.id)
      .maybeSingle()
    if (error || !data) {
      // No profile yet — this happens briefly during self-registration
      // (the profile is inserted right after sign-up). Do NOT sign out,
      // or the profile insert would fail. The app gates on `user`, so a
      // session without a profile still cannot access protected pages.
      setUser(null)
      return null
    }
    if (data.account_status === 'disabled') {
      await supabase.auth.signOut()
      setUser(null)
      return null
    }
    setUser(data)
    return data
  }

  async function refreshUser() {
    const { data } = await supabase.auth.getSession()
    return loadProfile(data.session?.user || null)
  }

  useEffect(() => {
    // "Remember me" unchecked = session ends when the browser session ends.
    // sessionStorage is cleared on browser close, so if localStorage says
    // "do not remember" but this tab has no marker, sign out.
    const lsRemember = localStorage.getItem('cdrrmo_remember')
    const ssRemember = sessionStorage.getItem('cdrrmo_remember')
    if (lsRemember === '0' && ssRemember === null) {
      supabase.auth.signOut().then(() => setLoading(false))
      return
    }
    supabase.auth.getSession().then(async ({ data }) => {
      await loadProfile(data.session?.user || null)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      await loadProfile(session?.user || null)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  async function login(email, password, remember = true) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    const profile = await loadProfile(data.user)
    if (!profile) {
      throw new Error('Your account is disabled or not set up. Please contact the City DRRM Officer.')
    }
    localStorage.setItem('cdrrmo_remember', remember ? '1' : '0')
    sessionStorage.setItem('cdrrmo_remember', remember ? '1' : '0')
    await logAudit({ user: profile, action: 'User login', table: 'profiles', recordId: profile.id })
    return profile
  }

  async function logout() {
    if (user) {
      await logAudit({ user, action: 'User logout', table: 'profiles', recordId: user.id })
    }
    await supabase.auth.signOut()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
