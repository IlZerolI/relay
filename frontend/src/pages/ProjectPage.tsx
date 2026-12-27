import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Archive,
  Download,
  FileText,
  FolderGit2,
  Trash2,
  Plus,
  Rocket,
} from "lucide-react";
import { api, download } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDate, formatDateTime, parseLines, relativeTime } from "../lib/format";
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Panel,
  Select,
  Spinner,
  Tabs,
  Textarea,
} from "../components/ui";
import { useToast } from "../components/Toast";
import {
  PRIORITY_STYLES,
  SEVERITY_STYLES,
  SESSION_STATUS_STYLES,
} from "../lib/format";
import type { TabItem } from "../components/ui";
import type { Workspace } from "../lib/types";

const TABS: TabItem[] = [
  { id: "overview", label: "Overview" },
  { id: "sessions", label: "Sessions" },
  { id: "decisions", label: "Decisions" },
  { id: "blockers", label: "Blockers" },
  { id: "actions", label: "Next actions" },
  { id: "handoffs", label: "Handoffs" },
  { id: "activity", label: "Activity" },
];

export function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") || "overview";
  const setActiveTab = (tab: string) => setSearchParams({ tab }, { replace: true });

  const workspaceQuery = useQuery({
    queryKey: ["workspace", projectId],
    queryFn: () => api.projects.workspace(projectId!),
    enabled: !!projectId,
  });

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [blockerModalOpen, setBlockerModalOpen] = useState(false);
  const [handoffModalOpen, setHandoffModalOpen] = useState(false);

  if (!projectId) return null;
  if (workspaceQuery.isLoading) return <Spinner label="Loading workspace" />;
  if (workspaceQuery.isError || !workspaceQuery.data) {
    return (
      <ErrorState
        message={(workspaceQuery.error as Error)?.message ?? "Could not load workspace."}
        onRetry={() => workspaceQuery.refetch()}
      />
    );
  }

  const workspace = workspaceQuery.data;
  const project = workspace.project;
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace", projectId] });
    queryClient.invalidateQueries({ queryKey: ["overview"] });
  };

  const archiveMutation = useMutation({
    mutationFn: () =>
      project.status === "active" ? api.projects.archive(project.id) : api.projects.reopen(project.id),
    onSuccess: () => {
      invalidate();
      toast(project.status === "active" ? "Project archived." : "Project reopened.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FolderGit2 size={16} className="text-faint" aria-hidden />
            <h1 className="truncate text-[22px] font-semibold tracking-tight text-ink">{project.name}</h1>
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                project.status === "active"
                  ? "border-ok/25 bg-ok/8 text-ok"
                  : "border-line bg-overlay text-faint",
              )}
            >
              {project.status}
            </span>
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                project.repo_state === "ok"
                  ? "border-accent/25 bg-accent/8 text-accent"
                  : "border-danger/25 bg-danger/8 text-danger",
              )}
            >
              {project.repo_state === "ok" ? "repo ok" : project.repo_state}
            </span>
            {workspace?.repository_changed_since_last_session && (
              <span className="rounded border border-warn/25 bg-warn/8 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-warn">
                changed since last session
              </span>
            )}
          </div>
          {project.description && (
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-muted">{project.description}</p>
          )}
          <div className="mt-2 font-mono text-[10.5px] text-faint">{project.repo_path}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<Download size={13} />}
            onClick={() => download(`/api/projects/${project.id}/export`)}
          >
            Export JSON
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<Archive size={13} />}
            onClick={() => archiveMutation.mutate()}
            loading={archiveMutation.isPending}
          >
            {project.status === "active" ? "Archive" : "Reopen"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Rocket size={13} />}
            onClick={() => setSessionModalOpen(true)}
          >
            New session
          </Button>
        </div>
      </header>

      <Tabs items={TABS} value={activeTab} onChange={setActiveTab} />

      {activeTab === "overview" && (
        <OverviewTab
          workspace={workspace}
          onGenerateHandoff={() => setHandoffModalOpen(true)}
          onOpenSession={(id) => navigate(`/sessions/${id}`)}
        />
      )}
      {activeTab === "sessions" && (
        <SessionsTab
          workspace={workspace}
          onCreate={() => setSessionModalOpen(true)}
          onOpen={(id) => navigate(`/sessions/${id}`)}
          onChanged={invalidate}
        />
      )}
      {activeTab === "decisions" && (
        <DecisionsTab
          workspace={workspace}
          onCreate={() => setDecisionModalOpen(true)}
          onChanged={invalidate}
        />
      )}
      {activeTab === "blockers" && (
        <BlockersTab
          workspace={workspace}
          onCreate={() => setBlockerModalOpen(true)}
          onChanged={invalidate}
        />
      )}
      {activeTab === "actions" && (
        <ActionsTab workspace={workspace} projectId={project.id} onChanged={invalidate} />
      )}
      {activeTab === "handoffs" && (
        <HandoffsTab
          workspace={workspace}
          onGenerate={() => setHandoffModalOpen(true)}
          onChanged={invalidate}
        />
      )}
      {activeTab === "activity" && <ActivityTab projectId={project.id} />}

      <NewSessionModal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        projectId={project.id}
        onCreated={(session) => {
          setSessionModalOpen(false);
          invalidate();
          toast("Session created.", "success");
          navigate(`/sessions/${session.id}`);
        }}
      />
      <DecisionModal
        open={decisionModalOpen}
        onClose={() => setDecisionModalOpen(false)}
        projectId={project.id}
        onSaved={() => {
          setDecisionModalOpen(false);
          invalidate();
          toast("Decision recorded.", "success");
        }}
      />
      <BlockerModal
        open={blockerModalOpen}
        onClose={() => setBlockerModalOpen(false)}
        projectId={project.id}
        onSaved={() => {
          setBlockerModalOpen(false);
          invalidate();
          toast("Blocker tracked.", "success");
        }}
      />
      <GenerateHandoffModal
        open={handoffModalOpen}
        onClose={() => setHandoffModalOpen(false)}
        projectId={project.id}
        sessionId={workspace.latest_session?.id ?? null}
        onGenerated={(handoff) => {
          setHandoffModalOpen(false);
          invalidate();
          toast("Handoff generated.", "success");
          navigate(`/handoffs/${handoff.id}`);
        }}
      />
    </div>
  );
}

