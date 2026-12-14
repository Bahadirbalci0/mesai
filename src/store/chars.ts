import { create } from "zustand";
import type { TraceEntry } from "../game/sim";

/** Recent character movements, shown in the debug panel (Faz 4 acceptance check). */
export const useCharTrace = create<{ trace: TraceEntry[]; push: (e: TraceEntry) => void }>(
  (set) => ({
    trace: [],
    push: (e) => set((st) => ({ trace: [...st.trace.slice(-49), e] })),
  }),
);
