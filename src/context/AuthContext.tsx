import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { UserContext } from '../lib/types'

interface AuthState {
  session: Session | null
  context: UserContext | null
  loading: boolean
  error: string | null
  actingAs: 'ayah' | 'ibu' | 'wali' | null
  setActingAs: (role: 'ayah' | 'ibu' | 'wali') => void
  signInWithUsername: (username: string, password: string) => Promise<boolean>
  signOut: () => Promise<void>
  refreshContext: () => Promise<void>
}

const AuthContext = createContext<AuthState | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [context, setContext] = useState<UserContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actingAs, setActingAsState] = useState<'ayah' | 'ibu' | 'wali' | null>(null)

  const loadContext = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('current_user_context')
    if (rpcError) {
      // Akun auth ada tetapi belum punya profil/role yang valid.
      setContext(null)
      setError(
        rpcError.message.includes('does not exist')
          ? 'Profil pengguna belum dibuat.'
          : rpcError.message,
      )
      return
    }
    const ctx = (data as UserContext) ?? null
    if (ctx && ctx.homeroom_classroom_ids?.length && !ctx.roles?.includes('wali_kelas')) {
      ctx.roles = [...(ctx.roles || []), 'wali_kelas']
    }
    if (ctx && (ctx.roles?.includes('orang_tua') || ctx.primary_role === 'orang_tua')) {
      setActingAsState((prev) => prev ?? 'ayah')
    }
    setContext(ctx)
    setError(null)
  }, [])

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session)
      if (data.session) await loadContext()
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      setSession(next)
      if (next) {
        await loadContext()
      } else {
        setContext(null)
      }
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [loadContext])

  const signInWithUsername = useCallback(async (username: string, password: string) => {
    setError(null)
    const identifier = username.trim()
    if (!identifier || !password) {
      setError('Username dan password wajib diisi.')
      return false
    }

    // 1) Petakan username/NIP/NIPD -> email auth internal (RPC security definer)
    const { data: email, error: resolveError } = await supabase.rpc(
      'resolve_login_identifier',
      { p_identifier: identifier },
    )
    if (resolveError) {
      setError(`Gagal memeriksa username: ${resolveError.message}`)
      return false
    }
    if (!email) {
      // Log detail untuk debugging (tidak mengekspos secret)
      console.warn('[auth] resolve_login_identifier returned empty for', identifier)
      setError('Username tidak ditemukan. Hubungi operator sekolah.')
      return false
    }

    // 2) Login email+password di balik layar
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email as string,
      password,
    })
    if (signInError) {
      setError(
        signInError.message.toLowerCase().includes('invalid')
          ? 'Password salah. Silakan coba lagi.'
          : signInError.message,
      )
      return false
    }

    // 3) Sinkronkan sesi + profil sebelum navigasi, agar dashboard tidak berkedip.
    setSession(data.session)
    await loadContext()
    void supabase.rpc('log_auth_event', {
      p_event: 'login',
      p_user_agent: navigator.userAgent,
    })
    return true
  }, [loadContext])

  const setActingAs = useCallback((role: 'ayah' | 'ibu' | 'wali') => {
    setActingAsState(role)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await supabase.rpc('log_auth_event', {
        p_event: 'logout',
        p_user_agent: navigator.userAgent,
      })
    } catch {
      // abaikan; logout tetap dilanjutkan
    }
    await supabase.auth.signOut()
    setContext(null)
    setSession(null)
    setActingAsState(null)
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      session,
      context,
      loading,
      error,
      actingAs,
      setActingAs,
      signInWithUsername,
      signOut,
      refreshContext: loadContext,
    }),
    [session, context, loading, error, actingAs, setActingAs, signInWithUsername, signOut, loadContext],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider')
  return ctx
}
