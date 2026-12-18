// Client HTTP du back Pawrise : pawrise-auth (/api/auth) et API-CORE (/api/core), via le proxy Vite.
// Jetons gardés dans localStorage (démo) ; un 401 relance une fois POST /auth/refresh.

const AUTH = "/api/auth/v1"
const CORE = "/api/core/v1"
const KEY = "pawrise:api:session"

export type Session = { accessToken: string; refreshToken: string }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail?: string, readonly fields: { field: string; code: string }[] = []) {
    super(detail ?? code)
  }
}

let session: Session | null = (() => {
  try { const raw = localStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Session) : null } catch { return null }
})()
const listeners = new Set<() => void>()

export function getSession() { return session }
export function setSession(next: Session | null) {
  session = next
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY) } catch { /* session en mémoire */ }
  listeners.forEach((l) => l())
}
export function onSessionChange(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }

let refreshing: Promise<boolean> | null = null
async function refresh(): Promise<boolean> {
  if (!session) return false
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${AUTH}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: session!.refreshToken }) })
      if (!res.ok) { setSession(null); return false }
      const body = await res.json()
      setSession({ accessToken: body.accessToken, refreshToken: body.refreshToken })
      return true
    } catch { return false } finally { refreshing = null }
  })()
  return refreshing
}

type Body = Record<string, unknown> | FormData | undefined

async function request<T>(base: string, method: string, path: string, body?: Body, retry = true): Promise<T> {
  const headers: Record<string, string> = {}
  if (session) headers.Authorization = `Bearer ${session.accessToken}`
  const init: RequestInit = { method, headers }
  if (body instanceof FormData) init.body = body
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body) }
  let res: Response
  try { res = await fetch(base + path, init) } catch { throw new ApiError(0, "NETWORK", "Serveur injoignable.") }
  if (res.status === 401 && retry && session && (await refresh())) return request(base, method, path, body, false)
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.code ?? "ERROR", data.detail ?? data.title, data.errors ?? [])
  return data as T
}

export const auth = {
  get: <T>(path: string) => request<T>(AUTH, "GET", path),
  post: <T>(path: string, body?: Body) => request<T>(AUTH, "POST", path, body),
  patch: <T>(path: string, body: Body) => request<T>(AUTH, "PATCH", path, body),
  del: <T>(path: string) => request<T>(AUTH, "DELETE", path),
}
export const core = {
  get: <T>(path: string) => request<T>(CORE, "GET", path),
  post: <T>(path: string, body?: Body) => request<T>(CORE, "POST", path, body),
  put: <T>(path: string, body: Body) => request<T>(CORE, "PUT", path, body),
  patch: <T>(path: string, body: Body) => request<T>(CORE, "PATCH", path, body),
  del: <T>(path: string) => request<T>(CORE, "DELETE", path),
}
