import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AlertOctagon, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDate } from "../lib/format";
import { Button, EmptyState, ErrorState, Input, Modal, Panel, Select, Spinner, Textarea } from "../components/ui";
import { useToast } from "../components/Toast";
import { SEVERITY_STYLES } from "../lib/format";

export function BlockersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");

  const projectsQuery = useQuery({ queryKey: ["projects", true], queryFn: () => api.projects.list(true) });
  const blockersQuery = useQuery({
    queryKey: ["blockers", projectId, status],
    queryFn: () => api.blockers.list({ project_id: projectId || undefined, status: status || undefined }),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.blockers.create(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blockers"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      setOpen(false);
      toast("Blocker tracked.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) => api.blockers.resolve(id, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blockers"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      setResolveTarget(null);
      setResolutionNotes("");
      toast("Blocker resolved.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) => api.blockers.reopen(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blockers"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast("Blocker reopened.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.blockers.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["blockers"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast("Blocker removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const [form, setForm] = useState({
    project_id: "",
    title: "",
    description: "",
    severity: "medium" as "low" | "medium" | "high" | "critical",
    files: "",
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.project_id || !form.title.trim()) return;
    createMutation.mutate({
      project_id: form.project_id,
      title: form.title.trim(),
      description: form.description.trim(),
      severity: form.severity,
      files: form.files.split("\n").map((line) => line.trim()).filter(Boolean),
    });
  };

  if (blockersQuery.isLoading) return <Spinner label="Loading blockers" />;
  if (blockersQuery.isError) {
    return (
      <ErrorState
        message={(blockersQuery.error as Error).message}
        onRetry={() => blockersQuery.refetch()}
      />
    );
  }

  const blockers = blockersQuery.data?.blockers ?? [];

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">Blockers</h1>
          <p className="mt-1 text-[12.5px] text-muted">Unresolved problems that need attention.</p>
        </div>
        <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setOpen(true)}>
          Track blocker
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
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
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          options={[
            { value: "", label: "All statuses" },
            { value: "open", label: "Open" },
            { value: "resolved", label: "Resolved" },
          ]}
          wrapClassName="w-40"
        />
      </div>

      {blockers.length === 0 ? (
        <EmptyState
          icon={<AlertOctagon size={22} />}
          title="No blockers match"
          description="Track a problem when something is stuck."
          action={<Button variant="primary" size="sm" onClick={() => setOpen(true)}>Track blocker</Button>}
        />
      ) : (
        <div className="space-y-3">
          {blockers.map((blocker) => (
            <Panel key={blocker.id} bodyClassName="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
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
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                        blocker.status === "open"
                          ? "border-warn/25 bg-warn/8 text-warn"
                          : "border-ok/25 bg-ok/8 text-ok",
                      )}
                    >
                      {blocker.status}
                    </span>
                    <h3 className="text-[13.5px] font-medium text-ink">{blocker.title}</h3>
                  </div>
                  <div className="mt-1 text-[10.5px] text-faint">
                    {blocker.project_name} · {formatDate(blocker.created_at)}
                  </div>
                  {blocker.description && (
                    <p className="mt-2 text-[12px] leading-relaxed text-muted">{blocker.description}</p>
                  )}
                  {blocker.resolution_notes && (
                    <p className="mt-2 rounded border border-ok/15 bg-ok/5 px-2.5 py-1.5 text-[11.5px] text-ok/90">
                      {blocker.resolution_notes}
                    </p>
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
                  {blocker.status === "open" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setResolveTarget(blocker.id);
                        setResolutionNotes("");
                      }}
                    >
                      Resolve
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => reopenMutation.mutate(blocker.id)}>
                      Reopen
                    </Button>
                  )}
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
            </Panel>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Track a blocker"
        description="Describe what is stuck."
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button variant="primary" loading={createMutation.isPending} form="blocker-page-form" type="submit">
              Track
            </Button>
          </>
        }
      >
        <form id="blocker-page-form" noValidate onSubmit={submit} className="space-y-4">
          <Select
            label="Project"
            value={form.project_id}
            onChange={(e) => setForm({ ...form, project_id: e.target.value })}
            options={[
              { value: "", label: "Select a project" },
              ...(projectsQuery.data?.projects ?? []).map((project) => ({
                value: project.id,
                label: project.name,
              })),
            ]}
            required
          />
          <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <Select
            label="Severity"
            value={form.severity}
            onChange={(e) => setForm({ ...form, severity: e.target.value as "low" | "medium" | "high" | "critical" })}
            options={[
              { value: "low", label: "Low" },
              { value: "medium", label: "Medium" },
              { value: "high", label: "High" },
              { value: "critical", label: "Critical" },
            ]}
          />
          <Textarea label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} />
          <Textarea
            label="Related files (one per line)"
            value={form.files}
            onChange={(e) => setForm({ ...form, files: e.target.value })}
            rows={2}
          />
        </form>
      </Modal>

      <Modal
        open={!!resolveTarget}
        onClose={() => setResolveTarget(null)}
        title="Resolve blocker"
        description="Add notes about how it was fixed."
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResolveTarget(null)} disabled={resolveMutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={resolveMutation.isPending}
              onClick={() => resolveTarget && resolveMutation.mutate({ id: resolveTarget, notes: resolutionNotes })}
            >
              Resolve
            </Button>
          </>
        }
      >
        <Textarea
          label="Resolution notes"
          value={resolutionNotes}
          onChange={(e) => setResolutionNotes(e.target.value)}
          rows={4}
        />
      </Modal>
    </div>
  );
}
