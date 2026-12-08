import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/Toast";
import { SessionPage } from "../pages/SessionPage";

const sessionDetail = {
  id: "session-1",
  project_id: "project-1",
  project_name: "Demo",
  title: "Work session",
  summary: "Doing things",
  accomplishments: ["One"],
  files_involved: ["src/a.ts"],
  status: "active",
  started_at: "2026-01-01T00:00:00Z",
  ended_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  git_snapshot: null,
  counts: { notes: 0, decisions: 0, blockers: 0, actions: 0, handoffs: 0 },
  project: { id: "project-1", name: "Demo", repo_path: "/tmp", status: "active", description: "" },
  notes: [],
  decisions: [],
  blockers: [],
  actions: [],
  handoffs: [],
};

const getSession = vi.fn().mockResolvedValue(sessionDetail);
const pauseSession = vi.fn().mockResolvedValue({ ...sessionDetail, status: "paused" });
const finishSession = vi.fn().mockResolvedValue({ ...sessionDetail, status: "completed" });

vi.mock("../lib/api", () => ({
  api: {
    sessions: {
      get: (...args: unknown[]) => getSession(...args),
      pause: (...args: unknown[]) => pauseSession(...args),
      finish: (...args: unknown[]) => finishSession(...args),
      remove: vi.fn(),
      update: vi.fn(),
      addNote: vi.fn(),
    },
    notes: { update: vi.fn(), remove: vi.fn() },
  },
  download: vi.fn(),
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/sessions/session-1"]}>
          <Routes>
            <Route path="/sessions/:sessionId" element={<SessionPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("SessionPage", () => {
  it("pauses and finishes a session", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Work session");
    await user.click(screen.getByRole("button", { name: /pause/i }));
    await waitFor(() => expect(pauseSession).toHaveBeenCalledWith("session-1"));
    await user.click(screen.getByRole("button", { name: /finish/i }));
    await waitFor(() => expect(finishSession).toHaveBeenCalledWith("session-1"));
  });
});
