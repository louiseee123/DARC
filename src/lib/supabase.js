import { createClient } from '@supabase/supabase-js'

// Supabase connection — values come from .env, with the project defaults
// below so the app works out of the box. The publishable (anon) key is
// safe to expose in the browser; all data access is protected by
// Row Level Security policies on the server.
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://gefbhzdiodnbnfenhgcg.supabase.co'

const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_3iZZD3O29XNZKEQTFmTY1Q_ULbj-9Yf'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})

/**
 * Check whether the database has been initialized (schema.sql has been run).
 * Returns true when the core tables exist, false otherwise.
 */
export async function isDatabaseReady() {
  try {
    const { error } = await supabase
      .from('sections')
      .select('id')
      .limit(1)
    if (!error) return true
    // PGRST205 = table not found in schema cache -> not initialized yet.
    // Any other error (e.g. permission) means the table exists.
    if (error.code === 'PGRST205') return false
    return true
  } catch {
    return false
  }
}
