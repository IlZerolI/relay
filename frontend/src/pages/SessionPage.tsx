import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, CheckCircle2, FlaskConical, PauseCircle, PlayCircle, Sparkles, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDateTime, parseLines, relativeTime } from "../lib/format";
import { Button,
  Checkbox,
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
import { SESSION_STATUS_STYLES } from "../lib/format";
import type { TabItem } from "../components/ui";

const TABS: TabItem[] = [
  { id: "overview", label: "Overview" },
  { id: "tests", label: "Test results" },
  { id: "notes", label: "Notes" },
  { id: "context", label: "Context" },
  { id: "handoff", label: "Handoff" },
];

export function SessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [accomplishments, setAccomplishments] = useState("");
  const [files, setFiles] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteKind, setNoteKind] = useState<"note" | "finding" | "warning">("note");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteContent, setEditingNoteContent] = useState("");
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [testCommand, setTestCommand] = useState("");
  const [testStatus, setTestStatus] = useState<"passed" | "failed" | "skipped">("passed");
  const [testSummary, setTestSummary] = useState("");
  const [testOutput, setTestOutput] = useState("");
  const [testDuration, setTestDuration] = useState("");

  const sessionQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => api.sessions.get(sessionId!),
    enabled: !!sessionId,
  });

  const testRunsQuery = useQuery({
    queryKey: ["test-runs", sessionId],
    queryFn: () => api.testRuns.list({ session_id: sessionId }),
    enabled: !!sessionId,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["session", sessionId] });
    queryClient.invalidateQueries({ queryKey: ["workspace"] });
    queryClient.invalidateQueries({ queryKey: ["overview"] });
  };

  const pauseMutation = useMutation({
    mutationFn: () => api.sessions.pause(sessionId!),
    onSuccess: () => {
      invalidate();
      toast("Session paused.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const resumeMutation = useMutation({
    mutationFn: () => api.sessions.resume(sessionId!),
    onSuccess: () => {
      invalidate();
      toast("Session resumed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const finishMutation = useMutation({
    mutationFn: () => api.sessions.finish(sessionId!),
    onSuccess: () => {
      invalidate();
      toast("Session finished.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeMutation = useMutation({
    mutationFn: () => api.sessions.remove(sessionId!),
    onSuccess: () => {
      toast("Session removed.", "success");
      navigate(`/projects/${session?.project?.id ?? ""}`);
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      api.sessions.update(sessionId!, {
        title: title.trim() || undefined,
        summary: summary,
        accomplishments: parseLines(accomplishments),
        files_involved: parseLines(files),
      }),
    onSuccess: () => {
      setEditing(false);
      invalidate();
      toast("Session updated.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const addNoteMutation = useMutation({
    mutationFn: () =>
      api.sessions.addNote(sessionId!, { content: noteContent.trim(), kind: noteKind }),
    onSuccess: () => {
      setNoteContent("");
      invalidate();
      toast("Note added.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const updateNoteMutation = useMutation({
    mutationFn: () => api.notes.update(editingNoteId!, { content: editingNoteContent.trim() }),
    onSuccess: () => {
      setEditingNoteId(null);
      invalidate();
      toast("Note updated.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const addTestRunMutation = useMutation({
    mutationFn: () =>
      api.testRuns.create({
        project_id: sessionQuery.data!.project_id,
        session_id: sessionId,
        command: testCommand.trim(),
        status: testStatus,
        summary: testSummary.trim(),
        output_excerpt: testOutput.trim(),
        duration_seconds: testDuration.trim() ? Number(testDuration) : undefined,
      }),
    onSuccess: () => {
      setTestCommand("");
      setTestSummary("");
      setTestOutput("");
      setTestDuration("");
      queryClient.invalidateQueries({ queryKey: ["test-runs", sessionId] });
      toast("Test result recorded.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeTestRunMutation = useMutation({
    mutationFn: (id: string) => api.testRuns.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["test-runs", sessionId] });
      toast("Test result removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeNoteMutation = useMutation({
    mutationFn: (id: string) => api.notes.remove(id),
    onSuccess: () => {
      invalidate();
      toast("Note removed.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  if (sessionQuery.isLoading) return <Spinner label="Loading session" />;
  if (sessionQuery.isError || !sessionQuery.data) {
    return (
      <ErrorState
        message={(sessionQuery.error as Error)?.message ?? "Could not load session."}
        onRetry={() => sessionQuery.refetch()}
      />
    );
  }

  const session = sessionQuery.data;

  if (editing && title === "" && session) {
    setTitle(session.title);
    setSummary(session.summary);
    setAccomplishments(session.accomplishments.join("\n"));
    setFiles(session.files_involved.join("\n"));
  }

  const startEditing = () => {
    setTitle(session.title);
    setSummary(session.summary);
    setAccomplishments(session.accomplishments.join("\n"));
    setFiles(session.files_involved.join("\n"));
    setEditing(true);
  };

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate(`/projects/${session.project?.id}`)}
            className="mb-2 inline-flex items-center gap-1.5 text-[11.5px] text-faint transition-colors hover:text-muted"
          >
            <ArrowLeft size={12} /> {session.project?.name}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-[20px] font-semibold tracking-tight text-ink">{session.title}</h1>
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                SESSION_STATUS_STYLES[session.status],
              )}
            >
              {session.status}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
            <span>Started {formatDateTime(session.started_at)}</span>
            {session.ended_at && (
              <>
                <span>·</span>
                <span>Ended {formatDateTime(session.ended_at)}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {session.status === "active" && (
            <Button size="sm" variant="secondary" icon={<PauseCircle size={13} />} onClick={() => pauseMutation.mutate()} loading={pauseMutation.isPending}>
              Pause
            </Button>
          )}
          {session.status === "paused" && (
            <Button size="sm" variant="secondary" icon={<PlayCircle size={13} />} onClick={() => resumeMutation.mutate()} loading={resumeMutation.isPending}>
              Resume
            </Button>
          )}
          {session.status !== "completed" && (
            <Button size="sm" variant="primary" icon={<CheckCircle2 size={13} />} onClick={() => finishMutation.mutate()} loading={finishMutation.isPending}>
              Finish
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={<Sparkles size={13} />} onClick={() => setAiOpen(true)}>
            AI assist
          </Button>
          <Button size="sm" variant="ghost" icon={<BookOpen size={13} />} onClick={() => setHandoffOpen(true)}>
            Handoff
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={13} />}
            onClick={() => {
              if (window.confirm("Remove this session?")) removeMutation.mutate();
            }}
          />
        </div>
      </header>

      <Tabs items={TABS} value={tab} onChange={setTab} />

      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel
            title="Session details"
            subtitle={editing ? "Editing" : "Read-only"}
            actions={
              !editing ? (
                <Button size="sm" variant="secondary" onClick={startEditing}>
                  Edit
                </Button>
              ) : (
                <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" loading={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
                    Save
                  </Button>
                </div>
              )
            }
          >
            {editing ? (
              <div className="space-y-3">
                <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
                <Textarea label="Summary" value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} />
                <Textarea
                  label="Accomplishments (one per line)"
                  value={accomplishments}
                  onChange={(e) => setAccomplishments(e.target.value)}
                  rows={4}
                />
                <Textarea
                  label="Files involved (one per line)"
                  value={files}
                  onChange={(e) => setFiles(e.target.value)}
                  rows={3}
                  hint="Paths only."
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <div className="relay-mono text-faint mb-1">Summary</div>
                  <p className="text-[12.5px] leading-relaxed text-muted">
                    {session.summary || "No summary recorded."}
                  </p>
                </div>
                <div>
                  <div className="relay-mono text-faint mb-1">Accomplishments</div>
                  {session.accomplishments.length === 0 ? (
                    <p className="text-[12px] text-faint">Nothing recorded.</p>
                  ) : (
                    <ul className="space-y-1">
                      {session.accomplishments.map((item, index) => (
                        <li key={index} className="flex gap-2 text-[12.5px] text-ink/85">
                          <span className="text-accent">▸</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="relay-mono text-faint mb-1">Files involved</div>
                  {session.files_involved.length === 0 ? (
                    <p className="text-[12px] text-faint">No files recorded.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {session.files_involved.map((file) => (
                        <span key={file} className="rounded border border-line-soft bg-base/40 px-1.5 py-0.5 font-mono text-[10px] text-faint">
                          {file}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Panel>

          <div className="space-y-4">
            {session.git_snapshot && (
              <Panel title="Git snapshot (captured at finish)" subtitle={formatDateTime(session.git_snapshot.captured_at)}>
                <div className="space-y-2 text-[12px] text-muted">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-ink/85">{session.git_snapshot.branch ?? "detached"}</span>
                    <span className="text-faint">{session.git_snapshot.commit_hash?.slice(0, 10)}</span>
                    <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase", session.git_snapshot.dirty ? "border-warn/25 bg-warn/8 text-warn" : "border-ok/25 bg-ok/8 text-ok")}>
                      {session.git_snapshot.dirty ? "dirty" : "clean"}
                    </span>
                  </div>
                </div>
              </Panel>
            )}
            <Panel title="Related context" subtitle="Linked to this session">
              <div className="space-y-3 text-[12px] text-muted">
                <div>
                  <div className="relay-mono text-faint mb-1">Decisions ({session.decisions.length})</div>
                  {session.decisions.length === 0 ? (
                    <p className="text-faint">None linked.</p>
                  ) : (
                    <ul className="space-y-1">
                      {session.decisions.map((decision) => (
                        <li key={decision.id} className="text-ink/85">{decision.title}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="relay-mono text-faint mb-1">Blockers ({session.blockers.length})</div>
                  {session.blockers.length === 0 ? (
                    <p className="text-faint">None linked.</p>
                  ) : (
                    <ul className="space-y-1">
                      {session.blockers.map((blocker) => (
                        <li key={blocker.id} className="text-ink/85">{blocker.title}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="relay-mono text-faint mb-1">Next actions ({session.actions.length})</div>
                  {session.actions.length === 0 ? (
                    <p className="text-faint">None linked.</p>
                  ) : (
                    <ul className="space-y-1">
                      {session.actions.map((action) => (
                        <li key={action.id} className="text-ink/85">{action.description}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <div className="relay-mono text-faint mb-1">Handoffs ({session.handoffs.length})</div>
                  {session.handoffs.length === 0 ? (
                    <p className="text-faint">None generated yet.</p>
                  ) : (
                    <ul className="space-y-1">
                      {session.handoffs.map((handoff) => (
                        <li key={handoff.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/handoffs/${handoff.id}`)}
                            className="text-ink/85 hover:text-accent"
                          >
                            {handoff.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "tests" && (
        <Panel
          title="Test results"
          subtitle="Recorded by you. RELAY never runs commands."
          actions={<FlaskConical size={14} className="text-faint" />}
        >
          <div className="space-y-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!testCommand.trim()) return;
                addTestRunMutation.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_150px_130px]">
                <Input
                  label="Command"
                  value={testCommand}
                  onChange={(e) => setTestCommand(e.target.value)}
                  placeholder="npm test"
                  required
                />
                <Select
                  label="Result"
                  value={testStatus}
                  onChange={(e) => setTestStatus(e.target.value as "passed" | "failed" | "skipped")}
                  options={[
                    { value: "passed", label: "Passed" },
                    { value: "failed", label: "Failed" },
                    { value: "skipped", label: "Skipped" },
                  ]}
                />
                <Input
                  label="Seconds"
                  type="number"
                  min="0"
                  step="0.1"
                  value={testDuration}
                  onChange={(e) => setTestDuration(e.target.value)}
                  placeholder="12.4"
                />
              </div>
              <Input
                label="Summary"
                value={testSummary}
                onChange={(e) => setTestSummary(e.target.value)}
                placeholder="38 passed, 0 failed"
              />
              <Textarea
                label="Output excerpt (optional)"
                value={testOutput}
                onChange={(e) => setTestOutput(e.target.value)}
                rows={3}
                hint="Only the part you paste is stored."
              />
              <div className="flex justify-end">
                <Button type="submit" variant="primary" loading={addTestRunMutation.isPending}>
                  Record result
                </Button>
              </div>
            </form>

            {testRunsQuery.data?.test_runs.length ? (
              <ul className="space-y-2">
                {testRunsQuery.data.test_runs.map((run) => (
                  <li key={run.id} className="rounded-md border border-line-soft bg-raised/40 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase",
                              run.status === "passed"
                                ? "border-ok/25 bg-ok/8 text-ok"
                                : run.status === "failed"
                                  ? "border-danger/25 bg-danger/8 text-danger"
                                  : "border-line bg-overlay text-faint",
                            )}
                          >
                            {run.status}
                          </span>
                          <span className="font-mono text-[12px] text-ink">{run.command}</span>
                        </div>
                        {run.summary && (
                          <p className="mt-1.5 text-[12.5px] text-muted">{run.summary}</p>
                        )}
                        {run.output_excerpt && (
                          <pre className="mt-2 max-h-40 overflow-auto rounded border border-line-soft bg-base/60 p-2 font-mono text-[10.5px] text-faint">
                            {run.output_excerpt}
                          </pre>
                        )}
                        <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-faint">
                          <span>{formatDateTime(run.created_at)}</span>
                          {run.duration_seconds != null && <span>· {run.duration_seconds}s</span>}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 size={13} />}
                        onClick={() => {
                          if (window.confirm("Remove this test result?")) {
                            removeTestRunMutation.mutate(run.id);
                          }
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                title="No test results recorded"
                description="Add the command and the result you saw, so the next session knows what is verified."
              />
            )}
          </div>
        </Panel>
      )}

      {tab === "notes" && (
        <Panel title="Session notes" subtitle={`${session.notes.length} recorded`}>
          <div className="space-y-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!noteContent.trim()) return;
                addNoteMutation.mutate();
              }}
              className="flex flex-wrap items-end gap-2"
            >
              <div className="min-w-[280px] flex-1">
                <Textarea
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Record a finding, warning or note…"
                  rows={2}
                />
              </div>
              <Select
                value={noteKind}
                onChange={(e) => setNoteKind(e.target.value as "note" | "finding" | "warning")}
                options={[
                  { value: "note", label: "Note" },
                  { value: "finding", label: "Finding" },
                  { value: "warning", label: "Warning" },
                ]}
                wrapClassName="w-32"
              />
              <Button type="submit" variant="primary" loading={addNoteMutation.isPending}>
                Add note
              </Button>
            </form>

            {session.notes.length === 0 ? (
              <EmptyState title="No notes" description="Notes stay with this session." />
            ) : (
              <ul className="space-y-2">
                {session.notes.map((note) => (
                  <li key={note.id} className="rounded-md border border-line-soft bg-raised/40 p-3">
                    {editingNoteId === note.id ? (
                      <div className="space-y-2">
                        <Textarea
                          value={editingNoteContent}
                          onChange={(e) => setEditingNoteContent(e.target.value)}
                          rows={3}
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" onClick={() => setEditingNoteId(null)}>
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            loading={updateNoteMutation.isPending}
                            onClick={() => updateNoteMutation.mutate()}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="rounded border border-line bg-overlay px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-faint">
                            {note.kind}
                          </span>
                          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/85">{note.content}</p>
                          <div className="mt-1 text-[10.5px] text-faint">{relativeTime(note.created_at)}</div>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingNoteId(note.id);
                              setEditingNoteContent(note.content);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 size={13} />}
                            onClick={() => {
                              if (window.confirm("Remove this note?")) removeNoteMutation.mutate(note.id);
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      )}

      {tab === "context" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Decisions linked to this session" subtitle={`${session.decisions.length}`}>
            {session.decisions.length === 0 ? (
              <EmptyState compact title="No decisions" description="Record one from the project page." />
            ) : (
              <ul className="space-y-2">
                {session.decisions.map((decision) => (
                  <li key={decision.id} className="rounded-md border border-line-soft bg-raised/40 p-3">
                    <div className="text-[12.5px] font-medium text-ink">{decision.title}</div>
                    {decision.solution && (
                      <p className="mt-0.5 text-[11.5px] text-faint">{decision.solution}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Blockers linked to this session" subtitle={`${session.blockers.length}`}>
            {session.blockers.length === 0 ? (
              <EmptyState compact title="No blockers" description="Track one from the project page." />
            ) : (
              <ul className="space-y-2">
                {session.blockers.map((blocker) => (
                  <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/40 p-3">
                    <div className="text-[12.5px] font-medium text-ink">{blocker.title}</div>
                    <div className="mt-0.5 text-[11px] text-faint">{blocker.severity} · {blocker.status}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {tab === "handoff" && (
        <Panel title="Handoffs for this session" subtitle={`${session.handoffs.length} generated`}>
          {session.handoffs.length === 0 ? (
            <EmptyState
              title="No handoffs yet"
              description="Generate a portable Markdown handoff for this session."
              action={
                <Button size="sm" variant="primary" onClick={() => setHandoffOpen(true)}>
                  Generate handoff
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2">
              {session.handoffs.map((handoff) => (
                <li key={handoff.id} className="flex items-center justify-between gap-3 rounded-md border border-line-soft bg-raised/40 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/handoffs/${handoff.id}`)}
                    className="text-[13px] font-medium text-ink hover:text-accent"
                  >
                    {handoff.title}
                  </button>
                  <Button size="sm" variant="secondary" onClick={() => navigate(`/handoffs/${handoff.id}`)}>
                    Open
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <GenerateHandoffModalPlaceholder open={handoffOpen} onClose={() => setHandoffOpen(false)} session={session} invalidate={invalidate} toast={toast} navigate={navigate} />
      <AIAssistModal open={aiOpen} onClose={() => setAiOpen(false)} session={session} />
    </div>
  );
}

function GenerateHandoffModalPlaceholder({
  open,
  onClose,
  session,
  invalidate,
  toast,
  navigate,
}: {
  open: boolean;
  onClose: () => void;
  session: { id: string; project: { id: string } | null; project_id?: string };
  invalidate: () => void;
  toast: (message: string, tone?: "success" | "error" | "info") => void;
  navigate: (path: string) => void;
}) {
  const projectId = session.project?.id ?? (session as { project_id?: string }).project_id ?? "";
  const mutation = useMutation({
    mutationFn: () =>
      api.handoffs.create({
        project_id: projectId,
        session_id: session.id,
      }),
    onSuccess: (handoff) => {
      onClose();
      invalidate();
      toast("Handoff generated.", "success");
      navigate(`/handoffs/${handoff.id}`);
    },
    onError: (error: Error) => toast(error.message, "error"),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate handoff"
      description="Create a portable Markdown handoff for this session."
      width="sm"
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
      <p className="text-[12.5px] text-muted">
        RELAY will assemble a handoff from the recorded session, decisions, blockers, next actions and
        verified Git state. You can edit it afterwards.
      </p>
    </Modal>
  );
}

function AIAssistModal({
  open,
  onClose,
  session,
}: {
  open: boolean;
  onClose: () => void;
  session: { id: string; project: { id: string } | null; project_id?: string };
}) {
  const projectId = session.project?.id ?? (session as { project_id?: string }).project_id ?? "";
  const [capability, setCapability] = useState<"session_summary" | "next_actions" | "blocker_summary">("session_summary");
  const [instruction, setInstruction] = useState("");
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeGit, setIncludeGit] = useState(true);
  const [includeFiles, setIncludeFiles] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      api.ai.run({
        capability,
        project_id: projectId,
        session_id: session.id,
        instruction,
        context: {
          include_notes: includeNotes,
          include_accomplishments: true,
          include_decisions: true,
          include_blockers: true,
          include_actions: true,
          include_git_metadata: includeGit,
          include_file_paths: includeFiles,
        },
      }),
  });

  const previewMutation = useMutation({
    mutationFn: () =>
      api.ai.preview({
        capability,
        project_id: projectId,
        session_id: session.id,
        instruction,
        context: {
          include_notes: includeNotes,
          include_accomplishments: true,
          include_decisions: true,
          include_blockers: true,
          include_actions: true,
          include_git_metadata: includeGit,
          include_file_paths: includeFiles,
        },
      }),
  });

  return (
    <Modal open={open} onClose={onClose} title="AI assist" description="Optional. RELAY works fully without it." width="lg">
      <div className="space-y-4">
        <Select
          label="Capability"
          value={capability}
          onChange={(e) => setCapability(e.target.value as "session_summary" | "next_actions" | "blocker_summary")}
          options={[
            { value: "session_summary", label: "Summarize session" },
            { value: "next_actions", label: "Suggest next actions" },
            { value: "blocker_summary", label: "Summarize blockers" },
          ]}
        />
        <Textarea
          label="Additional instruction (optional)"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={2}
        />
        <div className="space-y-1">
          <div className="relay-mono text-faint">Context shared</div>
          <Checkbox label="Session notes" checked={includeNotes} onChange={setIncludeNotes} />
          <Checkbox label="Git metadata (branch, commits, changed files)" checked={includeGit} onChange={setIncludeGit} />
          <Checkbox label="File paths" checked={includeFiles} onChange={setIncludeFiles} description="Paths only, never file contents." />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
            Run
          </Button>
          <Button variant="secondary" loading={previewMutation.isPending} onClick={() => previewMutation.mutate()}>
            Preview context
          </Button>
        </div>
        {previewMutation.data && (
          <div className="rounded-md border border-line bg-base/60 p-3">
            <div className="mb-2 text-[11px] text-faint">
              {previewMutation.data.prompt_characters} prompt characters · no source file contents included
            </div>
            <pre className="handoff-preview whitespace-pre-wrap">{JSON.stringify(previewMutation.data.context, null, 2)}</pre>
          </div>
        )}
        {mutation.isError && (
          <p className="text-[12px] text-danger">{(mutation.error as Error).message}</p>
        )}
        {mutation.data && (
          <div className="rounded-md border border-line bg-base/60 p-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] text-faint">
              <span>{mutation.data.provider}</span>
              {mutation.data.model && (
                <>
                  <span>·</span>
                  <span className="font-mono">{mutation.data.model}</span>
                </>
              )}
              {mutation.data.fallback && <span className="text-warn">fallback</span>}
            </div>
            <pre className="handoff-preview whitespace-pre-wrap">{mutation.data.content}</pre>
            {mutation.data.notice && <p className="mt-2 text-[11px] text-faint">{mutation.data.notice}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

