import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, ArchiveRestore, FolderPlus, Search, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { relativeTime } from "../lib/format";
import { Button, EmptyState, ErrorState, Input, Modal, Panel, Spinner, Textarea } from "../components/ui";
import { useToast } from "../components/Toast";

export function ProjectsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [registerOpen, setRegisterOpen] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ["projects", includeArchived],
    queryFn: () => api.projects.list(includeArchived),
  });

  const filtered = (projectsQuery.data?.projects ?? []).filter((project) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return (
      project.name.toLowerCase().includes(needle) ||
      project.description.toLowerCase().includes(needle) ||
      project.repo_path.toLowerCase().includes(needle)
    );
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api.projects.archive(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast("Project archived.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) => api.projects.reopen(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast("Project reopened.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api.projects.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast("Project removed from RELAY.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  if (projectsQuery.isLoading) return <Spinner label="Loading projects" />;
  if (projectsQuery.isError) {
    return (
      <ErrorState
        message={(projectsQuery.error as Error).message}
        onRetry={() => projectsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-ink">Projects</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            Register existing repositories. RELAY reads their Git state and keeps the context.
          </p>
        </div>
        <Button variant="primary" size="sm" icon={<FolderPlus size={14} />} onClick={() => setRegisterOpen(true)}>
          Register project
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-md">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by name, description or path…"
            aria-label="Filter projects"
            className="h-8 w-full rounded-md border border-line bg-panel pl-8 pr-3 text-[12.5px] text-ink placeholder:text-faint focus:border-accent/50 focus:outline-none"
          />
        </div>
        <Button
          size="sm"
          variant={includeArchived ? "primary" : "secondary"}
          onClick={() => setIncludeArchived((value) => !value)}
        >
          {includeArchived ? "Including archived" : "Archived hidden"}
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderPlus size={22} />}
          title={search ? "No projects match" : "No projects registered"}
          description={
            search
              ? "Adjust the filter or register a new project."
              : "Register an existing repository to get started."
          }
          action={
            <Button variant="primary" size="sm" onClick={() => setRegisterOpen(true)}>
              Register project
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((project) => (
            <Panel
              key={project.id}
              className="transition-colors hover:border-[#2f353e]"
              bodyClassName="p-0"
            >
              <button
                type="button"
                onClick={() => navigate(`/projects/${project.id}`)}
                className="block w-full p-4 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-[14px] font-semibold text-ink">{project.name}</h3>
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
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-muted">
                      {project.description || "No description recorded."}
                    </p>
                    <div className="mt-2.5 font-mono text-[10.5px] text-faint truncate">{project.repo_path}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span>{project.counts.sessions} sessions</span>
                  <span>{project.counts.decisions} decisions</span>
                  <span>{project.counts.open_blockers} open blockers</span>
                  <span>{project.counts.open_actions} pending actions</span>
                  <span className="ml-auto text-faint">{relativeTime(project.updated_at)}</span>
                </div>
              </button>
              <div className="flex items-center justify-end gap-1.5 border-t border-line-soft px-3 py-2">
                {project.status === "active" ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Archive size={13} />}
                    onClick={() => archiveMutation.mutate(project.id)}
                    loading={archiveMutation.isPending}
                  >
                    Archive
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArchiveRestore size={13} />}
                    onClick={() => reopenMutation.mutate(project.id)}
                    loading={reopenMutation.isPending}
                  >
                    Reopen
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  onClick={() => {
                    if (window.confirm(`Remove "${project.name}" from RELAY? This deletes its sessions, decisions, blockers and handoffs.`)) {
                      removeMutation.mutate(project.id);
                    }
                  }}
                  loading={removeMutation.isPending}
                >
                  Remove
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      <RegisterProjectModal open={registerOpen} onClose={() => setRegisterOpen(false)} />
    </div>
  );
}

function RegisterProjectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [repoPath, setRepoPath] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: () =>
      api.projects.create({
        name: name.trim(),
        description: description.trim(),
        repo_path: repoPath.trim(),
      }),
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast(`Registered ${project.name}.`, "success");
      onClose();
      setName("");
      setRepoPath("");
      setDescription("");
      setErrors({});
      navigate(`/projects/${project.id}`);
    },
    onError: (error: unknown) => {
      const apiError = error as { status?: number; code?: string; message?: string };
      if (apiError.code === "conflict") {
        setErrors({ repo_path: apiError.message ?? "Already registered." });
      } else if (apiError.code === "invalid_path" || apiError.code === "path_not_found") {
        setErrors({ repo_path: apiError.message ?? "Path is not accessible." });
      } else {
        toast(apiError.message ?? "Could not register project.", "error");
      }
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Project name is required.";
    if (!repoPath.trim()) nextErrors.repo_path = "Repository path is required.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    mutation.mutate();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Register a project"
      description="Point RELAY at an existing local directory. It will inspect the Git repository without modifying it."
      width="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="primary" loading={mutation.isPending} form="register-project-form" type="submit">
            Register
          </Button>
        </>
      }
    >
      <form id="register-project-form" noValidate onSubmit={submit} className="space-y-4">
        <Input
          label="Project name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="RELAY"
          required
          error={errors.name}
        />
        <Input
          label="Repository path"
          value={repoPath}
          onChange={(event) => setRepoPath(event.target.value)}
          placeholder="C:/code/my-app or /home/me/my-app"
          required
          hint="Absolute path to the project directory. RELAY never writes to it."
          error={errors.repo_path}
        />
        <Textarea
          label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What is this project and where is it heading?"
          rows={3}
        />
      </form>
    </Modal>
  );
}
