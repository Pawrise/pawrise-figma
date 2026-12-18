import { useCallback, useEffect, useMemo, useState } from "react"
import { AppContext, type Panel, type Tab, type UserProfile } from "./app-context"
import { useChat } from "./chat/useChat"
import type { Dog } from "./data/mock"
import TabBar from "./components/TabBar"
import HealthScreen from "./screens/HealthScreen"
import GpsScreen from "./screens/GpsScreen"
import ChatScreen from "./screens/ChatScreen"
import SettingsScreen from "./screens/SettingsScreen"
import VetScreen from "./screens/VetScreen"
import { useStoredState } from "./state/storage"
import { useCare } from "./state/care"
import { useHealth } from "./state/health"
import CarePanels from "./components/care/CarePanels"
import AddDogFlow from "./dogs/AddDogFlow"
import AuthScreen from "./auth/AuthScreen"
import LearnFlow from "./auth/LearnFlow"
import PhoneFrame from "./components/PhoneFrame"
import type { Setup } from "./auth/accounts"
import { getSession, onSessionChange, setSession } from "./api/client"
import { messageOf } from "./api/messages"
import { account, formatPhone, fullName, petBody, pets, toDog, type ApiUser, type Preferences } from "./api/pawrise"

const noPreferences: Preferences = { deviceLocationSharing: true, healthNotifications: true, anonymizedDataSharing: false }

