export type Severity = "low" | "medium" | "high" | "critical";
export type BlockerStatus = "open" | "resolved";
export type Priority = "low" | "medium" | "high";
export type SessionStatus = "planned" | "active" | "paused" | "completed";
export type DecisionStatus = "proposed" | "accepted" | "superseded";

export interface ProjectCounts {
  sessions: number;
  decisions: number;
  open_blockers: number;
  open_actions: number;
  handoffs: number;
  latest_session: Session | null;
  active_session: Session | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  repo_path: string;
  status: "active" | "archived";
  repo_state: "ok" | "missing" | "invalid" | "inaccessible";
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
  counts: ProjectCounts;
}

export interface GitFile {
  path: string;
  index: string;
  worktree: string;
  state: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitCommit {
  hash: string;
  short_hash: string;
  author: string;
  date: string;
  subject: string;
}

export interface GitSnapshotData {
  path: string;
  git_available: boolean;
  is_repo: boolean;
  error: string | null;
  branch: string | null;
  head: string | null;
  detached: boolean;
  empty_repo: boolean;
  commits: GitCommit[];
  files: GitFile[];
  files_truncated: boolean;
  counts: {
    staged: number;
    unstaged: number;
    untracked: number;
    conflicted: number;
    total: number;
  };
  diffstat: { files_changed: number; insertions: number; deletions: number };
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  dirty: boolean;
  inspected_at: string;
}

export interface Session {
  id: string;
  project_id: string;
  project_name: string | null;
  title: string;
  summary: string;
  accomplishments: string[];
  files_involved: string[];
  status: SessionStatus;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  git_snapshot: GitSnapshot | null;
  counts: { notes?: number; decisions?: number; blockers?: number; actions?: number; handoffs?: number };
}

export interface GitSnapshot {
  id: string;
  project_id: string;
  session_id: string | null;
  branch: string | null;
  commit_hash: string | null;
  dirty: boolean;
  payload: GitSnapshotData;
  captured_at: string;
}

export interface SessionNote {
  id: string;
  session_id?: string;
  kind: "note" | "finding" | "warning";
  content: string;
  created_at: string;
  updated_at: string;
}

export interface SessionDetail extends Session {
  project: {
    id: string;
    name: string;
    repo_path: string;
    status: string;
    description: string;
  } | null;
  notes: SessionNote[];
  decisions: Decision[];
  blockers: Blocker[];
  actions: ActionItem[];
  handoffs: HandoffSummary[];
}

export interface Decision {
  id: string;
  project_id: string;
  project_name: string | null;
  session_id: string | null;
  title: string;
  problem: string;
  solution: string;
  alternatives: string;
  reasoning: string;
  consequences: string;
  status: DecisionStatus;
  files: string[];
  created_at: string;
  updated_at: string;
}

export interface Blocker {
  id: string;
  project_id: string;
  project_name: string | null;
  session_id: string | null;
  title: string;
  description: string;
  severity: Severity;
  status: BlockerStatus;
  resolution_notes: string;
  files: string[];
  ticket_url: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface ActionItem {
  id: string;
  project_id: string;
  project_name: string | null;
  session_id: string | null;
  blocker_id: string | null;
  description: string;
  ticket_url: string;
  priority: Priority;
  completed: boolean;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface HandoffSummary {
  id: string;
  project_id: string;
  session_id: string | null;
  title: string;
  generated_by: "template" | "ai" | "external";
  context: Record<string, unknown>;
  edited: boolean;
  created_at: string;
  updated_at: string;
  character_count: number;
}

export interface Handoff extends HandoffSummary {
  content_markdown: string;
  project_name?: string | null;
  session?: Session;
  live_context?: { open_blockers: Blocker[] };
}

export interface TimelineEvent {
  id: string;
  project_id: string;
  project_name: string | null;
  event_type: string;
  title: string;
  detail: string;
  source: "relay" | "git" | "user";
  entity_type: string | null;
  entity_id: string | null;
  occurred_at: string;
}

export interface Overview {
  counts: {
    active_projects: number;
    archived_projects: number;
    active_sessions: number;
    open_blockers: number;
    critical_blockers: number;
    pending_actions: number;
    decisions: number;
    handoffs: number;
    sessions: number;
  };
  recent_projects: Project[];
  active_sessions: Session[];
  open_blockers: Blocker[];
  pending_actions: ActionItem[];
  activity: TimelineEvent[];
  repo_warnings: { project_id: string; project_name: string; repo_path: string }[];
  ai: { configured: boolean };
}

export interface DecisionPrompt {
  commit_hash: string | null;
  subject: string;
  suggested_title: string;
  question: string;
}

export interface TestRun {
  id: string;
  project_id: string;
  project_name: string | null;
  session_id: string | null;
  command: string;
  status: "passed" | "failed" | "skipped";
  summary: string;
  output_excerpt: string;
  duration_seconds: number | null;
  created_at: string;
}

export interface PluginManifest {
  name: string;
  version: string;
  description: string;
  commands: string[];
  file: string;
}

export interface LocalModel {
  name: string;
  size: number | null;
  modified_at: string | null;
  family: string | null;
}

export interface Workspace {
  project: Project;
  git: GitSnapshotData;
  repository_changed_since_last_session?: boolean;
  decision_prompts?: DecisionPrompt[];
  sessions: Session[];
  latest_session: Session | null;
  decisions: Decision[];
  blockers: Blocker[];
  actions: ActionItem[];
  handoffs: HandoffSummary[];
  activity: TimelineEvent[];
}

export interface SearchResult {
  entity_type: "project" | "session" | "decision" | "blocker" | "action" | "handoff";
  entity_id: string;
  project_id: string | null;
  project_name: string | null;
  title: string;
  subtitle: string;
  snippet: string;
  occurred_at: string | null;
  score: number;
  navigate: string;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  groups: Record<string, number>;
  total: number;
}

export interface AISettings {
  provider: "openai_compatible" | "ollama";
  base_url: string;
  model: string;
  enabled: boolean;
  has_api_key: boolean;
  updated_at?: string | null;
  defaults: Record<
    string,
    { base_url: string; model: string; key_required: boolean; hint: string }
  >;
}

export interface AppSettings {
  app: {
    name: string;
    version: string;
    data_dir: string;
    database_path: string;
    database_size_bytes: number;
    git_available: boolean;
    bind: string;
    secret_storage: string;
    environment: string;
  };
  ai: AISettings;
  counts: Record<string, number>;
}

export interface AIRunResponse {
  content: string;
  provider: string;
  model: string | null;
  fallback: boolean;
  notice: string;
  context_summary: Record<string, number | boolean>;
  generated_at: string;
}

export type AICapability =
  | "session_summary"
  | "handoff"
  | "decision_extraction"
  | "next_actions"
  | "blocker_summary"
  | "history_summary";
