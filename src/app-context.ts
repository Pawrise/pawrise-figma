import { createContext, useContext } from "react";
import type { ChatController } from "./chat/useChat";
import type { CareState } from "./state/care";
import type { HealthController } from "./state/health";
import type { Preferences } from "./api/pawrise";
import type { Dog } from "./data/mock";

export type Tab = "health" | "map" | "chat" | "vet" | "profile";
export type Panel = "alerts" | "reminders" | null;

export type AppState = {
  care: CareState;
  panel: Panel;
  openPanel: (panel: Panel) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  health: HealthController;
  anomaly: boolean;
  setAnomaly: (v: boolean) => void;
  chat: ChatController;
  // Seed the contextual alert conversation and jump to the Chat tab.
  askPawriseAboutAlert: (context?: { zone?: string; indicator?: string }) => void;

  // Multi-dog support.
  dogs: Dog[];
  currentDog: Dog;
  setCurrentDogId: (id: string) => void;
  addDog: (dog: Dog) => void;
  /** Enregistre dans l'API ; renvoie un message d'erreur à afficher, ou `null`. */
  updateDog: (id: string, patch: Partial<Dog>) => Promise<string | null>;
  reloadDogs: () => Promise<void>;
  addingDog: boolean;
  setAddingDog: (v: boolean) => void;

  // App owner profile.
  user: UserProfile;
  setUser: (patch: Partial<UserProfile>) => Promise<string | null>;
  preferences: Preferences;
  setPreference: (key: keyof Preferences, value: boolean) => void;
  logout: () => void;
  destroyAccount: () => void;
};

export type UserProfile = {
  name: string;
  email: string;
  phone: string;
};

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppContext");
  return ctx;
}
