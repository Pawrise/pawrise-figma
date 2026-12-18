import { useCallback, useEffect, useState } from "react"
import { useStoredState } from "./storage"
import { notifications as notificationsApi, reminders as remindersApi, type ApiNotification, type ApiReminder } from "../api/pawrise"
export type Notice = { id: string; dogId: string; title: string; kind: "health" | "map" | "reminder" | "vet"; read: boolean; date: string; alertId?: string | null }
export type Reminder = { id: string; dogId: string; title: string; kind: string; date: string; done: boolean }
export type Appointment = { id: string; dogId: string; clinic: string; date: string; reason: string; share: boolean; status: "confirmed" | "cancelled" }

// Libellés de la maquette ↔ `kind` du contrat.
export const reminderKinds = { vaccine: "Vaccin", treatment: "Traitement", other: "Autre soin" } as const
const kindOf = (label: string) => (Object.entries(reminderKinds).find(([, l]) => l === label)?.[0] ?? "other")

const toNotice = (n: ApiNotification): Notice => ({ id: n.id, dogId: n.petId ?? "", title: n.title, kind: n.kind, read: n.read, date: n.createdAt, alertId: n.alertId })
const toReminder = (r: ApiReminder): Reminder => ({ id: r.id, dogId: r.petId, title: r.title, kind: reminderKinds[r.kind], date: r.dueAt, done: r.doneAt !== null })

/**
 * Rappels et notifications : lus et écrits dans l'API-CORE. Les rendez-vous restent locaux (hors sprint :
 * Portail Vet), avec leurs notifications « vet ».
 */
export function useCare(dogIds: string[]) {
  const [remoteNotices, setRemoteNotices] = useState<Notice[]>([])
  const [localNotices, setLocalNotices] = useStoredState<Notice[]>("notices", [])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [appointments, setAppointments] = useStoredState<Appointment[]>("appointments", [])
  const key = dogIds.join(",")

  const refreshNotices = useCallback(async () => {
    try { setRemoteNotices((await notificationsApi.list()).items.map(toNotice)) } catch { /* garde la dernière liste */ }
  }, [])
  const refreshReminders = useCallback(async () => {
    try { setReminders((await Promise.all(dogIds.map((id) => remindersApi.list(id)))).flat().map(toReminder)) } catch { /* idem */ }
  }, [key])

  useEffect(() => {
    if (!dogIds.length) return
    void refreshReminders().then(refreshNotices)
    const timer = setInterval(refreshNotices, 15_000)
    return () => clearInterval(timer)
  }, [key])

  const notices = [...localNotices, ...remoteNotices].sort((a, b) => b.date.localeCompare(a.date))
  // Notification locale (rendez-vous) ; les autres sont créées par l'API-CORE.
  const notify = (dogId: string, title: string, kind: Notice["kind"], id: string = crypto.randomUUID()) => {
    setLocalNotices(items => items.some(n => n.id === id) ? items : [{ id, dogId, title, kind, read: false, date: new Date().toISOString() }, ...items])
  }
  const markRead = async (id: string) => {
    if (localNotices.some(n => n.id === id)) return setLocalNotices(ns => ns.map(n => n.id === id ? { ...n, read: true } : n))
    setRemoteNotices(ns => ns.map(n => n.id === id ? { ...n, read: true } : n))
    await notificationsApi.read(id).catch(() => undefined)
  }
  const readAll = async () => {
    setLocalNotices(ns => ns.map(n => ({ ...n, read: true })))
    setRemoteNotices(ns => ns.map(n => ({ ...n, read: true })))
    await notificationsApi.readAll().catch(() => undefined)
  }
  const saveReminder = async (dogId: string, input: { title: string; kind: string; date: string }, id?: string) => {
    const body = { kind: kindOf(input.kind), title: input.title, dueAt: new Date(input.date).toISOString() }
    if (id) await remindersApi.update(id, body)
    else await remindersApi.create(dogId, body)
    await refreshReminders(); await refreshNotices()
  }
  const toggleReminder = async (r: Reminder) => { await remindersApi.update(r.id, { done: !r.done }); await refreshReminders() }
  const removeReminder = async (id: string) => { await remindersApi.remove(id); await refreshReminders(); await refreshNotices() }

  return { notices, reminders, appointments, setAppointments, notify, markRead, readAll, saveReminder, toggleReminder, removeReminder, refreshNotices }
}
export type CareState = ReturnType<typeof useCare>
