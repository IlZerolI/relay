import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/Toast";
import { HandoffPage } from "../pages/HandoffPage";

const handoff = {
  id: "handoff-1",
  project_id: "project-1",
  project_name: "Demo",
  session_id: null,
  title: "First handoff",
  content_markdown: "# Handoff\n\nBody text.",
  generated_by: "template" as const,
  context: {},
  edited: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  character_count: 20,
};

const getHandoff = vi.fn().mockResolvedValue(handoff);
const updateHandoff = vi.fn().mockResolvedValue({ ...handoff, edited: true });

vi.mock("../lib/api", () => ({
  api: {
    handoffs: {
      get: (...args: unknown[]) => getHandoff(...args),
      update: (...args: unknown[]) => updateHandoff(...args),
      remove: vi.fn(),
      exportUrl: (id: string) => `/api/handoffs/${id}/export`,
    },
  },
  download: vi.fn(),
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/handoffs/handoff-1"]}>
          <Routes>
            <Route path="/handoffs/:handoffId" element={<HandoffPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("HandoffPage", () => {
  it("edits and saves content", async () => {
    const user = userEvent.setup();
    renderPage();
    const editor = await waitFor(() => {
      const textarea = document.querySelector("textarea");
      if (!textarea) throw new Error("textarea not ready");
      return textarea as HTMLTextAreaElement;
    });
    await waitFor(() => expect(editor).toHaveValue("# Handoff\n\nBody text."));
    await user.clear(editor);
    await user.type(editor, "# Edited\n\nNew body.");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() =>
      expect(updateHandoff).toHaveBeenCalledWith("handoff-1", {
        title: "First handoff",
        content_markdown: "# Edited\n\nNew body.",
      }),
    );
  });

  it("exports via the export button", async () => {
    const user = userEvent.setup();
    const { download } = await import("../lib/api");
    renderPage();
    await screen.findByText("Handoff");
    await user.click(screen.getByRole("button", { name: /export/i }));
    expect(download).toHaveBeenCalledWith("/api/handoffs/handoff-1/export");
  });
});
