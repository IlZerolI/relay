export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  const delta = Date.now() - date.getTime();
  const future = delta < 0;
  const seconds = Math.round(Math.abs(delta) / 1000);
  if (seconds < 45) return future ? "in a moment" : "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return future ? `in ${minutes}m` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return future ? `in ${hours}h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return future ? `in ${days}d` : `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return future ? `in ${months}mo` : `${months}mo ago`;
  const years = Math.round(months / 12);
  return future ? `in ${years}y` : `${years}y ago`;
}

export function durationLabel(start: string | null, end: string | null): string {
  if (!start) return "not started";
  const startDate = new Date(start);
  const endDate = end ? new Date(end) : new Date();
  const minutes = Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / 60000));
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function truncate(value: string, length = 120): string {
  const text = (value || "").trim();
  if (text.length <= length) return text;
  return `${text.slice(0, length).trimEnd()}…`;
}

export function pathTail(path: string, segments = 2): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.slice(-segments).join("/");
}

export function parseLines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export const SESSION_STATUS_STYLES: Record<string, string> = {
  active: "text-ok border-ok/30 bg-ok/10",
  paused: "text-warn border-warn/30 bg-warn/10",
  completed: "text-muted border-line bg-overlay",
  planned: "text-info border-info/30 bg-info/10",
};

export const SEVERITY_STYLES: Record<string, string> = {
  critical: "text-danger border-danger/40 bg-danger/10",
  high: "text-danger border-danger/25 bg-danger/8",
  medium: "text-warn border-warn/25 bg-warn/8",
  low: "text-muted border-line bg-overlay",
};

export const PRIORITY_STYLES: Record<string, string> = {
  high: "text-accent border-accent/30 bg-accent/8",
  medium: "text-muted border-line bg-overlay",
  low: "text-faint border-line-soft bg-panel",
};
