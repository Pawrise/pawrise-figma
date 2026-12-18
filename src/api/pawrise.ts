// Endpoints du contrat (pawrise-doc/contrat-interface/openapi.yaml) et passage vers les types de la maquette.
import { auth, core, setSession, type Session } from "./client"
import { samplePhotos, type Dog, type DogOwner } from "../data/mock"
import { ageFromDate } from "../data/validation"

export const TERMS_VERSION = "2026-10"

// ---- Compte (pawrise-auth) ----

export type ApiUser = { id: string; firstName: string; lastName: string; email: string; phoneNumber: string | null }
export type Preferences = { deviceLocationSharing: boolean; healthNotifications: boolean; anonymizedDataSharing: boolean }

type AuthSession = Session & { user: ApiUser }
function open(s: AuthSession) { setSession({ accessToken: s.accessToken, refreshToken: s.refreshToken }); return s.user }

export const account = {
  login: async (email: string, password: string) => open(await auth.post<AuthSession>("/auth/login", { email, password })),
  register: async (input: { name: string; email: string; phone: string; password: string }) => {
    const [firstName, ...rest] = input.name.trim().split(/\s+/)
    return open(await auth.post<AuthSession>("/auth/register", {
      firstName, lastName: rest.join(" ") || firstName, email: input.email, password: input.password,
      phoneNumber: toE164(input.phone), acceptedTermsVersion: TERMS_VERSION,
    }))
  },
  logout: (refreshToken: string) => auth.post<void>("/auth/logout", { refreshToken }),
  me: () => auth.get<ApiUser>("/me"),
  updateMe: (patch: { name?: string; email?: string; phone?: string }) => {
    const body: Record<string, unknown> = {}
    if (patch.name !== undefined) { const [first, ...rest] = patch.name.trim().split(/\s+/); body.firstName = first; body.lastName = rest.join(" ") || first }
    if (patch.email !== undefined) body.email = patch.email
    if (patch.phone !== undefined) body.phoneNumber = toE164(patch.phone)
    return auth.patch<ApiUser>("/me", body)
  },
  preferences: () => auth.get<Preferences>("/me/preferences"),
  setPreferences: (patch: Partial<Preferences>) => auth.patch<Preferences>("/me/preferences", patch),
  destroy: () => auth.del<void>("/me"),
}

/** « +33 6 12 34 56 78 » ou « 06 12 34 56 78 » → E.164 ; vide → null. */
function toE164(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "")
  if (!digits) return null
  if (digits.startsWith("+")) return digits
  if (digits.startsWith("0")) return `+33${digits.slice(1)}`
  return `+${digits}`
}
export function formatPhone(e164: string | null): string {
  if (!e164) return ""
  const m = /^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(e164)
  return m ? `+33 ${m.slice(1).join(" ")}` : e164
}
export const fullName = (u: ApiUser) => `${u.firstName} ${u.lastName}`.trim()

// ---- Animaux, colliers ----

export type ApiPet = {
  id: string; name: string; photoUrl: string | null; photoSample: string | null; birthDate: string | null
  sex: "male" | "female" | "unknown"; breeds: { code: string; name: string }[]; weightKg: number | null
  heightCm: number | null; medicalNotes: string | null; myRole: "chief" | "secondary"; collarSerial: string | null
}
export type ApiOwner = { userId: string | null; name: string | null; email: string; role: "chief" | "secondary" | "pending"; isMe: boolean; invitationId: string | null }

const photoOf = (p: ApiPet) => p.photoUrl ?? samplePhotos[Number(p.photoSample?.slice(7) ?? 1) - 1] ?? samplePhotos[0]
export const sampleKeyOf = (photo: string) => { const i = samplePhotos.indexOf(photo); return i >= 0 ? `sample_${i + 1}` : null }

export function toDog(p: ApiPet, owners: ApiOwner[]): Dog {
  return {
    id: p.id,
    name: p.name,
    breed: p.breeds[0]?.name ?? "Race inconnue",
    age: p.birthDate ? ageFromDate(p.birthDate) : "—",
    dob: p.birthDate ?? undefined,
    sex: p.sex === "unknown" ? undefined : p.sex,
    weight: p.weightKg ?? undefined,
    height: p.heightCm ?? undefined,
    medical: p.medicalNotes ?? undefined,
    photo: photoOf(p),
    collarId: p.collarSerial ?? "",
    connected: !!p.collarSerial, // santé et position simulées : collier toujours connecté (API-CORE, E2)
    battery: p.collarSerial ? 100 : 0,
    owners: owners.map((o): DogOwner => ({ name: o.name ?? o.email, email: o.email, role: o.role === "chief" ? "chief" : "secondary", pending: o.role === "pending" })),
    ownerIds: Object.fromEntries(owners.filter((o) => o.userId).map((o) => [o.email.toLowerCase(), o.userId!])),
  }
}

