import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { FolderPlus, GitBranch, PlayCircle, Plus } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { relativeTime } from "../lib/format";
import { Button, EmptyState, ErrorState, Input, Panel, Select, Spinner, StatCard } from "../components/ui";
import {
  SESSION_STATUS_STYLES,
  SEVERITY_STYLES,
  PRIORITY_STYLES,
} from "../lib/format";

function SourceBadge({ source }: { source: string }) {
  return (
    <span
      className={cn(
        "rounded border px-1 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em]",
        source === "git"
          ? "border-accent/25 bg-accent/8 text-accent"
          : "border-line bg-overlay text-faint",
      )}
    >
      {source === "git" ? "Git" : "RELAY"}
    </span>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const overviewQuery = useQuery({ queryKey: ["overview"], queryFn: api.overview });
  const [projectFilter, setProjectFilter] = useState("");
  const [role, setRole] = useState<"developer" | "reviewer" | "manager">(() => {
    const stored = localStorage.getItem("relay-role");
    return stored === "reviewer" || stored === "manager" ? stored : "developer";
  });

  if (overviewQuery.isLoading) return <Spinner label="Loading overview" />;
  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorState
        message={(overviewQuery.error as Error)?.message ?? "Could not load the overview."}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }

  const overview = overviewQuery.data;
  const filteredRecentProjects = overview.recent_projects.filter((project) =>
    project.name.toLowerCase().includes(projectFilter.trim().toLowerCase()),
  );
  const hasProjects = overview.counts.active_projects > 0;
  const hasOpenBlockers = overview.open_blockers.length > 0;
  const hasPendingActions = overview.pending_actions.length > 0;

  return (
    <div className="space-y-6 animate-fade">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">Overview</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            Continuity across every project you are juggling.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-[160px]">
            <Select
              label="View as"
              value={role}
              onChange={(event) => {
                const next = event.target.value as "developer" | "reviewer" | "manager";
                setRole(next);
                localStorage.setItem("relay-role", next);
              }}
              options={[
                { value: "developer", label: "Developer" },
                { value: "reviewer", label: "Reviewer" },
                { value: "manager", label: "Manager" },
              ]}
            />
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate("/search")}>
            Search context
          </Button>
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => navigate("/projects")}>
            Register project
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active projects" value={overview.counts.active_projects} tone="accent" />
        <StatCard
          label="Active sessions"
          value={overview.counts.active_sessions}
          hint={overview.counts.active_sessions ? "In progress right now" : "Nothing running"}
        />
        <StatCard
          label="Open blockers"
          value={overview.counts.open_blockers}
          tone={overview.counts.critical_blockers ? "danger" : "default"}
          hint={overview.counts.critical_blockers ? `${overview.counts.critical_blockers} high or critical` : "All clear"}
        />
        <StatCard
          label="Pending actions"
          value={overview.counts.pending_actions}
          hint={`${overview.counts.decisions} decisions recorded`}
        />
      </div>

      {!hasProjects && (
        <EmptyState
          icon={<FolderPlus size={22} />}
          title="No projects registered yet"
          description="Point RELAY at an existing repository. It will read the Git state and let you start tracking sessions, decisions and blockers."
          action={
            <Button variant="primary" size="sm" onClick={() => navigate("/projects")}>
              Register your first project
            </Button>
          }
        />
      )}

      {hasProjects && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Panel
              title="Active sessions"
              subtitle="Work currently in progress"
              actions={
                <Button variant="ghost" size="sm" onClick={() => navigate("/sessions")}>
                  All sessions
                </Button>
              }
            >
              {overview.active_sessions.length === 0 ? (
                <EmptyState
                  compact
                  title="No active sessions"
                  description="Start one from a project workspace to capture what you are doing."
                />
              ) : (
                <ul className="space-y-2">
                  {overview.active_sessions.map((session) => (
                    <li
                      key={session.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-line-soft bg-raised/60 px-3 py-2.5 transition-colors hover:bg-raised"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em]",
                              SESSION_STATUS_STYLES[session.status],
                            )}
                          >
                            {session.status}
                          </span>
                          <span className="truncate text-[13px] font-medium text-ink">{session.title}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11.5px] text-faint">
                          <span>{session.project_name}</span>
                          <span>·</span>
                          <span>{relativeTime(session.started_at)}</span>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<PlayCircle size={13} />}
                        onClick={() => navigate(`/sessions/${session.id}`)}
                      >
                        Continue
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel
              title="Recent projects"
              subtitle="Last touched first"
              actions={
                <Button variant="ghost" size="sm" onClick={() => navigate("/projects")}>
                  Manage
                </Button>
              }
            >
              <div className="mb-2">
                <Input
                  value={projectFilter}
                  onChange={(event) => setProjectFilter(event.target.value)}
                  placeholder="Filter recent projects…"
                  aria-label="Filter recent projects"
                />
              </div>
              <div className="grid gap-2.5 md:grid-cols-2">
                {filteredRecentProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => navigate(`/projects/${project.id}`)}
                    className="group flex flex-col gap-2.5 rounded-md border border-line-soft bg-raised/40 p-3 text-left transition-colors hover:border-line hover:bg-raised"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">{project.name}</span>
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em]",
                          project.status === "active"
                            ? "border-ok/25 bg-ok/8 text-ok"
                            : "border-line bg-overlay text-faint",
                        )}
                      >
                        {project.status}
                      </span>
                    </div>
                    <div className="font-mono text-[10.5px] text-faint truncate">{project.repo_path}</div>
                    <div className="flex items-center gap-3 text-[11px] text-muted">
                      <span>{project.counts.sessions} sessions</span>
                      <span>{project.counts.decisions} decisions</span>
                      {project.counts.open_blockers > 0 && (
                        <span className="text-danger">{project.counts.open_blockers} blockers</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10.5px] text-faint">
                      <GitBranch size={11} aria-hidden />
                      {project.repo_state === "ok" ? "repository ok" : project.repo_state}
                      <span className="ml-auto">{relativeTime(project.updated_at)}</span>
                    </div>
                  </button>
                ))}
              </div>
            </Panel>
          </div>

          <div className="space-y-4">
            {role !== "manager" && (
            <Panel
              title="Open blockers"
              subtitle={hasOpenBlockers ? `${overview.counts.open_blockers} unresolved` : "Nothing blocking"}
              actions={
                <Button variant="ghost" size="sm" onClick={() => navigate("/blockers")}>
                  All
                </Button>
              }
            >
              {overview.open_blockers.length === 0 ? (
                <EmptyState compact title="No open blockers" description="Good. Keep it that way." />
              ) : (
                <ul className="space-y-2">
                  {overview.open_blockers.map((blocker) => (
                    <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/40 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase", SEVERITY_STYLES[blocker.severity])}>
                          {blocker.severity}
                        </span>
                        <span className="truncate text-[12.5px] font-medium text-ink">{blocker.title}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-faint">{blocker.project_name}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            )}

            {role === "developer" && (
            <Panel
              title="Pending next actions"
              subtitle={hasPendingActions ? `${overview.counts.pending_actions} to do` : "Nothing queued"}
            >
              {overview.pending_actions.length === 0 ? (
                <EmptyState compact title="No pending actions" description="Define the next step from a project workspace." />
              ) : (
                <ul className="space-y-1.5">
                  {overview.pending_actions.map((action) => (
                    <li key={action.id} className="flex items-start gap-2.5 rounded-md px-1.5 py-1.5">
                      <span
                        className={cn(
                          "mt-0.5 rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                          PRIORITY_STYLES[action.priority],
                        )}
                      >
                        {action.priority}
                      </span>
                      <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink/90">{action.description}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            )}

            <Panel title="Recent activity" subtitle="Across all projects">
              {overview.activity.length === 0 ? (
                <EmptyState compact title="No activity yet" description="Events appear as you work." />
              ) : (
                <ul className="space-y-2.5">
                  {overview.activity.map((event) => (
                    <li key={event.id} className="flex items-start gap-2.5">
                      <SourceBadge source={event.source} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] text-ink/90">{event.title}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-faint">
                          <span>{event.project_name}</span>
                          <span>·</span>
                          <span>{relativeTime(event.occurred_at)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
