import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Dataset, Profile } from '../domain/types'
import type { Backend } from './backend'
import { createSandboxBackend } from './sandbox'
import { createSupabaseBackend } from './supabase'

/**
 * Supabase is opt-in (VITE_BACKEND=supabase) so that leftover Supabase
 * variables on a deployment can't silently point the app at a database that
 * doesn't have this schema. Everything else runs the in-browser sandbox.
 */
function pickBackend(): Backend {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  const wantSupabase = import.meta.env.VITE_BACKEND === 'supabase'
  return wantSupabase && url && key ? createSupabaseBackend(url, key) : createSandboxBackend()
}

interface Toast {
  id: number
  tone: 'ok' | 'error'
  text: string
}

interface Store {
  backend: Backend
  data: Dataset | null
  me: Profile | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  /** Run a mutation, refresh data, and toast the outcome. Returns the result or undefined on failure. */
  run: <T>(fn: (b: Backend) => Promise<T>, success?: string | ((r: T) => string)) => Promise<T | undefined>
  toast: (text: string, tone?: Toast['tone']) => void
  toasts: Toast[]
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const backend = useMemo(pickBackend, [])
  const [data, setData] = useState<Dataset | null>(null)
  const [me, setMe] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, tone, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([backend.load(), backend.me()])
      setData(d)
      setMe(m)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [backend])

  useEffect(() => {
    refresh()
    return backend.onAuthChange(() => void refresh())
  }, [backend, refresh])

  const run = useCallback<Store['run']>(
    async (fn, success) => {
      try {
        const r = await fn(backend)
        await refresh()
        if (success) toast(typeof success === 'function' ? success(r) : success)
        return r
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error')
        return undefined
      }
    },
    [backend, refresh, toast],
  )

  const value = useMemo(
    () => ({ backend, data, me, loading, error, refresh, run, toast, toasts }),
    [backend, data, me, loading, error, refresh, run, toast, toasts],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}

/** For pages that render only once data is loaded (App gates on this). */
export function useData(): Dataset {
  const { data } = useStore()
  if (!data) throw new Error('Dataset not loaded')
  return data
}
