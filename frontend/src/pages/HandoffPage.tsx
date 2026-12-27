import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Copy, Download, Save, Trash2 } from "lucide-react";
import { api, download } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Button, ErrorState, Input, Panel, Select, Spinner } from "../components/ui";
import { useToast } from "../components/Toast";

type DiffLine = { kind: "same" | "added" | "removed"; text: string };

function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const rows = Math.min(a.length, 600) + 1;
  const cols = Math.min(b.length, 600) + 1;
  const table: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
    }
  }
  const result: DiffLine[] = [];
  let i = rows - 1;
  let j = cols - 1;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      result.push({ kind: "same", text: a[i - 1] });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || table[i][j - 1] >= table[i - 1][j])) {
      result.push({ kind: "added", text: b[j - 1] });
      j -= 1;
    } else {
      result.push({ kind: "removed", text: a[i - 1] });
      i -= 1;
    }
  }
  return result.reverse();
}

export function HandoffPage() {
  const { handoffId } = useParams<{ handoffId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [preview, setPreview] = useState(false);
  const [compareId, setCompareId] = useState("");

  const handoffQuery = useQuery({
    queryKey: ["handoff", handoffId],
    queryFn: () => api.handoffs.get(handoffId!),
    enabled: !!handoffId,
  });

  const handoff = handoffQuery.data;
  const historyQuery = useQuery({
    queryKey: ["handoffs", handoff?.project_id],
    queryFn: () => api.handoffs.list({ project_id: handoff!.project_id }),
    enabled: !!handoff?.project_id,
  });
  const otherHandoffs = (historyQuery.data?.handoffs ?? []).filter((item) => item.id !== handoffId);
  const effectiveCompareId = compareId || otherHandoffs[0]?.id || "";
  const compareQuery = useQuery({
    queryKey: ["handoff-compare", effectiveCompareId],
    queryFn: () => api.handoffs.get(effectiveCompareId),
    enabled: !!effectiveCompareId,
  });

  if (handoff && !initialized) {
    setTitle(handoff.title);
    setContent(handoff.content_markdown);
    setInitialized(true);
  }

  const updateMutation = useMutation({
    mutationFn: () =>
      api.handoffs.update(handoffId!, {
        title: title.trim() || undefined,
        content_markdown: content,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["handoff", handoffId] });
      queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast("Handoff saved.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const removeMutation = useMutation({
    mutationFn: () => api.handoffs.remove(handoffId!),
    onSuccess: () => {
      toast("Handoff removed.", "success");
      navigate(handoff?.project_id ? `/projects/${handoff.project_id}?tab=handoffs` : "/");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  if (handoffQuery.isLoading) return <Spinner label="Loading handoff" />;
  if (handoffQuery.isError || !handoff) {
    return (
      <ErrorState
        message={(handoffQuery.error as Error)?.message ?? "Could not load handoff."}
        onRetry={() => handoffQuery.refetch()}
      />
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      toast("Copied to clipboard.", "success");
    } catch {
      toast("Could not access the clipboard.", "error");
    }
  };

  return (
    <div className="space-y-5 animate-fade">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate(handoff.project_id ? `/projects/${handoff.project_id}?tab=handoffs` : "/")}
            className="mb-2 inline-flex items-center gap-1.5 text-[11.5px] text-faint transition-colors hover:text-muted"
          >
            ← {handoff.project_name ?? "Project"}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-[20px] font-semibold tracking-tight text-ink">Handoff</h1>
            <span className="rounded border border-line bg-overlay px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-faint">
              {handoff.generated_by}
            </span>
            {handoff.edited && (
              <span className="rounded border border-warn/25 bg-warn/8 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-warn">
                edited
              </span>
            )}
          </div>
          <div className="mt-1 text-[11.5px] text-faint">
            {formatDateTime(handoff.created_at)} · {handoff.character_count} chars
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" icon={<Copy size={13} />} onClick={copy}>
            Copy
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const issue = `## ${title}\n\n${content}\n\n---\n_Generated by RELAY_`;
              try {
                await navigator.clipboard.writeText(issue);
                toast("Copied as GitHub issue.", "success");
              } catch {
                toast("Could not access the clipboard.", "error");
              }
            }}
          >
            Copy as issue
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<Download size={13} />}
            onClick={() => download(api.handoffs.exportUrl(handoff.id))}
          >
            Export
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={13} />}
            onClick={() => {
              if (window.confirm("Remove this handoff?")) removeMutation.mutate();
            }}
          />
          <Button size="sm" variant="primary" icon={<Save size={13} />} loading={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
            Save
          </Button>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Panel title="Editor" subtitle="Markdown. Edit freely before exporting.">
          <div className="space-y-3">
            <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="flex items-center justify-between">
              <span className="relay-mono text-faint">Content</span>
              <Button size="sm" variant="ghost" onClick={() => setPreview((value) => !value)}>
                {preview ? "Edit" : "Preview"}
              </Button>
            </div>
            {preview ? (
              <pre className="handoff-preview max-h-[60vh] overflow-auto rounded-md border border-line-soft bg-base/60 p-3">
                {content}
              </pre>
            ) : (
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                spellCheck={false}
                className="h-[60vh] w-full resize-y rounded-md border border-line bg-base/70 p-3 font-mono text-[12px] leading-relaxed text-ink placeholder:text-faint focus:border-accent/50 focus:outline-none"
              />
            )}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Provenance" subtitle="How to read this document">
            <ul className="space-y-2 text-[12px] leading-relaxed text-muted">
              <li>
                <span className="font-mono text-accent">[Git]</span> sections are read directly from the repository at
                generation time.
              </li>
              <li>Everything else is recorded context entered by the developer.</li>
              <li>
                <span className="text-warn">Not recorded</span> means RELAY has no evidence. Do not assume the work
                was done.
              </li>
              <li>RELAY never claims builds or tests were run.</li>
            </ul>
          </Panel>

          {handoff.live_context?.open_blockers?.length ? (
            <Panel title="Open blockers" subtitle={`${handoff.live_context.open_blockers.length} still unresolved`}>
              <ul className="space-y-2">
                {handoff.live_context.open_blockers.map((blocker) => (
                  <li key={blocker.id} className="rounded-md border border-line-soft bg-raised/40 px-3 py-2">
                    <div className="text-[12.5px] font-medium text-ink">{blocker.title}</div>
                    <div className="text-[10.5px] text-faint">{blocker.severity}</div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {otherHandoffs.length > 0 && (
            <Panel title="Compare versions" subtitle="Line diff against an earlier handoff">
              <div className="space-y-3">
                <Select
                  value={effectiveCompareId}
                  onChange={(event) => setCompareId(event.target.value)}
                  options={otherHandoffs.map((item) => ({
                    value: item.id,
                    label: `${formatDateTime(item.created_at)} · ${item.title}`,
                  }))}
                />
                {compareQuery.data ? (
                  <>
                    <div className="flex items-center gap-3 font-mono text-[10.5px]">
                      <span className="text-ok">+{lineDiff(compareQuery.data.content_markdown, content).filter((line) => line.kind === "added").length} added</span>
                      <span className="text-danger">-{lineDiff(compareQuery.data.content_markdown, content).filter((line) => line.kind === "removed").length} removed</span>
                    </div>
                    <pre className="max-h-[45vh] overflow-auto rounded-md border border-line-soft bg-base/60 p-2 font-mono text-[11px] leading-relaxed">
                      {lineDiff(compareQuery.data.content_markdown, content).map((line, index) => (
                        <div
                          key={index}
                          className={
                            line.kind === "added"
                              ? "bg-ok/8 text-ok"
                              : line.kind === "removed"
                                ? "bg-danger/8 text-danger"
                                : "text-faint"
                          }
                        >
                          {line.kind === "added" ? "+ " : line.kind === "removed" ? "- " : "  "}
                          {line.text}
                        </div>
                      ))}
                    </pre>
                  </>
                ) : (
                  <p className="text-[11.5px] text-faint">Select a handoff to compare.</p>
                )}
              </div>
            </Panel>
          )}

          {handoff.session && (
            <Panel title="Source session" subtitle={handoff.session.status}>
              <div className="text-[12.5px] text-ink">{handoff.session.title}</div>
              <div className="mt-1 text-[11px] text-faint">{formatDateTime(handoff.session.started_at)}</div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