export const pets = {
  list: () => core.get<{ items: ApiPet[] }>("/pets").then((r) => r.items),
  owners: (petId: string) => core.get<{ items: ApiOwner[] }>(`/pets/${petId}/owners`).then((r) => r.items),
  create: (body: Record<string, unknown>) => core.post<ApiPet>("/pets", body),
  update: (petId: string, body: Record<string, unknown>) => core.patch<ApiPet>(`/pets/${petId}`, body),
  photoSample: (petId: string, sample: string) => core.post<ApiPet>(`/pets/${petId}/photo`, { sample }),
  photoFile: (petId: string, file: Blob) => { const form = new FormData(); form.append("file", file, "photo"); return core.post<ApiPet>(`/pets/${petId}/photo`, form) },
  setCollar: (petId: string, serialNumber: string) => core.put(`/pets/${petId}/collar`, { serialNumber }),
  breeds: (q: string) => core.get<{ items: { code: string; name: string }[] }>(`/breeds?q=${encodeURIComponent(q)}&limit=30`).then((r) => r.items),
  invite: (petId: string, email: string) => core.post<ApiOwner>(`/pets/${petId}/invitations`, { email }),
  giveChief: (petId: string, userId: string) => core.post(`/pets/${petId}/owners/${userId}/chief`),
  setScenario: (petId: string, scenario: "normal" | "anomaly") => core.put(`/dev/pets/${petId}/scenario`, { scenario }),
  setLocationState: (petId: string, state: "home" | "escaped") => core.put(`/dev/pets/${petId}/location`, { state }),
}

/** Données de la maquette (Dog) → corps du contrat (PATCH /pets ou POST /pets). */
export async function petBody(d: Partial<Dog>, creating = false): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = {}
  if (d.name !== undefined) body.name = d.name
  if (d.dob !== undefined || creating) body.birthDate = d.dob || null
  if (d.sex !== undefined || creating) body.sex = d.sex ?? "unknown"
  if (d.breed !== undefined) body.breedCodes = await breedCodes(d.breed)
  if (d.weight !== undefined) body.weightKg = d.weight
  if (d.height !== undefined || creating) body.heightCm = d.height ?? null
  if (d.medical !== undefined || creating) body.medicalNotes = d.medical || null
  return body
}

/** Race saisie (nom) → code du référentiel ; « Je ne sais pas » ou inconnue → aucune race. */
async function breedCodes(name: string): Promise<string[]> {
  const wanted = name.trim().toLowerCase()
  if (!wanted || wanted === "je ne sais pas" || wanted === "race inconnue") return []
  const found = await pets.breeds(name.trim())
  const exact = found.find((b) => b.name.toLowerCase() === wanted) ?? found[0]
  return exact ? [exact.code] : []
}

// ---- Santé ----

export type ApiDashboard = {
  score: number | null; state: "good" | "watch" | "alert" | null; summary: string | null
  indicators: {
    heartRate: { state: string; heartRateBpm: number } | null
    atrialFibrillation: { state: string; irregularBeatDetected: boolean } | null
    activity: { state: string; activityMin: number } | null
    sleep: { state: string; sleepMin: number } | null
    temperature: { state: string; temperatureC: number } | null
  }
}
export type ApiIndicatorDetail = { state: string; current: number | null; message: string; detail: string; normalRange: { min: number; max: number } | null; points: { at: string; value: number | null }[] }

export const health = {
  dashboard: (petId: string) => core.get<ApiDashboard>(`/pets/${petId}/health`),
  indicator: (petId: string, code: string, period: string) => core.get<ApiIndicatorDetail>(`/pets/${petId}/health/${code}?period=${period}`),
}

// ---- Rappels, notifications ----

export type ApiReminder = { id: string; petId: string; kind: "vaccine" | "treatment" | "other"; title: string; dueAt: string; doneAt: string | null; status: string }
export type ApiNotification = { id: string; petId: string | null; kind: "health" | "map" | "reminder" | "vet"; title: string; createdAt: string; read: boolean; alertId: string | null; reminderId: string | null }

