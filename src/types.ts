export type ToolCategory =
  | "read"
  | "search"
  | "edit"
  | "shell"
  | "test"
  | "git"
  | "install"
  | "web"
  | "mcp"
  | "agent"
  | "skill"
  | "task"
  | "other";

export type EventKind =
  | "session_start"
  | "session_end"
  | "prompt"
  | "tool_start"
  | "tool_ok"
  | "tool_fail"
  | "permission_wait"
  | "notification"
  | "subagent_start"
  | "subagent_stop"
  | "task_created"
  | "task_done"
  | "compact_start"
  | "compact_end"
  | "idle"
  | "api_error"
  | "interrupt";

export type AgentEvent = {
  id: string;
  ts: number;
  source: "hook" | "transcript";
  kind: EventKind;
  sessionId: string;
  agentId?: string;
  agentType?: string;
  projectId: string;
  cwd: string;
  tool?: { name: string; category: ToolCategory; summary: string };
  text?: string;
  toolUseId?: string;
};

export type ProjectRow = {
  id: string;
  name: string;
  root: string;
  lastActivity: number;
  sessionCount: number;
};

export type SessionRow = {
  id: string;
  projectId: string;
  projectName: string;
  cwd: string;
  startedAt: number;
  lastEventAt: number;
  lastKind?: string;
};

export type TokenRow = {
  projectId: string;
  projectName: string;
  input: number;
  output: number;
  cacheCreate: number;
  cacheRead: number;
  messages: number;
};

export type DebugSnapshot = {
  projects: ProjectRow[];
  activeSessions: SessionRow[];
  recentEvents: AgentEvent[];
  todayTokens: TokenRow[];
  today: string;
  backfillDone: boolean;
};
