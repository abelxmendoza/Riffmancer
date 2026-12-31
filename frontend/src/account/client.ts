import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * The account backend (Supabase: sign-in, a table of saved work, private file storage). It's on only
 * when the site is built with VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY; without them the
 * app works as before, saving in this browser only. The publishable key is meant for browsers: every
 * row and file is guarded by row level security (supabase/migrations).
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

let client: SupabaseClient | undefined

export const accountsOn = () => Boolean(url && key)

export function supabase(): SupabaseClient | undefined {
  if (!url || !key) return undefined
  client ??= createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })
  return client
}