export const reminders = {
  list: (petId: string) => core.get<{ items: ApiReminder[] }>(`/pets/${petId}/reminders`).then((r) => r.items),
  create: (petId: string, body: { kind: string; title: string; dueAt: string }) => core.post<ApiReminder>(`/pets/${petId}/reminders`, body),
  update: (id: string, body: Record<string, unknown>) => core.patch<ApiReminder>(`/reminders/${id}`, body),
  remove: (id: string) => core.del<void>(`/reminders/${id}`),
}
export const notifications = {
  list: () => core.get<{ items: ApiNotification[]; unreadCount: number }>("/notifications?limit=100"),
  read: (id: string) => core.patch<ApiNotification>(`/notifications/${id}`, { read: true }),
  readAll: () => core.post<void>("/notifications/read-all"),
}

// ---- Localisation, zones ----

export type ApiZone = { id: string; petId: string; name: string; emoji: string; latitude: number; longitude: number; radiusM: number; alertsEnabled: boolean; petInside: boolean | null }
export type ApiLocation = { latitude: number | null; longitude: number | null; recordedAt: string | null; stale: boolean; connected: boolean; batteryPct: number | null }
export type ApiPoint = { latitude: number; longitude: number; recordedAt: string }

export const places = {
  location: (petId: string) => core.get<ApiLocation>(`/pets/${petId}/location`),
  trail: (petId: string) => core.get<{ items: ApiPoint[] }>(`/pets/${petId}/trail?limit=20`).then((r) => r.items),
  zones: (petId: string) => core.get<{ items: ApiZone[] }>(`/pets/${petId}/zones`).then((r) => r.items),
  createZone: (petId: string, body: Record<string, unknown>) => core.post<ApiZone>(`/pets/${petId}/zones`, body),
  updateZone: (id: string, body: Record<string, unknown>) => core.patch<ApiZone>(`/zones/${id}`, body),
  removeZone: (id: string) => core.del<void>(`/zones/${id}`),
}

/**
 * Carte abstraite de la maquette (0..1000, `MapCanvas`) ↔ coordonnées WGS84. Centre : (512, 470) = point de
 * référence ; 1,5 unité = 1 m (échelle du rayon affiché dans `SafeZonesSheet`).
 */
const ORIGIN = { latitude: 48.856613, longitude: 2.352222, x: 512, y: 470 }
const UNITS_PER_M = 1.5
const M_PER_DEG_LAT = 111_320
const mPerDegLon = () => M_PER_DEG_LAT * Math.cos((ORIGIN.latitude * Math.PI) / 180)
export function toMap(p: { latitude: number; longitude: number }) {
  return {
    x: Math.round(ORIGIN.x + (p.longitude - ORIGIN.longitude) * mPerDegLon() * UNITS_PER_M),
    y: Math.round(ORIGIN.y - (p.latitude - ORIGIN.latitude) * M_PER_DEG_LAT * UNITS_PER_M),
  }
}
export function fromMap(p: { x: number; y: number }) {
  return {
    latitude: Math.round((ORIGIN.latitude - (p.y - ORIGIN.y) / UNITS_PER_M / M_PER_DEG_LAT) * 1e6) / 1e6,
    longitude: Math.round((ORIGIN.longitude + (p.x - ORIGIN.x) / UNITS_PER_M / mPerDegLon()) * 1e6) / 1e6,
  }
}
export const radiusToMap = (m: number) => Math.round(m * UNITS_PER_M)
export const radiusFromMap = (u: number) => Math.round(u / UNITS_PER_M)

// ---- Chat ----

export type ApiMessage = { id: string; role: "owner" | "ai" | "vet"; content: string; sentAt: string; quickReplies: string[] }
export const chat = {
  messages: (petId: string) => core.get<{ items: ApiMessage[] }>(`/pets/${petId}/conversation/messages?limit=100`).then((r) => r.items.reverse()),
  send: (petId: string, content: string) => core.post<{ sent: ApiMessage; reply: ApiMessage }>(`/pets/${petId}/conversation/messages`, { content }),
  context: (petId: string, body: { alertId?: string; indicator?: string }) => core.post<ApiMessage>(`/pets/${petId}/conversation/context`, body),
}
