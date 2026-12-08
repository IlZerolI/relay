import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Filter } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDateTime } from "../lib/format";
import { Button, EmptyState, ErrorState, Panel, Select, Spinner } from "../components/ui";

const EVENT_TYPES = [
  "project_created",
  "project_archived",
  "project_reopened",
  "session_created",
  "session_paused",
  "session_resumed",
  "session_completed",
  "decision_recorded",
  "blocker_opened",
  "blocker_resolved",
  "blocker_reopened",
  "action_created",
  "action_completed",
  "handoff_generated",
  "git_commit",
];

export function TimelinePage() {
  const [projectId, setProjectId] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [includeGit, setIncludeGit] = useState(true);
  const projectsQuery = useQuery({ queryKey: ["projects", true], queryFn: () => api.projects.list(true) });
  const timelineQuery = useQuery({
    queryKey: ["timeline", projectId, typeFilter, includeGit],
    queryFn: () =>
      api.timeline({
        project_id: projectId || undefined,
        types: typeFilter || undefined,
        include_git: includeGit,
        limit: 300,
      }),
  });

  if (timelineQuery.isLoading) return <Spinner label="Loading timeline" />;
  if (timelineQuery.isError || !timelineQuery.data) {
    return (
      <ErrorState
        message={(timelineQuery.error as Error)?.message ?? "Could not load timeline."}
        onRetry={() => timelineQuery.refetch()}
      />
    );
  }

  const events = timelineQuery.data.events;

  return (
    <div className="space-y-5 animate-fade">
      <header>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">Timeline</h1>
        <p className="mt-1 text-[12.5px] text-muted">Chronological development history across your projects.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Filter size={13} className="text-faint" />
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
        <Select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          options={[
            { value: "", label: "All event types" },
            ...EVENT_TYPES.map((type) => ({ value: type, label: type.replace(/_/g, " ") })),
          ]}
          wrapClassName="w-48"
        />
        <Button
          size="sm"
          variant={includeGit ? "primary" : "secondary"}
          onClick={() => setIncludeGit((value) => !value)}
        >
          Git commits {includeGit ? "on" : "off"}
        </Button>
      </div>

      <Panel title="Events" subtitle={`${events.length} entries`}>
        {events.length === 0 ? (
          <EmptyState title="No events" description="Events appear as you work and commit." />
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
                <div className="flex flex-wrap items-center gap-2">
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
                  {event.project_name && (
                    <span className="text-[10.5px] text-faint">· {event.project_name}</span>
                  )}
                </div>
                <div className="mt-0.5 text-[12.5px] text-ink">{event.title}</div>
                {event.detail && <div className="mt-0.5 text-[11.5px] text-faint">{event.detail}</div>}
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
