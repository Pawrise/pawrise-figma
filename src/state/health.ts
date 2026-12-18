import { useCallback, useEffect, useState } from "react"
import { health as healthApi, type ApiDashboard } from "../api/pawrise"
import { indicators as base, stateMeta, type HealthState, type Indicator, type IndicatorVariant, type Period, type Point } from "../data/health"

// Indicateur de la maquette ↔ code du contrat.
export const apiCode: Record<string, string> = { heart: "heart_rate", afib: "atrial_fibrillation", activity: "activity", sleep: "sleep", temperature: "temperature" }

const asState = (s: string | undefined | null): HealthState => (s === "watch" || s === "alert" ? s : "good")
const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })

function headline(id: string, d: ApiDashboard["indicators"]): string {
  if (id === "heart") return d.heartRate ? `${d.heartRate.heartRateBpm} bpm` : "—"
  if (id === "afib") return d.atrialFibrillation ? (d.atrialFibrillation.irregularBeatDetected ? "Rythme irrégulier" : "Rythme régulier") : "—"
  if (id === "activity") return d.activity ? `${d.activity.activityMin} min actives` : "—"
  if (id === "sleep") return d.sleep ? `${fr(d.sleep.sleepMin / 60)} h de sommeil` : "—"
  return d.temperature ? `${fr(d.temperature.temperatureC)} °C` : "—"
}
function stateOf(id: string, d: ApiDashboard["indicators"]): HealthState {
  const key = { heart: "heartRate", afib: "atrialFibrillation", activity: "activity", sleep: "sleep", temperature: "temperature" }[id] as keyof ApiDashboard["indicators"]
  return asState(d[key]?.state)
}

const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"]
function label(at: string, period: Period) {
  const d = new Date(at)
  return period === "today" ? `${d.getHours()}h` : period === "7d" ? DAYS[d.getDay()] : String(d.getDate())
}

/** Variante d'un indicateur à partir de l'API (les deux variantes de la maquette pointent dessus). */
function variantOf(id: string, dash: ApiDashboard, series?: Record<Period, Point[]>, text?: { message: string; detail: string }): IndicatorVariant {
  const state = stateOf(id, dash.indicators)
  return {
    state,
    status: stateMeta(state).label,
    message: text?.message ?? "",
    detail: text?.detail ?? "",
    headline: headline(id, dash.indicators),
    series: series ?? { today: [], "7d": [], "30d": [] },
  }
}

const withVariant = (ind: Indicator, v: IndicatorVariant): Indicator => ({ ...ind, normal: v, alerte: v })

/**
 * Santé du chien (API-CORE, simulée en attendant TimescaleDB). `anomaly` = score hors « bon » ; le bouton de
 * démo de la maquette bascule le scénario côté serveur (route de dev).
 */
export function useHealth(dogId: string) {
  const [dash, setDash] = useState<ApiDashboard | null>(null)
  const refresh = useCallback(async () => {
    if (!dogId || dogId === "pending") return
    try { setDash(await healthApi.dashboard(dogId)) } catch { setDash(null) }
  }, [dogId])
  useEffect(() => { void refresh() }, [refresh])

  const indicators = dash ? base.map((ind) => withVariant(ind, variantOf(ind.id, dash))) : []

  /** Détail : message, texte et séries des trois périodes. */
  const loadDetail = async (ind: Indicator): Promise<Indicator> => {
    if (!dash) return ind
    const code = apiCode[ind.id]
    const periods: Period[] = ["today", "7d", "30d"]
    const details = await Promise.all(periods.map((p) => healthApi.indicator(dogId, code, p)))
    const series = Object.fromEntries(
      periods.map((p, i) => [p, details[i].points.filter((pt) => pt.value !== null).map((pt) => ({ label: label(pt.at, p), value: pt.value as number }))]),
    ) as Record<Period, Point[]>
    const range = details[0].normalRange
    return { ...withVariant(ind, variantOf(ind.id, dash, series, details[0])), normalBand: range ? [range.min, range.max] : ind.normalBand }
  }

  return { dash, score: dash?.score ?? null, summary: dash?.summary ?? null, anomaly: !!dash?.state && dash.state !== "good", indicators, loadDetail, refresh }
}
export type HealthController = ReturnType<typeof useHealth>
