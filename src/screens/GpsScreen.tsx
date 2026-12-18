import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context"
import MapCanvas, { type MapApi } from "../components/MapCanvas"
import DogMarker from "../components/DogMarker"
import StatusCard from "../components/StatusCard"
import MapControls from "../components/MapControls"
import SafeZonesSheet from "../components/SafeZonesSheet"
import AlertBanner from "../components/AlertBanner"
import Icon from "../components/Icon"
import { dogPosition, type SafeZone } from "../data/mock"
import { fromMap, places, radiusFromMap, radiusToMap, toMap, type ApiZone } from "../api/pawrise"

const toSafeZone = (z: ApiZone): SafeZone => ({ id: z.id, label: z.name, emoji: z.emoji, ...toMap(z), radius: radiusToMap(z.radiusM), alertsOn: z.alertsEnabled })

/** Changement d'une zone de la maquette → corps de PATCH /zones/{id}. */
function zonePatch(before: SafeZone, after: SafeZone): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (before.label !== after.label && after.label.trim()) body.name = after.label.trim()
  if (before.emoji !== after.emoji) body.emoji = after.emoji
  if (before.radius !== after.radius) body.radiusM = radiusFromMap(after.radius)
  if (before.alertsOn !== after.alertsOn) body.alertsEnabled = after.alertsOn
  if (before.x !== after.x || before.y !== after.y) Object.assign(body, fromMap(after))
  return body
}

