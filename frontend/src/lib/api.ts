import type {
  AICapability,
  AIRunResponse,
  AISettings,
  ActionItem,
  AppSettings,
  Blocker,
  Decision,
  Handoff,
  LocalModel,
  PluginManifest,
  HandoffSummary,
  Overview,
  Project,
  SearchResponse,
  Session,
  SessionDetail,
  SessionNote,
  TestRun,
  TimelineEvent,
  Workspace,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init?.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers: { ...headers, ...(init?.headers || {}) } });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "Cannot reach the RELAY backend. Make sure the API server is running on 127.0.0.1:8000.",
    );
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      response.status,
      error?.code || "request_failed",
      error?.message || `Request failed with status ${response.status}.`,
    );
  }
  return payload as T;
}

const json = (value: unknown) => JSON.stringify(value);

export const api = {
  raw: request,

  overview: () => request<Overview>("/api/overview"),
  settings: () => request<AppSettings>("/api/settings"),

  projects: {
    list: (includeArchived = false) =>
      request<{ projects: Project[]; total: number }>(
        `/api/projects?include_archived=${includeArchived}`,
      ),
    get: (id: string) =>
      request<Project & { git: Workspace["git"]; sessions: Session[]; handoffs: HandoffSummary[] }>(
        `/api/projects/${id}`,
      ),
    workspace: (id: string) => request<Workspace>(`/api/projects/${id}/workspace`),
    create: (body: { name: string; description: string; repo_path: string }) =>
      request<Project>("/api/projects", { method: "POST", body: json(body) }),
    update: (id: string, body: Partial<{ name: string; description: string; repo_path: string }>) =>
      request<Project>(`/api/projects/${id}`, { method: "PATCH", body: json(body) }),
    archive: (id: string) => request<Project>(`/api/projects/${id}/archive`, { method: "POST" }),
    reopen: (id: string) => request<Project>(`/api/projects/${id}/reopen`, { method: "POST" }),
    remove: (id: string) => request<void>(`/api/projects/${id}`, { method: "DELETE" }),
    git: (id: string) => request<Workspace["git"]>(`/api/projects/${id}/git`),
  },

  sessions: {
    list: (params: { project_id?: string; status?: string; limit?: number } = {}) => {
      const query = new URLSearchParams();
      if (params.project_id) query.set("project_id", params.project_id);
      if (params.status) query.set("status", params.status);
      query.set("limit", String(params.limit ?? 100));
      return request<{ sessions: Session[] }>(`/api/sessions?${query.toString()}`);
    },
    get: (id: string) => request<SessionDetail>(`/api/sessions/${id}`),
    create: (body: {
      project_id: string;
      title: string;
      summary?: string;
      status?: string;
      accomplishments?: string[];
      files_involved?: string[];
    }) => request<Session>("/api/sessions", { method: "POST", body: json(body) }),
    update: (
      id: string,
      body: Partial<{
        title: string;
        summary: string;
        accomplishments: string[];
        files_involved: string[];
      }>,
    ) => request<Session>(`/api/sessions/${id}`, { method: "PATCH", body: json(body) }),
    start: (id: string) => request<Session>(`/api/sessions/${id}/start`, { method: "POST" }),
    pause: (id: string) => request<Session>(`/api/sessions/${id}/pause`, { method: "POST" }),
    resume: (id: string) => request<Session>(`/api/sessions/${id}/resume`, { method: "POST" }),
    finish: (id: string) => request<Session>(`/api/sessions/${id}/finish`, { method: "POST" }),
    remove: (id: string) => request<void>(`/api/sessions/${id}`, { method: "DELETE" }),
    addNote: (id: string, body: { content: string; kind?: string }) =>
      request<SessionNote>(`/api/sessions/${id}/notes`, { method: "POST", body: json(body) }),
  },

  notes: {
    update: (id: string, body: { content: string }) =>
      request<SessionNote>(`/api/notes/${id}`, { method: "PATCH", body: json(body) }),
    remove: (id: string) => request<void>(`/api/notes/${id}`, { method: "DELETE" }),
  },

  decisions: {
    list: (params: { project_id?: string; session_id?: string; q?: string } = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => value && query.set(key, value));
      return request<{ decisions: Decision[] }>(`/api/decisions?${query.toString()}`);
    },
    get: (id: string) => request<Decision>(`/api/decisions/${id}`),
    create: (body: Record<string, unknown>) =>
      request<Decision>("/api/decisions", { method: "POST", body: json(body) }),
    update: (id: string, body: Record<string, unknown>) =>
      request<Decision>(`/api/decisions/${id}`, { method: "PATCH", body: json(body) }),
    remove: (id: string) => request<void>(`/api/decisions/${id}`, { method: "DELETE" }),
  },

  blockers: {
    list: (params: { project_id?: string; session_id?: string; status?: string } = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => value && query.set(key, value));
      return request<{ blockers: Blocker[] }>(`/api/blockers?${query.toString()}`);
    },
    create: (body: Record<string, unknown>) =>
      request<Blocker>("/api/blockers", { method: "POST", body: json(body) }),
    update: (id: string, body: Record<string, unknown>) =>
      request<Blocker>(`/api/blockers/${id}`, { method: "PATCH", body: json(body) }),
    resolve: (id: string, resolution_notes: string) =>
      request<Blocker>(`/api/blockers/${id}/resolve`, {
        method: "POST",
        body: json({ resolution_notes }),
      }),
    reopen: (id: string) => request<Blocker>(`/api/blockers/${id}/reopen`, { method: "POST" }),
    remove: (id: string) => request<void>(`/api/blockers/${id}`, { method: "DELETE" }),
  },

  actions: {
    list: (params: { project_id?: string; session_id?: string; completed?: boolean } = {}) => {
      const query = new URLSearchParams();
      if (params.project_id) query.set("project_id", params.project_id);
      if (params.session_id) query.set("session_id", params.session_id);
      if (params.completed !== undefined) query.set("completed", String(params.completed));
      return request<{ actions: ActionItem[] }>(`/api/actions?${query.toString()}`);
    },
    create: (body: Record<string, unknown>) =>
      request<ActionItem>("/api/actions", { method: "POST", body: json(body) }),
    update: (id: string, body: Record<string, unknown>) =>
      request<ActionItem>(`/api/actions/${id}`, { method: "PATCH", body: json(body) }),
    complete: (id: string) => request<ActionItem>(`/api/actions/${id}/complete`, { method: "POST" }),
    reopen: (id: string) => request<ActionItem>(`/api/actions/${id}/reopen`, { method: "POST" }),
    remove: (id: string) => request<void>(`/api/actions/${id}`, { method: "DELETE" }),
  },

  handoffs: {
    list: (params: { project_id?: string; session_id?: string } = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => value && query.set(key, value));
      return request<{ handoffs: HandoffSummary[] }>(`/api/handoffs?${query.toString()}`);
    },
    get: (id: string) => request<Handoff>(`/api/handoffs/${id}`),
    create: (body: Record<string, unknown>) =>
      request<Handoff>("/api/handoffs", { method: "POST", body: json(body) }),
    import: (body: Record<string, unknown>) =>
      request<Handoff>("/api/handoffs/import", { method: "POST", body: json(body) }),
    update: (id: string, body: { title?: string; content_markdown?: string }) =>
      request<Handoff>(`/api/handoffs/${id}`, { method: "PATCH", body: json(body) }),
    remove: (id: string) => request<void>(`/api/handoffs/${id}`, { method: "DELETE" }),
    exportUrl: (id: string) => `/api/handoffs/${id}/export`,
  },

  timeline: (params: {
    project_id?: string;
    types?: string;
    start?: string;
    end?: string;
    include_git?: boolean;
    limit?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.project_id) query.set("project_id", params.project_id);
    if (params.types) query.set("types", params.types);
    if (params.start) query.set("start", params.start);
    if (params.end) query.set("end", params.end);
    if (params.include_git !== undefined) query.set("include_git", String(params.include_git));
    if (params.limit) query.set("limit", String(params.limit));
    return request<{ events: TimelineEvent[]; total: number }>(`/api/timeline?${query.toString()}`);
  },

  search: (q: string, projectId?: string) => {
    const query = new URLSearchParams({ q });
    if (projectId) query.set("project_id", projectId);
    return request<SearchResponse>(`/api/search?${query.toString()}`);
  },

  testRuns: {
    list: (params: { project_id?: string; session_id?: string } = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => value && query.set(key, value));
      return request<{ test_runs: TestRun[] }>(`/api/test-runs?${query.toString()}`);
    },
    create: (body: Record<string, unknown>) =>
      request<TestRun>("/api/test-runs", { method: "POST", body: json(body) }),
    remove: (id: string) => request<void>(`/api/test-runs/${id}`, { method: "DELETE" }),
  },

  plugins: () =>
    request<{ directory: string; plugins: PluginManifest[]; errors: { file: string; error: string }[] }>(
      "/api/plugins",
    ),

  sync: {
    exportUrl: () => "/api/sync/export",
    import: (bundle: unknown) =>
      request<{ ok: boolean; imported: Record<string, number> }>("/api/sync/import", {
        method: "POST",
        body: json(bundle),
      }),
  },

  backup: {
    downloadUrl: () => "/api/backup",
    restore: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return request<{ ok: boolean; message: string }>("/api/backup/restore", {
        method: "POST",
        body,
      });
    },
  },

  ai: {
    settings: () => request<{ ai: AISettings }>("/api/settings/ai"),
    saveSettings: (body: Record<string, unknown>) =>
      request<{ ai: AISettings }>("/api/settings/ai", { method: "PUT", body: json(body) }),
    models: () =>
      request<{ base_url: string; models: LocalModel[]; available: boolean; error: string | null }>(
        "/api/ai/models",
      ),
    pull: (model: string) =>
      request<{ ok: boolean; model: string; message: string }>("/api/ai/models/pull", {
        method: "POST",
        body: json({ model }),
      }),
    test: () =>
      request<{ ok: boolean; provider: string; model: string; preview?: string; error?: string }>(
        "/api/settings/ai/test",
        { method: "POST" },
      ),
    run: (body: {
      capability: AICapability;
      project_id: string;
      session_id?: string;
      context?: Record<string, boolean>;
      instruction?: string;
    }) => request<AIRunResponse>("/api/ai/run", { method: "POST", body: json(body) }),
    preview: (body: {
      capability: AICapability;
      project_id: string;
      session_id?: string;
      context?: Record<string, boolean>;
      instruction?: string;
    }) =>
      request<{ context: Record<string, unknown>; context_summary: Record<string, unknown>; prompt_characters: number }>(
        "/api/ai/preview",
        { method: "POST", body: json(body) },
      ),
  },
};

export function download(url: string, filename?: string) {
  const link = document.createElement("a");
  link.href = url;
  if (filename) link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