/* ------------------------------- Overview tab ------------------------------ */

function OverviewTab({
  workspace,
  onGenerateHandoff,
  onOpenSession,
}: {
  workspace: Workspace;
  onGenerateHandoff: () => void;
  onOpenSession: (id: string) => void;
}) {
  const git = workspace.git;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="Repository state" subtitle="Verified by Git on demand">
          {!git.is_repo ? (
            <EmptyState
              compact
              title="Not a Git repository"
              description={git.error ?? "RELAY could not inspect this directory as a repository."}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-accent/25 bg-accent/8 px-2 py-0.5 font-mono text-[11px] text-accent">
                  {git.branch ?? "detached"}
                </span>
                {git.head && (
                  <span className="font-mono text-[11px] text-faint">{git.head.slice(0, 12)}</span>
                )}
                <span
                  className={cn(
                    "rounded border px-2 py-0.5 font-mono text-[10.5px] uppercase",
                    git.dirty
                      ? "border-warn/25 bg-warn/8 text-warn"
                      : "border-ok/25 bg-ok/8 text-ok",
                  )}
                >
                  {git.dirty ? "dirty" : "clean"}
                </span>
                {git.upstream && (
                  <span className="font-mono text-[10.5px] text-faint">
                    {git.upstream} · ↑{git.ahead ?? 0} ↓{git.behind ?? 0}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded border border-line-soft bg-raised/40 px-2.5 py-2">
                  <div className="font-mono text-[16px] text-ink">{git.counts.staged}</div>
                  <div className="text-[10.5px] text-faint">staged</div>
                </div>
                <div className="rounded border border-line-soft bg-raised/40 px-2.5 py-2">
                  <div className="font-mono text-[16px] text-ink">{git.counts.unstaged}</div>
                  <div className="text-[10.5px] text-faint">unstaged</div>
                </div>
                <div className="rounded border border-line-soft bg-raised/40 px-2.5 py-2">
                  <div className="font-mono text-[16px] text-ink">{git.counts.untracked}</div>
                  <div className="text-[10.5px] text-faint">untracked</div>
                </div>
                <div className="rounded border border-line-soft bg-raised/40 px-2.5 py-2">
                  <div className="font-mono text-[16px] text-ink">
                    {git.diffstat.files_changed}
                  </div>
                  <div className="text-[10.5px] text-faint">changed files</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-muted">
                <span>
                  +{git.diffstat.insertions} / -{git.diffstat.deletions} lines
                </span>
                {git.commits[0] && (
                  <span className="truncate">
                    Latest: <span className="font-mono text-ink/80">{git.commits[0].short_hash}</span>{" "}
                    {git.commits[0].subject}
                  </span>
                )}
              </div>
              {git.files.length > 0 && (
                <div className="space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                    Changed files
                  </div>
                  <ul className="max-h-40 overflow-y-auto scroll-thin rounded border border-line-soft bg-base/40">
                    {git.files.slice(0, 40).map((file) => (
                      <li
                        key={file.path}
                        className="flex items-center justify-between gap-2 border-b border-line-soft/60 px-2.5 py-1.5 last:border-b-0"
                      >
                        <span className="truncate font-mono text-[11px] text-ink/85">{file.path}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1 font-mono text-[9.5px] uppercase",
                            file.state === "Untracked"
                              ? "text-info"
                              : file.staged
                                ? "text-ok"
                                : "text-warn",
                          )}
                        >
                          {file.state}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title="Latest session"
          subtitle={workspace.latest_session ? workspace.latest_session.status : "No session yet"}
          actions={
            <Button size="sm" variant="ghost" onClick={onGenerateHandoff}>
              Generate handoff
            </Button>
          }
        >
          {workspace.latest_session ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                    SESSION_STATUS_STYLES[workspace.latest_session.status],
                  )}
                >
                  {workspace.latest_session.status}
                </span>
                <span className="text-[13px] font-medium text-ink">{workspace.latest_session.title}</span>
              </div>
              <p className="text-[12px] leading-relaxed text-muted">
                {workspace.latest_session.summary || "No summary recorded yet."}
              </p>
              {workspace.latest_session.accomplishments.length > 0 && (
                <ul className="space-y-1">
                  {workspace.latest_session.accomplishments.slice(0, 4).map((item, index) => (
                    <li key={index} className="flex gap-2 text-[12px] text-ink/85">
                      <span className="text-accent">▸</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenSession(workspace.latest_session!.id)}
              >
                Open session
              </Button>
            </div>
          ) : (
            <EmptyState
              compact
              title="No session recorded"
              description="Start one to capture what you are working on."
            />
          )}
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel
          title="Open blockers"
          subtitle={`${workspace.blockers.filter((b) => b.status === "open").length} unresolved`}
        >
          {workspace.blockers.filter((b) => b.status === "open").length === 0 ? (
            <EmptyState compact title="No open blockers" description="Keep going." />
          ) : (
            <ul className="space-y-2">
              {workspace.blockers
                .filter((b) => b.status === "open")
                .slice(0, 6)
                .map((blocker) => (
                  <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/40 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                          SEVERITY_STYLES[blocker.severity],
                        )}
                      >
                        {blocker.severity}
                      </span>
                      <span className="truncate text-[12.5px] font-medium text-ink">{blocker.title}</span>
                    </div>
                    {blocker.description && (
                      <p className="mt-1 line-clamp-2 text-[11.5px] text-faint">{blocker.description}</p>
                    )}
                  </li>
                ))}
            </ul>
          )}
        </Panel>

        <Panel title="Next actions" subtitle={`${workspace.actions.filter((a) => !a.completed).length} pending`}>
          {workspace.actions.filter((a) => !a.completed).length === 0 ? (
            <EmptyState compact title="No pending actions" description="Define the next step." />
          ) : (
            <ul className="space-y-1.5">
              {workspace.actions
                .filter((a) => !a.completed)
                .slice(0, 8)
                .map((action) => (
                  <li key={action.id} className="flex items-start gap-2.5 py-1">
                    <span
                      className={cn(
                        "shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                        PRIORITY_STYLES[action.priority],
                      )}
                    >
                      {action.priority}
                    </span>
                    <span className="text-[12.5px] leading-snug text-ink/90">{action.description}</span>
                  </li>
                ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent decisions" subtitle={`${workspace.decisions.length} recorded`}>
          {workspace.decisions.length === 0 ? (
            <EmptyState compact title="No decisions" description="Record why you chose a solution." />
          ) : (
            <ul className="space-y-2">
              {workspace.decisions.slice(0, 5).map((decision) => (
                <li key={decision.id} className="rounded-md border border-line-soft bg-raised/40 px-3 py-2">
                  <div className="text-[12.5px] font-medium text-ink">{decision.title}</div>
                  {decision.solution && (
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] text-faint">{decision.solution}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ------------------------------- Sessions tab ----------------------------- */

function SessionsTab({
  workspace,
  onCreate,
  onOpen,
  onChanged,
}: {
  workspace: Workspace;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const finishMutation = useMutation({
    mutationFn: (id: string) => api.sessions.finish(id),
    onSuccess: () => {
      onChanged();
      toast("Session finished.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  return (
    <Panel
      title="Sessions"
      subtitle={`${workspace.sessions.length} total`}
      actions={
        <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={onCreate}>
          New session
        </Button>
      }
    >
      {workspace.sessions.length === 0 ? (
        <EmptyState
          title="No sessions yet"
          description="Start a session to capture what you are working on."
          action={
            <Button size="sm" variant="primary" onClick={onCreate}>
              Start session
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-line-soft">
          {workspace.sessions.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                      SESSION_STATUS_STYLES[session.status],
                    )}
                  >
                    {session.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpen(session.id)}
                    className="truncate text-[13px] font-medium text-ink hover:text-accent"
                  >
                    {session.title}
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-faint">
                  <span>{formatDateTime(session.started_at)}</span>
                  <span>·</span>
                  <span>{session.counts.notes ?? 0} notes</span>
                  <span>·</span>
                  <span>{session.counts.decisions ?? 0} decisions</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {session.status !== "completed" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => finishMutation.mutate(session.id)}
                    loading={finishMutation.isPending}
                  >
                    Finish
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => onOpen(session.id)}>
                  Open
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------- Decisions tab ----------------------------- */

function DecisionsTab({
  workspace,
  onCreate,
  onChanged,
}: {
  workspace: Workspace;
  onCreate: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const removeMutation = useMutation({
    mutationFn: (id: string) => api.decisions.remove(id),
    onSuccess: () => {
      onChanged();
      toast("Decision removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  return (
    <Panel
      title="Decisions"
      subtitle={`${workspace.decisions.length} recorded`}
      actions={
        <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={onCreate}>
          Record decision
        </Button>
      }
    >
      {(workspace.decision_prompts?.length ?? 0) > 0 && (
        <div className="mb-4 rounded-md border border-warn/20 bg-warn/[0.04] p-3">
          <div className="relay-mono text-warn">Decision prompts from recent commits</div>
          <ul className="mt-2 space-y-2">
            {workspace.decision_prompts!.map((prompt) => (
              <li key={prompt.commit_hash ?? prompt.subject} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] text-ink/90">{prompt.subject}</div>
                  <div className="text-[11px] text-faint">
                    {prompt.commit_hash ? `${prompt.commit_hash} · ` : ""}
                    {prompt.question}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={onCreate}>
                  Record
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {workspace.decisions.length === 0 ? (
        <EmptyState
          title="No decisions recorded"
          description="Capture the problem, the solution you chose, and why."
          action={
            <Button size="sm" variant="primary" onClick={onCreate}>
              Record decision
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {workspace.decisions.map((decision) => (
            <li key={decision.id} className="rounded-md border border-line-soft bg-raised/40 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[13px] font-semibold text-ink">{decision.title}</h3>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <span className="rounded border border-line bg-overlay px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-muted">
                      {decision.status}
                    </span>
                    {decision.files.slice(0, 3).map((file) => (
                      <span key={file} className="rounded border border-line-soft bg-base/40 px-1.5 py-0.5 font-mono text-[9.5px] text-faint">
                        {file}
                      </span>
                    ))}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    if (window.confirm(`Remove decision "${decision.title}"?`)) removeMutation.mutate(decision.id);
                  }}
                />
              </div>
              <div className="mt-3 grid gap-2 text-[12px] text-muted sm:grid-cols-2">
                {decision.problem && (
                  <div>
                    <div className="relay-mono text-faint mb-0.5">Problem</div>
                    <p className="leading-relaxed">{decision.problem}</p>
                  </div>
                )}
                {decision.solution && (
                  <div>
                    <div className="relay-mono text-faint mb-0.5">Chosen solution</div>
                    <p className="leading-relaxed text-ink/85">{decision.solution}</p>
                  </div>
                )}
                {decision.reasoning && (
                  <div className="sm:col-span-2">
                    <div className="relay-mono text-faint mb-0.5">Reasoning</div>
                    <p className="leading-relaxed">{decision.reasoning}</p>
                  </div>
                )}
                {decision.consequences && (
                  <div className="sm:col-span-2">
                    <div className="relay-mono text-faint mb-0.5">Consequences</div>
                    <p className="leading-relaxed">{decision.consequences}</p>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------- Blockers tab ----------------------------- */

function BlockersTab({
  workspace,
  onCreate,
  onChanged,
}: {
  workspace: Workspace;
  onCreate: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const resolveMutation = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) => api.blockers.resolve(id, notes),
    onSuccess: () => {
      onChanged();
      toast("Blocker resolved.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });
  const reopenMutation = useMutation({
    mutationFn: (id: string) => api.blockers.reopen(id),
    onSuccess: () => {
      onChanged();
      toast("Blocker reopened.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => api.blockers.remove(id),
    onSuccess: () => {
      onChanged();
      toast("Blocker removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const openBlockers = workspace.blockers.filter((b) => b.status === "open");
  const resolvedBlockers = workspace.blockers.filter((b) => b.status === "resolved");

  return (
    <div className="space-y-4">
      <Panel
        title="Open blockers"
        subtitle={`${openBlockers.length} unresolved`}
        actions={
          <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={onCreate}>
            Track blocker
          </Button>
        }
      >
        {openBlockers.length === 0 ? (
          <EmptyState title="No open blockers" description="Nothing is blocking progress." />
        ) : (
          <ul className="space-y-2.5">
            {openBlockers.map((blocker) => (
              <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/40 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                          SEVERITY_STYLES[blocker.severity],
                        )}
                      >
                        {blocker.severity}
                      </span>
                      <h3 className="text-[13px] font-medium text-ink">{blocker.title}</h3>
                    </div>
                    {blocker.description && (
                      <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{blocker.description}</p>
                    )}
                    {blocker.files.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {blocker.files.map((file) => (
                          <span key={file} className="rounded border border-line-soft bg-base/40 px-1.5 py-0.5 font-mono text-[9.5px] text-faint">
                            {file}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const notes = window.prompt("Resolution notes (optional):", "") ?? "";
                        resolveMutation.mutate({ id: blocker.id, notes });
                      }}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={13} />}
                      onClick={() => {
                        if (window.confirm(`Remove blocker "${blocker.title}"?`)) removeMutation.mutate(blocker.id);
                      }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {resolvedBlockers.length > 0 && (
        <Panel title="Resolved blockers" subtitle={`${resolvedBlockers.length} closed`}>
          <ul className="space-y-2">
            {resolvedBlockers.map((blocker) => (
              <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/30 px-3 py-2.5 opacity-80">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-ok/25 bg-ok/8 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-ok">
                        resolved
                      </span>
                      <span className="text-[12.5px] font-medium text-ink/80">{blocker.title}</span>
                    </div>
                    {blocker.resolution_notes && (
                      <p className="mt-1 text-[11.5px] text-faint">{blocker.resolution_notes}</p>
                    )}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => reopenMutation.mutate(blocker.id)}>
                    Reopen
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/* ------------------------------- Actions tab ------------------------------ */

function ActionsTab({
  workspace,
  projectId,
  onChanged,
}: {
  workspace: Workspace;
  projectId: string;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const createMutation = useMutation({
    mutationFn: () =>
      api.actions.create({ project_id: projectId, description: description.trim(), priority }),
    onSuccess: () => {
      setDescription("");
      onChanged();
      toast("Action added.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });
  const completeMutation = useMutation({
    mutationFn: (id: string) => api.actions.complete(id),
    onSuccess: () => onChanged(),
    onError: (error: Error) => toast(error.message, "error"),
  });
  const reopenMutation = useMutation({
    mutationFn: (id: string) => api.actions.reopen(id),
    onSuccess: () => onChanged(),
    onError: (error: Error) => toast(error.message, "error"),
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => api.actions.remove(id),
    onSuccess: () => {
      onChanged();
      toast("Action removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const pending = workspace.actions.filter((a) => !a.completed);
  const done = workspace.actions.filter((a) => a.completed);

  return (
    <div className="space-y-4">
      <Panel title="Add next action" subtitle="What should happen when you return to this project?">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!description.trim()) return;
            createMutation.mutate();
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <div className="min-w-[260px] flex-1">
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="e.g. Profile the migration splitter on a 10k-line file"
            />
          </div>
          <Select
            value={priority}
            onChange={(event) => setPriority(event.target.value as "low" | "medium" | "high")}
            options={[
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
            wrapClassName="w-32"
          />
          <Button type="submit" variant="primary" loading={createMutation.isPending}>
            Add
          </Button>
        </form>
      </Panel>

      <Panel title="Pending" subtitle={`${pending.length} to do`}>
        {pending.length === 0 ? (
          <EmptyState title="No pending actions" description="Add the next step above." />
        ) : (
          <ul className="space-y-2">
            {pending.map((action) => (
              <li key={action.id} className="flex items-start gap-3 rounded-md border border-line-soft bg-raised/40 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => completeMutation.mutate(action.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border border-line bg-base transition-colors hover:border-accent"
                  aria-label="Mark complete"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                        PRIORITY_STYLES[action.priority],
                      )}
                    >
                      {action.priority}
                    </span>
                    <span className="text-[12.5px] text-ink">{action.description}</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    if (window.confirm("Remove this action?")) removeMutation.mutate(action.id);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {done.length > 0 && (
        <Panel title="Completed" subtitle={`${done.length} done`}>
          <ul className="space-y-1.5">
            {done.map((action) => (
              <li key={action.id} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-muted">
                <button
                  type="button"
                  onClick={() => reopenMutation.mutate(action.id)}
                  className="h-4 w-4 shrink-0 rounded border border-ok/40 bg-ok/10 text-ok"
                  aria-label="Reopen action"
                >
                  ✓
                </button>
                <span className="flex-1 text-[12.5px] line-through">{action.description}</span>
                <span className="font-mono text-[10px] text-faint">
                  {formatDate(action.completed_at)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/* ------------------------------- Handoffs tab ----------------------------- */

function HandoffsTab({
  workspace,
  onGenerate,
  onChanged,
}: {
  workspace: Workspace;
  onGenerate: () => void;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const removeMutation = useMutation({
    mutationFn: (id: string) => api.handoffs.remove(id),
    onSuccess: () => {
      onChanged();
      toast("Handoff removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  return (
    <Panel
      title="Handoffs"
      subtitle={`${workspace.handoffs.length} generated`}
      actions={
        <Button size="sm" variant="primary" icon={<FileText size={13} />} onClick={onGenerate}>
          Generate handoff
        </Button>
      }
    >
      {workspace.handoffs.length === 0 ? (
        <EmptyState
          title="No handoffs yet"
          description="Generate a portable Markdown handoff to resume later or share with an agent."
          action={
            <Button size="sm" variant="primary" onClick={onGenerate}>
              Generate handoff
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {workspace.handoffs.map((handoff) => (
            <li key={handoff.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line-soft bg-raised/40 px-3 py-2.5">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/handoffs/${handoff.id}`)}
                  className="text-[13px] font-medium text-ink hover:text-accent"
                >
                  {handoff.title}
                </button>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-faint">
                  <span>{handoff.generated_by}</span>
                  <span>·</span>
                  <span>{handoff.character_count} chars</span>
                  <span>·</span>
                  <span>{relativeTime(handoff.created_at)}</span>
                  {handoff.edited && <span className="text-warn">edited</span>}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => navigate(`/handoffs/${handoff.id}`)}>
                  Open
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    if (window.confirm(`Remove handoff "${handoff.title}"?`)) removeMutation.mutate(handoff.id);
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------- Activity tab ----------------------------- */

function ActivityTab({ projectId }: { projectId: string }) {
  const timelineQuery = useQuery({
    queryKey: ["timeline", projectId],
    queryFn: () => api.timeline({ project_id: projectId, limit: 200 }),
  });

  if (timelineQuery.isLoading) return <Spinner label="Loading activity" />;
  if (timelineQuery.isError || !timelineQuery.data) {
    return (
      <ErrorState
        message={(timelineQuery.error as Error)?.message ?? "Could not load activity."}
        onRetry={() => timelineQuery.refetch()}
      />
    );
  }

  const events = timelineQuery.data.events;

  return (
    <Panel title="Project timeline" subtitle={`${events.length} events`}>
      {events.length === 0 ? (
        <EmptyState title="No activity" description="Events appear as you work and commit." />
      ) : (
        <ol className="relative space-y-3 border-l border-line-soft pl-4">
          {events.map((event) => (
            <li key={event.id} className="relative">
              <span
                className={cn(
                  "absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-base",
                  event.source === "git" ? "bg-accent" : "bg-muted",
                )}
              />
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                    event.source === "git"
                      ? "border-accent/25 bg-accent/8 text-accent"
                      : "border-line bg-overlay text-faint",
                  )}
                >
                  {event.event_type.replace(/_/g, " ")}
                </span>
                <span className="text-[10.5px] text-faint">{formatDateTime(event.occurred_at)}</span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-ink">{event.title}</div>
              {event.detail && <div className="mt-0.5 text-[11.5px] text-faint">{event.detail}</div>}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/* -------------------------------- Modals --------------------------------- */

function NewSessionModal({
  open,
  onClose,
  projectId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onCreated: (session: { id: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [status, setStatus] = useState<"active" | "planned">("active");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () =>
      api.sessions.create({
        project_id: projectId,
        title: title.trim(),
        summary: summary.trim(),
        status,
      }),
    onSuccess: (session) => onCreated(session),
    onError: (error: Error) => setErrors({ form: error.message }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a session"
      description="Capture what you are about to work on. You can edit everything later."
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={mutation.isPending} form="new-session-form" type="submit">
            Start session
          </Button>
        </>
      }
    >
      <form id="new-session-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) {
          setErrors({ title: "Session title is required." });
          return;
        }
        setErrors({});
        mutation.mutate();
      }} className="space-y-4">
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required error={errors.title} />
        <Select
          label="Initial status"
          value={status}
          onChange={(e) => setStatus(e.target.value as "active" | "planned")}
          options={[
            { value: "active", label: "Active — start now" },
            { value: "planned", label: "Planned — not started yet" },
          ]}
        />
        <Textarea label="Summary (optional)" value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
      </form>
    </Modal>
  );
}

function DecisionModal({
  open,
  onClose,
  projectId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [solution, setSolution] = useState("");
  const [alternatives, setAlternatives] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [consequences, setConsequences] = useState("");
  const [files, setFiles] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () =>
      api.decisions.create({
        project_id: projectId,
        title: title.trim(),
        problem: problem.trim(),
        solution: solution.trim(),
        alternatives: alternatives.trim(),
        reasoning: reasoning.trim(),
        consequences: consequences.trim(),
        files: parseLines(files),
      }),
    onSuccess: () => {
      setTitle("");
      setProblem("");
      setSolution("");
      setAlternatives("");
      setReasoning("");
      setConsequences("");
      setFiles("");
      setErrors({});
      onSaved();
    },
    onError: (error: Error) => setErrors({ form: error.message }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record a decision"
      description="Preserve the reasoning so future-you (and future agents) understand the trade-off."
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={mutation.isPending} form="decision-form" type="submit">
            Save decision
          </Button>
        </>
      }
    >
      <form id="decision-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) {
          setErrors({ title: "Title is required." });
          return;
        }
        setErrors({});
        mutation.mutate();
      }} className="space-y-3">
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required error={errors.title} />
        <Textarea label="Problem" value={problem} onChange={(e) => setProblem(e.target.value)} rows={2} />
        <Textarea label="Chosen solution" value={solution} onChange={(e) => setSolution(e.target.value)} rows={2} />
        <Textarea label="Alternatives considered" value={alternatives} onChange={(e) => setAlternatives(e.target.value)} rows={2} />
        <Textarea label="Reasoning" value={reasoning} onChange={(e) => setReasoning(e.target.value)} rows={3} />
        <Textarea label="Consequences" value={consequences} onChange={(e) => setConsequences(e.target.value)} rows={2} />
        <Textarea
          label="Related files (one per line)"
          value={files}
          onChange={(e) => setFiles(e.target.value)}
          rows={3}
          hint="File paths only — RELAY never reads their contents."
        />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
      </form>
    </Modal>
  );
}

function BlockerModal({
  open,
  onClose,
  projectId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [files, setFiles] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () =>
      api.blockers.create({
        project_id: projectId,
        title: title.trim(),
        description: description.trim(),
        severity,
        files: parseLines(files),
      }),
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setFiles("");
      setErrors({});
      onSaved();
    },
    onError: (error: Error) => setErrors({ form: error.message }),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Track a blocker"
      description="Describe what is stuck. Severity helps you triage later."
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={mutation.isPending} form="blocker-form" type="submit">
            Track blocker
          </Button>
        </>
      }
    >
      <form id="blocker-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim()) {
          setErrors({ title: "Title is required." });
          return;
        }
        setErrors({});
        mutation.mutate();
      }} className="space-y-4">
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required error={errors.title} />
        <Select
          label="Severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value as "low" | "medium" | "high" | "critical")}
          options={[
            { value: "low", label: "Low" },
            { value: "medium", label: "Medium" },
            { value: "high", label: "High" },
            { value: "critical", label: "Critical" },
          ]}
        />
        <Textarea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        <Textarea
          label="Related files (one per line)"
          value={files}
          onChange={(e) => setFiles(e.target.value)}
          rows={2}
        />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
      </form>
    </Modal>
  );
}

function GenerateHandoffModal({
  open,
  onClose,
  projectId,
  sessionId,
  onGenerated,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  sessionId: string | null;
  onGenerated: (handoff: { id: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [includeCommits, setIncludeCommits] = useState(true);
  const [commitLimit, setCommitLimit] = useState(8);
  const [includeGitStatus, setIncludeGitStatus] = useState(true);
  const [includeDecisions, setIncludeDecisions] = useState(true);
  const [includeBlockers, setIncludeBlockers] = useState(true);
  const [includeActions, setIncludeActions] = useState(true);
  const [includeHistory, setIncludeHistory] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      api.handoffs.create({
        project_id: projectId,
        session_id: sessionId,
        title: title.trim() || undefined,
        include_commits: includeCommits,
        commit_limit: commitLimit,
        include_git_status: includeGitStatus,
        include_decisions: includeDecisions,
        include_blockers: includeBlockers,
        include_actions: includeActions,
        include_handoffs_history: includeHistory,
      }),
    onSuccess: (handoff) => onGenerated(handoff),
    onError: (error: Error) => alert(error.message),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate handoff"
      description="Deterministic Markdown handoff from verified Git facts and recorded context. No AI required."
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
            Generate
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="space-y-1.5">
          <div className="relay-mono text-faint">Include</div>
          <Checkbox label="Working tree and uncommitted changes" checked={includeGitStatus} onChange={setIncludeGitStatus} />
          <Checkbox label="Recent commits" checked={includeCommits} onChange={setIncludeCommits} description={includeCommits ? "How many?" : undefined} />
          {includeCommits && (
            <div className="ml-6">
              <Input
                type="number"
                min={1}
                max={50}
                value={commitLimit}
                onChange={(e) => setCommitLimit(Number(e.target.value) || 1)}
                wrapClassName="w-24"
              />
            </div>
          )}
          <Checkbox label="Technical decisions" checked={includeDecisions} onChange={setIncludeDecisions} />
          <Checkbox label="Unresolved blockers" checked={includeBlockers} onChange={setIncludeBlockers} />
          <Checkbox label="Next actions" checked={includeActions} onChange={setIncludeActions} />
          <Checkbox
            label="Previous handoffs (last 3)"
            checked={includeHistory}
            onChange={setIncludeHistory}
            description="Includes their ids for continuity."
          />
        </div>
        {sessionId && (
          <p className="text-[11.5px] text-faint">
            Anchored to session: <span className="font-mono text-muted">{sessionId.slice(0, 8)}</span>
          </p>
        )}
      </div>
    </Modal>
  );
}

import { Checkbox } from "../components/ui";
