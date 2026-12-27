import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { relativeTime } from "../lib/format";
import { EmptyState, ErrorState, Spinner } from "../components/ui";

const ENTITY_LABELS: Record<string, string> = {
  project: "Project",
  session: "Session",
  decision: "Decision",
  blocker: "Blocker",
  action: "Next action",
  handoff: "Handoff",
};

export function SearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [debounced, setDebounced] = useState(query);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (debounced.trim()) {
      setSearchParams({ q: debounced }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  }, [debounced, setSearchParams]);

  const searchQuery = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => api.search(debounced.trim()),
    enabled: debounced.trim().length > 0,
  });

  const results = searchQuery.data?.results ?? [];
  const groups = searchQuery.data?.groups ?? {};

  return (
    <div className="space-y-5 animate-fade">
      <header>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">Search</h1>
        <p className="mt-1 text-[12.5px] text-muted">Find context across projects, sessions, decisions, blockers, actions and handoffs.</p>
      </header>

      <div className="relative max-w-2xl">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search everything…"
          aria-label="Search all context"
          className="h-10 w-full rounded-md border border-line bg-panel pl-9 pr-3 text-[13px] text-ink placeholder:text-faint focus:border-accent/50 focus:outline-none"
        />
      </div>

      {searchQuery.isLoading && <Spinner label="Searching" />}

      {!debounced.trim() && (
        <EmptyState
          title="Start typing"
          description="Search works without AI, across all recorded context."
        />
      )}

      {debounced.trim() && searchQuery.isError && (
        <ErrorState
          message={(searchQuery.error as Error).message}
          onRetry={() => searchQuery.refetch()}
        />
      )}

      {debounced.trim() && !searchQuery.isLoading && results.length === 0 && (
        <EmptyState title="No results" description={`Nothing matched "${debounced}".`} />
      )}

      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(groups).map(([type, count]) => (
              <span
                key={type}
                className="rounded border border-line bg-overlay px-2 py-0.5 font-mono text-[10.5px] text-muted"
              >
                {ENTITY_LABELS[type] ?? type} · {count}
              </span>
            ))}
          </div>
          <div className="space-y-2">
            {results.map((result) => (
              <button
                key={`${result.entity_type}-${result.entity_id}`}
                type="button"
                onClick={() => navigate(result.navigate)}
                className="block w-full rounded-md border border-line-soft bg-raised/40 p-3.5 text-left transition-colors hover:border-line hover:bg-raised"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-line bg-overlay px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-faint">
                    {ENTITY_LABELS[result.entity_type] ?? result.entity_type}
                  </span>
                  {result.project_name && (
                    <span className="text-[10.5px] text-faint">{result.project_name}</span>
                  )}
                  {result.occurred_at && (
                    <span className="ml-auto text-[10.5px] text-faint">{relativeTime(result.occurred_at)}</span>
                  )}
                </div>
                <h3 className="mt-1.5 text-[13px] font-medium text-ink">{result.title}</h3>
                {result.snippet && (
                  <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-muted">{result.snippet}</p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
