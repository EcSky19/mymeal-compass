import * as React from "react";
import { cn } from "@/lib/utils";

const base = "w-full rounded-xl border border-border bg-surface px-3 text-sm placeholder:text-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(base, "h-10", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-24 py-2", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn(base, "h-10 pr-8", className)} {...props} />
));
Select.displayName = "Select";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium", className)} {...props} />;
}

/** Label + control. Links the label to the control (or its first input) for assistive tech. */
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; className?: string }) {
  const id = React.useId();
  const hintId = `${id}-hint`;
  const child = React.Children.only(children);
  const linkable =
    React.isValidElement<Record<string, unknown>>(child) &&
    (typeof child.type === "string" || ["Input", "Select", "Textarea"].includes((child.type as { displayName?: string }).displayName ?? ""));
  const control = linkable
    ? React.cloneElement(child, { id: (child.props.id as string) ?? id, "aria-describedby": hint || error ? hintId : undefined, "aria-invalid": error ? true : undefined })
    : <div role="group" aria-labelledby={`${id}-label`}>{child}</div>;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={linkable ? ((child.props.id as string) ?? id) : undefined} id={`${id}-label`}>{label}</Label>
      {control}
      {error ? <p id={hintId} className="text-xs text-terracotta">{error}</p> : hint ? <p id={hintId} className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