export default function GpsScreen() {
  const { anomaly, askPawriseAboutAlert, currentDog: dog } = useApp()

  const apiRef = useRef<MapApi | null>(null)
  // Position, trajet et zones : API-CORE (localisation simulée en attendant TimescaleDB).
  const [lastUpdate, setLastUpdate] = useState(Date.now())
  const [now, setNow] = useState(Date.now())
  const [stale, setStale] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [history, setHistory] = useState<{ x: number; y: number }[]>([])
  const [showHistory, setShowHistory] = useState(true)
  const [pos, setPos] = useState(dogPosition)

  const [zones, setZonesState] = useState<SafeZone[]>([])
  const [insideIds, setInsideIds] = useState<Record<string, boolean | null>>({})
  const loadPosition = async () => {
    const [location, points] = await Promise.all([places.location(dog.id), places.trail(dog.id)])
    if (location.latitude !== null && location.longitude !== null) setPos(toMap({ latitude: location.latitude, longitude: location.longitude }))
    if (location.recordedAt) setLastUpdate(new Date(location.recordedAt).getTime())
    setStale(location.stale)
    setHistory(points.map(toMap))
  }
  const load = async () => {
    const [apiZones] = await Promise.all([places.zones(dog.id), loadPosition()])
    setZonesState(apiZones.map(toSafeZone))
    setInsideIds(Object.fromEntries(apiZones.map((z) => [z.id, z.petInside])))
  }
  useEffect(() => { void load().catch(() => undefined) }, [dog.id, anomaly])
  // Position et trajet relus toutes les 5 s (les zones seulement à l'ouverture et après une modification).
  useEffect(() => {
    const timer = setInterval(() => void loadPosition().catch(() => undefined), 5000)
    return () => clearInterval(timer)
  }, [dog.id])

  // Modifications de la feuille Zones : appliquées tout de suite, enregistrées dans l'API (rayon et nom après 500 ms).
  const patchTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const setZones = (updater: (z: SafeZone[]) => SafeZone[]) => {
    setZonesState((current) => {
      const next = updater(current)
      for (const before of current) {
        const after = next.find((z) => z.id === before.id)
        if (!after) { void places.removeZone(before.id).catch(() => load()); continue }
        const body = zonePatch(before, after)
        if (!Object.keys(body).length) continue
        clearTimeout(patchTimers.current.get(after.id))
        patchTimers.current.set(after.id, setTimeout(() => void places.updateZone(after.id, body).then(() => load()).catch(() => load()), 500))
      }
      return next
    })
  }
  const addZone = async () => {
    const created = await places.createZone(dog.id, { name: `Nouvelle zone ${zones.length + 1}`, ...fromMap({ x: 620, y: 560 }), radiusM: radiusFromMap(110) })
    await load()
    return created.id
  }
  const [sheetOpen, setSheetOpen] = useState(false)
  const [selectedZone, setSelectedZone] = useState<string | null>(null)
  const [alertDismissed, setAlertDismissed] = useState(false)

  // Sortie de zone (démo) : la route de dev sort le chien de sa première zone, l'API le place hors du cercle.
  const leftZone = anomaly && zones[0] && insideIds[zones[0].id] === false ? zones[0] : null
  const displayPos = pos
  const trailPoints = history
  const mapFocus = leftZone
    ? {
        x: leftZone.x + (displayPos.x - leftZone.x) * 0.38,
        y: Math.min(leftZone.y, displayPos.y) - 120,
      }
    : displayPos
  const leftZoneId = leftZone?.id ?? null

  useEffect(() => {
    if (leftZoneId) setSelectedZone(leftZoneId)
  }, [leftZoneId])

  const secondsAgo = Math.max(0, Math.floor((now - lastUpdate) / 1000))

  // Live-updating recency; mark stale after 3 minutes.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (secondsAgo > 180) setStale(true)
  }, [secondsAgo])

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (refreshTimer.current) clearTimeout(refreshTimer.current) }, [])
  const refresh = () => {
    if (refreshing || !dog.connected) return
    setRefreshing(true)
    refreshTimer.current = setTimeout(() => {
      void load().catch(() => undefined).finally(() => setRefreshing(false))
    }, 600)
  }

  const showAlert = !!leftZone && !alertDismissed

  return (
    <div className="relative h-full w-full">
      <MapCanvas
        focus={mapFocus}
        recenterScale={leftZone ? 0.9 : 1.6}
        onApi={(api) => (apiRef.current = api)}
      >
        {/* breadcrumb trail */}
        <svg className="pointer-events-none absolute inset-0" width={1000} height={1000}>
          <polyline
            points={(showHistory ? trailPoints : []).map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={leftZone ? "var(--color-alert)" : "var(--color-primary)"}
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray="2 12"
          />
        </svg>

        {/* safe zone overlays */}
        {zones
          .filter((z) => z.id === leftZone?.id || !selectedZone || z.id === selectedZone)
          .map((z) => {
            const breached = leftZone?.id === z.id
            return (
              <div
                key={z.id}
                className="pointer-events-none absolute rounded-full"
                style={{
                  left: z.x,
                  top: z.y,
                  width: z.radius * 2,
                  height: z.radius * 2,
                  transform: "translate(-50%, -50%)",
                  border: breached ? "2.5px solid var(--color-alert)" : "2px solid var(--color-primary)",
                  background: breached ? "var(--color-alert-soft)" : "var(--color-good-soft)",
                  boxShadow: breached ? "0 0 0 8px var(--color-alert-soft)" : undefined,
                }}
              >
                <span
                  className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-background/80 px-2 py-0.5 text-[11px] font-semibold"
                  style={{ color: breached ? "var(--color-alert)" : "var(--color-primary)" }}
                >
                  {z.emoji} {z.label}{breached ? " · sortie" : ""}
                </span>
              </div>
            )
          })}

        <DogMarker x={displayPos.x} y={displayPos.y} photo={dog.photo} stale={stale || !dog.connected} alert={!!leftZone} />
      </MapCanvas>

      {/* top overlay */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 space-y-3 px-4"
        style={{ paddingTop: "calc(var(--pw-safe-top) + 14px)" }}
      >
        <div className="pointer-events-auto">
          <StatusCard secondsAgo={secondsAgo} stale={stale || !dog.connected} zoneName={leftZone?.label} />
        </div>
        {showAlert && leftZone && (
          <div className="pointer-events-auto">
            <AlertBanner
              message={`${dog.name} a quitté la zone de sécurité ${leftZone.label}.`}
              onOpen={() => askPawriseAboutAlert({ zone: leftZone.label })}
              onDismiss={() => setAlertDismissed(true)}
            />
          </div>
        )}
      </div>

      {/* right controls */}
      <div className="absolute bottom-28 right-4 z-20">
        <MapControls
          onZoomIn={() => apiRef.current?.zoomIn()}
          onZoomOut={() => apiRef.current?.zoomOut()}
          onRecenter={() => apiRef.current?.recenter()}
          onRefresh={refresh}
          refreshing={refreshing}
        />
      </div>

      <div className="absolute bottom-20 left-4 z-20">
        <button className="rounded-2xl bg-card px-3 py-2 text-xs" onClick={() => setShowHistory(!showHistory)}>{showHistory ? "Masquer le trajet" : "Voir le trajet"}</button>
      </div>
      {/* safe-zones entry */}
      <div className="absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
        <button
          onClick={() => setSheetOpen(true)}
          className="flex items-center gap-2 rounded-full border border-hairline bg-card/85 px-5 py-3 text-sm font-semibold shadow-2xl backdrop-blur-xl active:scale-95"
        >
          <Icon name="shield" size={18} strokeWidth={2.2} className={leftZone ? "text-alert" : "text-primary"} />
          Zones de sécurité
          {leftZone && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold"
              style={{ background: "var(--color-alert-soft)", color: "var(--color-alert)" }}
            >
              Sortie
            </span>
          )}
          <span className="rounded-full bg-elevated px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            {zones.length}
          </span>
        </button>
      </div>

      <SafeZonesSheet
        position={displayPos}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        zones={zones}
        setZones={setZones}
        onAdd={addZone}
        selectedId={selectedZone}
        onSelect={setSelectedZone}
        leftZoneId={leftZone?.id}
      />
    </div>
  )
}
