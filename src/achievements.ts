// Levels and badges from the backend (§5.7.10).
import { create } from "zustand";

export type Level = { xp: number; level: number; into: number; need: number };
export type Badge = {
  id: string;
  name: string;
  desc: string;
  goal: number;
  progress: number;
  earnedAt: number | null;
};
export type AchSnapshot = {
  global: Level;
  projects: Record<string, Level>;
  badges: Badge[];
  rules: Record<string, number>;
};
export type Award = { id: string; name: string; desc: string; ts: number };

type State = {
  snap: AchSnapshot | null;
  toasts: Award[];
  set: (s: AchSnapshot) => void;
  toast: (a: Award) => void;
  dismiss: (id: string) => void;
};

export const useAch = create<State>((set) => ({
  snap: null,
  toasts: [],
  set: (snap) => set({ snap }),
  toast: (a) => set((s) => ({ toasts: [...s.toasts.filter((t) => t.id !== a.id), a].slice(-3) })),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
