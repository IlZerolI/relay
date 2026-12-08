import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Check, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "../lib/cn";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, tone: ToastTone = "info") => {
    const id = nextId++;
    setItems((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  function dismiss(id: number) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-full max-w-sm flex-col gap-2"
        role="status"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-[#11151a] px-3.5 py-3 text-[12.5px] shadow-[0_12px_40px_-12px_rgba(0,0,0,0.8)] animate-rise",
              item.tone === "error"
                ? "border-danger/30 text-[#f3b3ae]"
                : item.tone === "success"
                  ? "border-ok/30 text-[#b9e7ce]"
                  : "border-line text-muted",
            )}
          >
            <span className="mt-0.5 shrink-0">
              {item.tone === "success" ? (
                <Check size={14} className="text-ok" aria-hidden />
              ) : item.tone === "error" ? (
                <TriangleAlert size={14} className="text-danger" aria-hidden />
              ) : (
                <Info size={14} className="text-info" aria-hidden />
              )}
            </span>
            <span className="min-w-0 flex-1 leading-relaxed">{item.message}</span>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="rounded p-0.5 text-faint transition-colors hover:text-ink"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