export default function App() {
  const [tab, setTab] = useState<Tab>("health")
  const [storageError, setStorageError] = useState(false)
  useEffect(() => { const show = () => setStorageError(true); window.addEventListener("pawrise-storage-error", show); return () => window.removeEventListener("pawrise-storage-error", show) }, [])
  const [panel, openPanel] = useState<Panel>(null)

  // Session : jetons de pawrise-auth ; profil, chiens et préférences lus dans l'API.
  const [loggedIn, setLoggedIn] = useState(() => getSession() !== null)
  useEffect(() => onSessionChange(() => setLoggedIn(getSession() !== null)), [])
  const [me, setMe] = useState<ApiUser | null>(null)
  const [dogs, setDogs] = useState<Dog[]>([])
  const [dogsLoaded, setDogsLoaded] = useState(false)
  const [preferences, setPreferences] = useState<Preferences>(noPreferences)
  const [currentDogId, setCurrentDogId] = useStoredState("active-dog", "")
  const [addingDog, setAddingDog] = useState(false)
  // D8 : avancement de l'inscription, local à l'app.
  const [setup, setSetup] = useStoredState<Setup>("setup", "done")

  const reloadDogs = useCallback(async () => {
    const list = await pets.list()
    const owners = await Promise.all(list.map((p) => pets.owners(p.id).catch(() => [])))
    setDogs(list.map((p, i) => toDog(p, owners[i])))
    setDogsLoaded(true)
  }, [])

  useEffect(() => {
    if (!loggedIn) { setMe(null); setDogs([]); setDogsLoaded(false); return }
    void account.me().then(setMe).catch(() => setSession(null))
    void account.preferences().then(setPreferences).catch(() => undefined)
    void reloadDogs().catch(() => setDogsLoaded(true))
  }, [loggedIn])

  const currentDog = dogs.find((d) => d.id === currentDogId) ?? dogs[0] ?? pendingDog
  const showLearn = loggedIn && dogsLoaded && setup === "learn"
  const showDogFlow = loggedIn && dogsLoaded && setup !== "learn" && (setup === "collar" || addingDog || dogs.length === 0)
  const showApp = loggedIn && dogsLoaded && setup === "done" && dogs.length > 0

  const care = useCare(dogs.map((d) => d.id))
  const health = useHealth(currentDog.id)
  const anomaly = health.anomaly
  const chat = useChat(currentDog)

  // Bouton de démo : scénario de santé et sortie de zone simulés côté API-CORE (routes de dev).
  const setAnomaly = useCallback(async (value: boolean) => {
    const id = currentDog.id
    await pets.setScenario(id, value ? "anomaly" : "normal").catch(() => undefined)
    await pets.setLocationState(id, value ? "escaped" : "home").catch(() => undefined) // sans zone : rien à faire
    await health.refresh()
    await care.refreshNotices()
  }, [currentDog.id, health, care])

  const addDog = useCallback((dog: Dog) => {
    setDogs((ds) => [...ds.filter((d) => d.id !== dog.id), dog])
    setCurrentDogId(dog.id)
    void reloadDogs()
  }, [reloadDogs])

  const updateDog = useCallback(async (id: string, patch: Partial<Dog>): Promise<string | null> => {
    const dog = dogs.find((d) => d.id === id)
    if (!dog) return null
    try {
      const { owners, collarId, ...fields } = patch
      if (owners) {
        // Partage : nouveau chef (transfert, RG73) et nouvelles invitations (S18).
        const chief = owners.find((o) => o.role === "chief" && !o.pending)
        const chiefId = chief && dog.ownerIds?.[chief.email.toLowerCase()]
        const wasChief = dog.owners?.find((o) => o.role === "chief" && !o.pending)
        if (chiefId && chief && wasChief?.email.toLowerCase() !== chief.email.toLowerCase()) await pets.giveChief(id, chiefId)
        const known = new Set((dog.owners ?? []).map((o) => o.email.toLowerCase()))
        for (const o of owners) if (!known.has(o.email.toLowerCase())) await pets.invite(id, o.email)
      }
      if (collarId !== undefined && collarId !== dog.collarId) await pets.setCollar(id, collarId)
      const body = await petBody(fields)
      if (Object.keys(body).length) await pets.update(id, body)
      await reloadDogs()
      if (collarId !== undefined) await care.refreshNotices()
      return null
    } catch (e) {
      await reloadDogs().catch(() => undefined)
      return messageOf(e)
    }
  }, [dogs, reloadDogs, care])

  const user: UserProfile = me ? { name: fullName(me), email: me.email, phone: formatPhone(me.phoneNumber) } : { name: "", email: "", phone: "" }
  const setUser = useCallback(async (patch: Partial<UserProfile>) => {
    try { setMe(await account.updateMe(patch)); return null } catch (e) { return messageOf(e) }
  }, [])
  const setPreference = useCallback((key: keyof Preferences, value: boolean) => {
    setPreferences((p) => ({ ...p, [key]: value }))
    void account.setPreferences({ [key]: value }).then(setPreferences).catch(() => undefined)
  }, [])

  const resetLocal = () => { setAddingDog(false); setTab("health"); openPanel(null) }
  const logout = useCallback(() => {
    const refreshToken = getSession()?.refreshToken
    if (refreshToken) void account.logout(refreshToken).catch(() => undefined)
    setSession(null)
    resetLocal()
  }, [])

  const destroyAccount = useCallback(async () => {
    try {
      await account.destroy()
      setSession(null)
      resetLocal()
    } catch (e) {
      window.alert(messageOf(e))
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    try {
      await account.login(email, password)
      setSetup("done")
      resetLocal()
      return null
    } catch (e) { return messageOf(e) }
  }, [])

  const signup = useCallback(async (input: { name: string; email: string; phone: string; password: string }) => {
    try {
      await account.register(input)
      setSetup("learn")
      resetLocal()
      return null
    } catch (e) { return messageOf(e) }
  }, [])

  const askPawriseAboutAlert = useCallback((context: { zone?: string; indicator?: string } = {}) => {
    if (context.indicator) void chat.seedAlert({ indicator: context.indicator })
    else {
      const alertId = care.notices.find((n) => n.dogId === currentDog.id && n.kind === (context.zone ? "map" : "health") && n.alertId)?.alertId
      if (alertId) void chat.seedAlert({ alertId })
    }
    setTab("chat")
  }, [chat, care.notices, currentDog.id])

  const value = useMemo(
    () => ({
      care,
      panel,
      openPanel,
      tab,
      setTab,
      health,
      anomaly,
      setAnomaly: (v: boolean) => void setAnomaly(v),
      chat,
      askPawriseAboutAlert,
      dogs,
      currentDog,
      setCurrentDogId,
      addDog,
      updateDog,
      reloadDogs,
      addingDog,
      setAddingDog,
      user,
      setUser,
      preferences,
      setPreference,
      logout,
      destroyAccount: () => void destroyAccount(),
    }),
    [care, panel, tab, health, anomaly, setAnomaly, chat, askPawriseAboutAlert, dogs, currentDog, addDog, updateDog, reloadDogs, addingDog, me, setUser, preferences, setPreference, logout, destroyAccount],
  )

  return (
    <AppContext.Provider value={value}>
      <PhoneFrame>
        {storageError && <p role="alert" className="bg-watch-soft p-2 text-xs">La sauvegarde locale est indisponible ou pleine. Vos modifications restent dans cette session.</p>}
        <main className="relative min-h-0 flex-1">
          {showApp && tab === "health" && <HealthScreen key={currentDog.id} />}
          {showApp && tab === "map" && <GpsScreen key={currentDog.id} />}
          {showApp && tab === "chat" && <ChatScreen />}
          {showApp && tab === "vet" && <VetScreen />}
          {showApp && tab === "profile" && <SettingsScreen />}
          {loggedIn && !dogsLoaded && <p className="p-6 text-center text-sm text-muted-foreground">Chargement…</p>}
        </main>
        {showApp && <TabBar />}
        {showApp && <CarePanels panel={panel} onClose={() => openPanel(null)} />}
        {!loggedIn && <AuthScreen onLogin={login} onSignup={signup} />}
        {showLearn && <LearnFlow onDone={() => setSetup("collar")} />}
        {showDogFlow && (
          <AddDogFlow
            onLeave={dogs.length === 0 ? () => { setSetup("learn"); setAddingDog(false) } : undefined}
            onComplete={setup === "collar" ? () => setSetup("done") : undefined}
          />
        )}
      </PhoneFrame>
    </AppContext.Provider>
  )
}

const pendingDog: Dog = {
  id: "pending",
  name: "votre chien",
  breed: "",
  age: "",
  photo: "",
  collarId: "",
  connected: false,
  battery: 0,
}
