import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { Button, EmptyState, ErrorState, Input, Modal, Panel, Select, Spinner, Textarea } from "../components/ui";
import { useToast } from "../components/Toast";

export function DecisionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [projectId, setProjectId] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const projectsQuery = useQuery({ queryKey: ["projects", true], queryFn: () => api.projects.list(true) });
  const decisionsQuery = useQuery({
    queryKey: ["decisions", projectId, query],
    queryFn: () => api.decisions.list({ project_id: projectId || undefined, q: query || undefined }),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.decisions.create(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["decisions"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      setOpen(false);
      toast("Decision recorded.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.decisions.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["decisions"] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast("Decision removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const [form, setForm] = useState({
    project_id: "",
    title: "",
    problem: "",
    solution: "",
    alternatives: "",
    reasoning: "",
    consequences: "",
    files: "",
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.project_id || !form.title.trim()) return;
    createMutation.mutate({
      project_id: form.project_id,
      title: form.title.trim(),
      problem: form.problem.trim(),
      solution: form.solution.trim(),
      alternatives: form.alternatives.trim(),
      reasoning: form.reasoning.trim(),
      consequences: form.consequences.trim(),
      files: form.files.split("\n").map((line) => line.trim()).filter(Boolean),
    });
  };

  if (decisionsQuery.isLoading) return <Spinner label="Loading decisions" />;
  if (decisionsQuery.isError) {
    return (
      <ErrorState
        message={(decisionsQuery.error as Error).message}
        onRetry={() => decisionsQuery.refetch()}
      />
    );
  }

  const decisions = decisionsQuery.data?.decisions ?? [];

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">Decisions</h1>
          <p className="mt-1 text-[12.5px] text-muted">Searchable history of technical reasoning.</p>
        </div>
        <Button variant="primary" size="sm"           icon={<Plus size={13} />} onClick={() => setOpen(true)}>
          Record decision
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-md">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search decisions…"
            aria-label="Search decisions"
            className="h-8 w-full rounded-md border border-line bg-panel pl-8 pr-3 text-[12.5px] text-ink placeholder:text-faint focus:border-accent/50 focus:outline-none"
          />
        </div>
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

      {decisions.length === 0 ? (
        <EmptyState
          title="No decisions recorded"
          description="Record one to preserve the reasoning behind a choice."
          action={<Button variant="primary" size="sm" onClick={() => setOpen(true)}>Record decision</Button>}
        />
      ) : (
        <div className="space-y-3">
          {decisions.map((decision) => (
            <Panel key={decision.id} bodyClassName="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[13.5px] font-semibold text-ink">{decision.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-faint">
                    <span>{decision.project_name}</span>
                    <span>·</span>
                    <span>{formatDate(decision.created_at)}</span>
                    <span>·</span>
                    <span className="rounded border border-line bg-overlay px-1.5 py-0.5 font-mono uppercase">
                      {decision.status}
                    </span>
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
                {decision.alternatives && (
                  <div className="sm:col-span-2">
                    <div className="relay-mono text-faint mb-0.5">Alternatives</div>
                    <p className="leading-relaxed">{decision.alternatives}</p>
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
                {decision.files.length > 0 && (
                  <div className="sm:col-span-2 flex flex-wrap gap-1">
                    {decision.files.map((file) => (
                      <span key={file} className="rounded border border-line-soft bg-base/40 px-1.5 py-0.5 font-mono text-[9.5px] text-faint">
                        {file}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record a decision"
        description="Preserve the reasoning behind a technical choice."
        width="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={createMutation.isPending}>
              Cancel
            </Button>
            <Button variant="primary" loading={createMutation.isPending} form="decision-page-form" type="submit">
              Save
            </Button>
          </>
        }
      >
        <form id="decision-page-form" noValidate onSubmit={submit} className="space-y-3">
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
          <Textarea label="Problem" value={form.problem} onChange={(e) => setForm({ ...form, problem: e.target.value })} rows={2} />
          <Textarea label="Chosen solution" value={form.solution} onChange={(e) => setForm({ ...form, solution: e.target.value })} rows={2} />
          <Textarea label="Alternatives considered" value={form.alternatives} onChange={(e) => setForm({ ...form, alternatives: e.target.value })} rows={2} />
          <Textarea label="Reasoning" value={form.reasoning} onChange={(e) => setForm({ ...form, reasoning: e.target.value })} rows={3} />
          <Textarea label="Consequences" value={form.consequences} onChange={(e) => setForm({ ...form, consequences: e.target.value })} rows={2} />
          <Textarea
            label="Related files (one per line)"
            value={form.files}
            onChange={(e) => setForm({ ...form, files: e.target.value })}
            rows={2}
            hint="Paths only."
          />
        </form>
      </Modal>
    </div>
  );
}

