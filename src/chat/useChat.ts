import { useCallback, useEffect, useState } from "react"
import { greeting, uid, type ChatMessage, type QuickReply } from "./scripts"
import type { Dog } from "../data/mock"
import { chat as chatApi, type ApiMessage } from "../api/pawrise"
import { ApiError } from "../api/client"

const toMessage = (m: ApiMessage): ChatMessage => ({
  id: m.id,
  role: m.role === "owner" ? "user" : "pawrise",
  text: m.content,
  quickReplies: m.quickReplies.length ? m.quickReplies.map((label) => ({ label, key: label })) : undefined,
})

/**
 * Chat IA par le contrat : l'API-CORE garde le fil (un par chien et par propriétaire) et relaie à
 * pawrise-assistant. Fil vide : message d'accueil de la maquette, affiché sans être enregistré.
 */
export function useChat(dog: Dog) {
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({})
  const [pending, setPending] = useState<Record<string, number>>({})
  const dogId = dog.id

  const load = useCallback(async () => {
    if (dogId === "pending") return
    try { const items = await chatApi.messages(dogId); setThreads((all) => ({ ...all, [dogId]: items.map(toMessage) })) } catch { /* fil indisponible */ }
  }, [dogId])
  useEffect(() => { void load() }, [load])

  const append = (id: string, message: ChatMessage) => setThreads((all) => ({ ...all, [id]: [...(all[id] ?? []).map((m) => ({ ...m, quickReplies: undefined })), message] }))
  const respond = async (text: string) => {
    const content = text.trim()
    if (!content) return
    const id = dogId
    const draft: ChatMessage = { id: uid(), role: "user", text: content }
    append(id, draft)
    setPending((p) => ({ ...p, [id]: (p[id] ?? 0) + 1 }))
    try {
      const { reply } = await chatApi.send(id, content)
      append(id, toMessage(reply))
    } catch (e) {
      const text = e instanceof ApiError && e.code === "AI_UNAVAILABLE" ? "Pawrise est momentanément indisponible. Réessayez dans un instant." : "Le message n'a pas pu être envoyé."
      append(id, { id: uid(), role: "pawrise", text })
    } finally {
      setPending((p) => ({ ...p, [id]: Math.max(0, (p[id] ?? 1) - 1) }))
    }
  }
  const thread = threads[dogId]
  return {
    messages: thread && thread.length ? thread : [greeting(dog)],
    isTyping: (pending[dogId] ?? 0) > 0,
    selectQuick: (reply: QuickReply) => respond(reply.label),
    sendText: (text: string) => respond(text),
    /** Message de contexte d'une alerte (sortie de zone) ou d'un indicateur à surveiller. */
    seedAlert: async (context: { alertId?: string; indicator?: string }) => {
      try { append(dogId, toMessage(await chatApi.context(dogId, context))) } catch { /* le chat s'ouvre quand même */ }
    },
  }
}
export type ChatController = ReturnType<typeof useChat>
