"use client";
import * as React from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Toast = { id: number; message: string; kind: "success" | "error"; action?: { label: string; run: () => void } };
const listeners = new Set<(t: Toast[]) => void>();
let toasts: Toast[] = [];
let seq = 0;

function emit() {
  listeners.forEach((l) => l(toasts));
}

export function toast(message: string, opts: { kind?: "success" | "error"; action?: Toast["action"] } = {}) {
  const t: Toast = { id: ++seq, message, kind: opts.kind ?? "success", action: opts.action };
  toasts = [...toasts.slice(-2), t];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    emit();
  }, opts.action ? 6000 : 3500);
}
toast.error = (message: string) => toast(message, { kind: "error" });

export function Toaster() {
  const [list, setList] = React.useState<Toast[]>([]);
  React.useEffect(() => {
    listeners.add(setList);
    return () => void listeners.delete(setList);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={cn("pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-sm shadow-lg animate-fade-up", t.kind === "error" ? "border-terracotta/30 bg-terracotta-soft text-terracotta" : "border-border bg-surface")}>
          {t.kind === "error" ? <AlertCircle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0 text-olive" />}
          <span className="flex-1">{t.message}</span>
          {t.action && (
            <button className="font-semibold text-olive hover:underline" onClick={() => { t.action!.run(); toasts = toasts.filter((x) => x.id !== t.id); emit(); }}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
