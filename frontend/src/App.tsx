import { } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { OverviewPage } from "./pages/OverviewPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ProjectPage } from "./pages/ProjectPage";
import { SessionsPage } from "./pages/SessionsPage";
import { SessionPage } from "./pages/SessionPage";
import { TimelinePage } from "./pages/TimelinePage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { BlockersPage } from "./pages/BlockersPage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { HandoffPage } from "./pages/HandoffPage";

const NotFound = () => (
  <div className="py-20 text-center">
    <h1 className="font-mono text-[18px] text-ink">404</h1>
    <p className="mt-2 text-[12.5px] text-faint">No page at this location.</p>
  </div>
);

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<OverviewPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:projectId" element={<ProjectPage />} />
        <Route path="sessions" element={<SessionsPage />} />
        <Route path="sessions/:sessionId" element={<SessionPage />} />
        <Route path="timeline" element={<TimelinePage />} />
        <Route path="decisions" element={<DecisionsPage />} />
        <Route path="blockers" element={<BlockersPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="handoffs/:handoffId" element={<HandoffPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
