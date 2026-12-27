import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertOctagon,
  ArrowLeftRight,
  Clock3,
  FolderGit2,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { Logo } from "./Logo";

const NAV_GROUPS = [
  {
    label: "Work",
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/projects", label: "Projects", icon: FolderGit2, end: false },
      { to: "/sessions", label: "Sessions", icon: Clock3, end: false },
    ],
  },
  {
    label: "Context",
    items: [
      { to: "/timeline", label: "Timeline", icon: Activity, end: false },
      { to: "/decisions", label: "Decisions", icon: ArrowLeftRight, end: false },
      { to: "/blockers", label: "Blockers", icon: AlertOctagon, end: false },
    ],
  },
  {
    label: "Tools",
    items: [
      { to: "/search", label: "Search", icon: Search, end: false },
      { to: "/settings", label: "Settings", icon: Settings, end: false },
    ],
  },
];

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const overview = useQuery({
    queryKey: ["overview"],
    queryFn: api.overview,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const counts = overview.data?.counts;
  const badgeFor = (label: string) => {
    if (label === "Blockers" && counts?.critical_blockers) return counts.critical_blockers;
    if (label === "Sessions" && counts?.active_sessions) return counts.active_sessions;
    return undefined;
  };

  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-[12px] focus:text-accent-ink"
      >
        Skip to content
      </a>

      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-4 top-4 z-30 rounded-md border border-line bg-panel p-2 text-muted md:hidden"
        aria-label="Open navigation"
      >
        <Menu size={16} />
      </button>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[236px] flex-col border-r border-line bg-[#0b0d10]/95 backdrop-blur transition-transform duration-200 md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-14 items-center justify-between px-4">
          <NavLink to="/" className="flex items-center gap-2.5" aria-label="RELAY home">
            <Logo />
            <span className="font-mono text-[15px] font-semibold tracking-[0.24em] text-ink">RELAY</span>
          </NavLink>
          <button
            type="button"
            className="rounded p-1 text-faint hover:text-ink md:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 pb-4 pt-2 scroll-thin">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-5">
              <div className="px-2 pb-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-faint/70">
                {group.label}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const badge = badgeFor(item.label);
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) =>
                          cn(
                            "group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[12.5px] transition-colors",
                            isActive
                              ? "bg-white/[0.055] text-ink"
                              : "text-muted hover:bg-white/[0.03] hover:text-ink",
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <item.icon
                              size={15}
                              strokeWidth={1.75}
                              className={isActive ? "text-accent" : "text-faint group-hover:text-muted"}
                              aria-hidden
                            />
                            <span className="flex-1">{item.label}</span>
                            {badge !== undefined && (
                              <span className="rounded bg-overlay px-1.5 font-mono text-[10px] text-muted">
                                {badge}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-line-soft px-4 py-3.5">
          <div className="flex items-center gap-2 text-[10.5px] text-faint">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok/60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ok" />
            </span>
            <span className="font-mono uppercase tracking-[0.12em]">Local · SQLite</span>
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-faint/70">
            {overview.data?.ai.configured ? "AI assistant enabled" : "Works without AI"} · v1.0.0
          </p>
        </div>
      </aside>

      <main id="main-content" className="min-h-screen md:pl-[236px]">
        <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-16 sm:px-7 md:pt-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
