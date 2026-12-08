import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock3, Filter } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDateTime } from "../lib/format";
import { Button, EmptyState, ErrorState, Panel, Select, Spinner } from "../components/ui";
import { SESSION_STATUS_STYLES } from "../lib/format";

export function SessionsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [projectId, setProjectId] = useState("");
  const projectsQuery = useQuery({ queryKey: ["projects", true], queryFn: () => api.projects.list(true) });
  const sessionsQuery = useQuery({
    queryKey: ["sessions", status, projectId],
    queryFn: () => api.sessions.list({ status: status || undefined, project_id: projectId || undefined, limit: 200 }),
  });

  if (sessionsQuery.isLoading) return <Spinner label="Loading sessions" />;
  if (sessionsQuery.isError) {
    return (
      <ErrorState
        message={(sessionsQuery.error as Error).message}
        onRetry={() => sessionsQuery.refetch()}
      />
    );
  }

  const sessions = sessionsQuery.data?.sessions ?? [];

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">Sessions</h1>
          <p className="mt-1 text-[12.5px] text-muted">Every development session, across all projects.</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Filter size={13} className="text-faint" />
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={[
            { value: "", label: "All statuses" },
            { value: "active", label: "Active" },
            { value: "paused", label: "Paused" },
            { value: "completed", label: "Completed" },
            { value: "planned", label: "Planned" },
          ]}
          wrapClassName="w-40"
        />
        <Select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          options={[
            { value: "", label: "All projects" },
            ...(projectsQuery.data?.projects ?? []).map((project) => ({
              value: project.id,
              label: project.name,
            })),
          ]}
          wrapClassName="w-52"
        />
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={<Clock3 size={22} />}
          title="No sessions match"
          description="Start a session from a project workspace."
        />
      ) : (
        <Panel title="Sessions" subtitle={`${sessions.length} total`}>
          <ul className="divide-y divide-line-soft">
            {sessions.map((session) => (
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
                    <span className="truncate text-[13px] font-medium text-ink">{session.title}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-faint">
                    <span>{session.project_name}</span>
                    <span>·</span>
                    <span>{formatDateTime(session.started_at)}</span>
                    <span>·</span>
                    <span>{session.counts.notes ?? 0} notes</span>
                  </div>
                  {session.summary && (
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] text-muted">{session.summary}</p>
                  )}
                </div>
                <Button size="sm" variant="secondary" onClick={() => navigate(`/sessions/${session.id}`)}>
                  Open
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
