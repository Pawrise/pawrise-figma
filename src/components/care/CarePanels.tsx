import { useApp } from "../../app-context"
import Sheet from "../Sheet"
import Alerts from "./Alerts"
import Reminders from "./Reminders"
// Les notifications « Soin à prévoir » (échéance < 24 h) sont créées par l'API-CORE.
export default function CarePanels({ panel, onClose }: { panel: "alerts" | "reminders" | null; onClose: () => void }) {
  useApp()
  return <Sheet open={!!panel} onClose={onClose} title={panel === "alerts" ? "Notifications & alertes" : "Rappels de soins"}>
    {panel === "alerts" && <Alerts onClose={onClose} />}
    {panel === "reminders" && <Reminders />}
  </Sheet>
}
