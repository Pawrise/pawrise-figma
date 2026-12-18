import type { Dog } from "../data/mock"
export type QuickReply = { label: string; key: string }
export type ChatMessage = { id: string; role: "user" | "pawrise"; text: string; quickReplies?: QuickReply[] }
export const uid = () => crypto.randomUUID()
export const greeting = (dog: Dog): ChatMessage => ({
  id: uid(), role: "pawrise", text: `Bonjour 👋 Je suis Pawrise, l'assistant de ${dog.name}. Que souhaitez-vous consulter ?`,
  quickReplies: [{ label: `Comment va ${dog.name} aujourd'hui ?`, key: "summary" }, { label: "Et son sommeil ?", key: "sleep" }, { label: "Voir les indicateurs", key: "summary" }],
})
