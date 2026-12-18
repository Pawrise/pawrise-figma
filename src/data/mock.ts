// Shared Pawrise seed data — one source of truth for dogs across all features.

export type OwnerRole = "chief" | "secondary";

export type DogOwner = {
  name: string;
  email: string;
  role: OwnerRole;
  pending?: boolean;
};

export type Dog = {
  id: string;
  name: string;
  breed: string;
  age: string;
  dob?: string; // ISO date
  sex?: "male" | "female";
  weight?: number; // kg
  height?: number; // cm
  medical?: string;
  coOwners?: string[]; // legacy pending invitation emails
  owners?: DogOwner[];
  ownerIds?: Record<string, string>; // e-mail → identifiant du compte (API), pour le transfert du rôle de chef
  photo: string;
  collarId: string;
  connected: boolean;
  battery: number;
};

// A few sample photos offered by the onboarding photo picker.
export const samplePhotos = [
  "https://images.unsplash.com/photo-1633722715463-d30f4f325e24?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&w=320&h=320&q=80",
  "https://images.unsplash.com/photo-1602241628512-459cdd3234fe?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&w=320&h=320&q=80",
  "https://images.unsplash.com/photo-1568572933382-74d440642117?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&w=320&h=320&q=80",
  "https://images.unsplash.com/photo-1587300003388-59208cc962cb?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&w=320&h=320&q=80",
];

// Map coordinates are in an abstract 0..1000 map-space (see MapCanvas).
export const dogPosition = { x: 512, y: 470 };

export type SafeZone = {
  id: string;
  label: string;
  emoji: string;
  x: number;
  y: number;
  radius: number;
  alertsOn: boolean;
};
