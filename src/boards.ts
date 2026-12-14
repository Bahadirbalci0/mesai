// Project boards (§5.7.4–5.7.5) and celebrations, as the backend sends them.
import { create } from "zustand";

export type PhaseStatus = "done" | "active" | "waiting";
export type Phase = { name: string; status: PhaseStatus; note: string };
export type Progress = {
  file: string;
  phases: Phase[];
  done: number;
  total: number;
  current: string | null;
  issues: string[];
};
export type GitInfo = {
  branch: string;
  dirty: number;
  ahead: number;
  behind: number;
  upstream: boolean;
  head: string;
  subject: string;
  ts: number;
};
export type Board = { projectId: string; progress: Progress | null; git: GitInfo | null };
export type CelebrationKind = "commit" | "push" | "phase_done";
export type Celebration = { projectId: string; kind: CelebrationKind; text: string; ts: number };

type BoardsState = {
  boards: Record<string, Board>;
  put: (b: Board) => void;
  setAll: (bs: Board[]) => void;
};

export const useBoards = create<BoardsState>((set) => ({
  boards: {},
  put: (b) => set((s) => ({ boards: { ...s.boards, [b.projectId]: b } })),
  setAll: (bs) => set({ boards: Object.fromEntries(bs.map((b) => [b.projectId, b])) }),
}));
