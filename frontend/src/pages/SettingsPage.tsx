import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Cpu, Database, Shield, Sparkles } from "lucide-react";
import { api, download } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDateTime } from "../lib/format";
import { Button, Checkbox, ErrorState, Input, Panel, Select, Spinner } from "../components/ui";
import { useToast } from "../components/Toast";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const aiQuery = useQuery({ queryKey: ["ai-settings"], queryFn: api.ai.settings });

  const [provider, setProvider] = useState<"openai_compatible" | "ollama">("openai_compatible");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const restoreMutation = useMutation({
    mutationFn: (file: File) => api.backup.restore(file),
    onSuccess: (result) => toast(result.message, "success"),
    onError: (error: Error) => toast(error.message, "error"),
  });

  if (aiQuery.data && !initialized) {
    setProvider(aiQuery.data.ai.provider);
    setBaseUrl(aiQuery.data.ai.base_url);
    setModel(aiQuery.data.ai.model);
    setEnabled(aiQuery.data.ai.enabled);
    setInitialized(true);
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      api.ai.saveSettings({
        provider,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKey.trim() || undefined,
        clear_api_key: clearKey,
        enabled,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-settings"] });
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      setApiKey("");
      setClearKey(false);
      toast("AI settings saved.", "success");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  const testMutation = useMutation({
    mutationFn: () => api.ai.test(),
    onSuccess: (result) => {
      if (result.ok) toast(`Connection OK: ${result.preview ?? "ready"}`, "success");
      else toast(result.error ?? "Connection failed.", "error");
    },
    onError: (error: Error) => toast(error.message, "error"),
  });

  if (settingsQuery.isLoading || aiQuery.isLoading) return <Spinner label="Loading settings" />;
  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <ErrorState
        message={(settingsQuery.error as Error)?.message ?? "Could not load settings."}
        onRetry={() => settingsQuery.refetch()}
      />
    );
  }

  const settings = settingsQuery.data;
  const ai = aiQuery.data?.ai;
  const defaults = ai?.defaults ?? {};

  return (
    <div className="space-y-5 animate-fade">
      <header>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-[12.5px] text-muted">Local-first configuration. Nothing leaves this machine unless you configure a hosted AI provider.</p>
      </header>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Application" subtitle="Local environment">
          <div className="space-y-1.5 text-[12.5px]">
            <Row label="Name" value={settings.app.name} />
            <Row label="Version" value={settings.app.version} />
            <Row label="Data directory" value={settings.app.data_dir} mono />
            <Row label="Database" value={settings.app.database_path} mono />
            <Row label="Database size" value={`${Math.round(settings.app.database_size_bytes / 1024)} KB`} />
            <Row label="Git available" value={settings.app.git_available ? "Yes" : "No"} />
            <Row label="Bind address" value={settings.app.bind} mono />
            <Row label="Secret storage" value={settings.app.secret_storage} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {Object.entries(settings.counts).map(([key, value]) => (
              <div key={key} className="rounded border border-line-soft bg-raised/40 px-2 py-2">
                <div className="font-mono text-[15px] text-ink">{value}</div>
                <div className="text-[10px] text-faint">{key}</div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="AI provider" subtitle="Optional. RELAY works fully without it.">
          <div className="space-y-4">
            <Select
              label="Provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as "openai_compatible" | "ollama")}
              options={[
                { value: "openai_compatible", label: "OpenAI-compatible" },
                { value: "ollama", label: "Ollama (local)" },
              ]}
            />
            <Input
              label="Base URL"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={defaults[provider]?.base_url}
              hint={defaults[provider]?.hint}
            />
            <Input
              label="Model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={defaults[provider]?.model}
            />
            <Input
              label="API key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={ai?.has_api_key ? "•••••••• (stored)" : "Not set"}
              hint={
                provider === "ollama"
                  ? "Ollama does not require an API key."
                  : "Stored encrypted at rest. Leave blank to keep the existing key."
              }
            />
            <Checkbox
              label="Clear stored API key"
              checked={clearKey}
              onChange={setClearKey}
              description="Removes the encrypted key from the database."
            />
            <Checkbox
              label="Enable AI assistant"
              checked={enabled}
              onChange={setEnabled}
              description="When disabled, RELAY uses deterministic fallbacks."
            />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="primary" size="sm" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                Save
              </Button>
              <Button variant="secondary" size="sm" loading={testMutation.isPending} onClick={() => testMutation.mutate()}>
                Test connection
              </Button>
              {ai?.updated_at && (
                <span className="text-[10.5px] text-faint">Last updated {formatDateTime(ai.updated_at)}</span>
              )}
            </div>
            <div className="rounded-md border border-line-soft bg-raised/40 px-3 py-2.5 text-[11.5px] leading-relaxed text-faint">
              AI only receives the context you explicitly select: summaries, decisions, blockers, actions,
              Git metadata and (optionally) file paths. Source file contents are never uploaded. AI output
              is clearly marked as interpretation.
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Backup & restore" subtitle="Portable local data">
        <div className="space-y-3 text-[12.5px] text-muted">
          <p>Download a zip of the RELAY data directory, or restore from a previous backup.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => download(api.backup.downloadUrl())}>
              Download backup
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={restoreMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              Restore from file
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/zip"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) restoreMutation.mutate(file);
                event.target.value = "";
              }}
            />
          </div>
        </div>
      </Panel>

      <Panel title="Security" subtitle="Local access controls">
        <div className="space-y-2 text-[12.5px] text-muted">
          <div className="flex items-start gap-2.5">
            <Shield size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>The backend binds to 127.0.0.1 only and rejects requests from other hosts or browser origins.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Database size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>SQLite data lives in your RELAY data directory and persists across restarts.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Cpu size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>RELAY never commits, stashes or modifies your repositories during inspection.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Sparkles size={14} className="mt-0.5 shrink-0 text-accent" />
            <span>Every essential workflow has a deterministic, non-AI fallback.</span>
          </div>
        </div>
      </Panel>
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line-soft/60 py-1.5 last:border-b-0">
      <span className="shrink-0 text-faint">{label}</span>
      <span className={cn("min-w-0 truncate text-right text-ink/90", mono && "font-mono text-[11px]")}>{value}</span>
    </div>
  );
}
