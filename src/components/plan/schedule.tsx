"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { addDays, formatShortDate } from "@/lib/dates";

export interface PlanScheduleDTO {
  starts_on: string | null;
  ends_on: string | null;
  repeats_weekly: boolean;
  state: "current" | "upcoming" | "ended" | "unscheduled";
}

/** One line describing when a plan runs, e.g. "Starts Mon, Dec 21 · repeats every week". */
export function scheduleLabel(s: PlanScheduleDTO | undefined, today: string): string | null {
  if (!s?.starts_on) return null;
  const start = formatShortDate(s.starts_on);
  const until = s.ends_on ? formatShortDate(s.ends_on) : null;
  if (s.state === "ended") return `Ran ${start} – ${until}`;
  const from = s.state === "upcoming" ? `Starts ${start}` : s.starts_on === today ? "Started today" : `Started ${start}`;
  if (until) return `${from} · until ${until}${s.repeats_weekly ? "" : ", no repeat"}`;
  return `${from} · repeats every week`;
}

/** Start date + "repeat every week" controls, used when approving an import and when scheduling a saved plan. */
export function ScheduleFields({ today, startsOn, onStartsOn, repeats, onRepeats }: {
  today: string;
  startsOn: string;
  onStartsOn: (d: string) => void;
  repeats: boolean;
  onRepeats: (r: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Start date" hint="Your current plan keeps running until the day before." className="min-w-44">
        <Input type="date" min={today} value={startsOn} onChange={(e) => onStartsOn(e.target.value || today)} />
      </Field>
      <label className="flex items-center gap-2 pb-6 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--olive)]" checked={repeats} onChange={(e) => onRepeats(e.target.checked)} />
        Repeat every week
      </label>
      {!repeats && startsOn && <p className="w-full -mt-3 text-xs text-muted">Runs {formatShortDate(startsOn)} – {formatShortDate(addDays(startsOn, 6))}, then stops.</p>}
    </div>
  );
}

/** Sheet to make a plan active from a date, or change the active plan's start date and repeat setting. */
export function ScheduleSheet({ templateId, name, today, current, onClose, onSaved }: {
  templateId: string;
  name: string;
  today: string;
  current?: PlanScheduleDTO;
  onClose: () => void;
  onSaved: () => void | Promise<unknown>;
}) {
  const editing = current?.state === "current" || current?.state === "upcoming";
  const [startsOn, setStartsOn] = useState(editing && current?.starts_on && current.starts_on >= today ? current.starts_on : today);
  const [repeats, setRepeats] = useState(current?.repeats_weekly ?? true);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await api(`/api/templates/${templateId}/activate`, { body: { starts_on: startsOn, repeats_weekly: repeats } });
      await onSaved();
      toast(startsOn === today ? `${name} is now active.` : `${name} starts ${formatShortDate(startsOn)}.`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the schedule");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={editing ? "Change schedule" : "Make active"}
      description={`Choose when ${name} starts and whether it repeats. Days you've already logged keep what you recorded.`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}
    >
      <ScheduleFields today={today} startsOn={startsOn} onStartsOn={setStartsOn} repeats={repeats} onRepeats={setRepeats} />
    </Sheet>
  );
}
