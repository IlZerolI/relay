import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/Toast";
import { ProjectsPage } from "../pages/ProjectsPage";

const createMock = vi.fn().mockResolvedValue({
  id: "project-1",
  name: "Alpha",
  description: "",
  repo_path: "C:/code/alpha",
  status: "active",
  repo_state: "ok",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  last_opened_at: null,
  counts: {
    sessions: 0,
    decisions: 0,
    open_blockers: 0,
    open_actions: 0,
    handoffs: 0,
    latest_session: null,
    active_session: null,
  },
});

vi.mock("../lib/api", () => ({
  api: {
    projects: {
      list: vi.fn().mockResolvedValue({ projects: [], total: 0 }),
      create: (...args: unknown[]) => createMock(...args),
    },
    overview: vi.fn(),
  },
  download: vi.fn(),
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("ProjectsPage registration", () => {
  it("validates required fields", async () => {
    const user = userEvent.setup();
    renderPage();
    const registerButtons = await screen.findAllByRole("button", { name: /register project/i });
    await user.click(registerButtons[0]);
    const submit = await screen.findByRole("button", { name: /^register$/i });
    await user.click(submit);
    await screen.findByText(/project name is required/i);
    await screen.findByText(/repository path is required/i);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("submits a trimmed project payload", async () => {
    const user = userEvent.setup();
    renderPage();
    const registerButtons = await screen.findAllByRole("button", { name: /register project/i });
    await user.click(registerButtons[0]);
    await user.type(screen.getByLabelText(/project name/i), "  Alpha  ");
    await user.type(screen.getByLabelText(/repository path/i), "  C:/code/alpha  ");
    await user.click(await screen.findByRole("button", { name: /^register$/i }));
    await waitFor(() => expect(createMock).toHaveBeenCalled());
    expect(createMock).toHaveBeenCalledWith({
      name: "Alpha",
      description: "",
      repo_path: "C:/code/alpha",
    });
  });
});
