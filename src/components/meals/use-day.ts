"use client";
import { useState } from "react";
import { api, useApi } from "@/lib/client/api";
import type { DayDTO } from "@/lib/client/types";
import { toast } from "@/components/ui/toast";
import type { MealAction } from "./meal-card";

const MESSAGES: Partial<Record<string, string>> = {
  complete: "Logged. Your totals are updated.",
  undo: "Undone.",
  skip: "Skipped. No problem.",
  replace: "Meal replaced for today.",
  revert_replace: "Original meal restored.",
  reschedule: "Time updated.",
  scale: "Serving size updated for today.",
  edit: "Today's meal updated.",
  log_unplanned: "Logged. Your remaining totals are updated.",
  void_log: "Removed.",
  adjust_day: "Today's plan adjusted.",
};

/** Day data + mutations that keep the SWR cache in sync with the server's response. */
export function useDay(date: string) {
  const key = `/api/day/${date}`;
  const swr = useApi<DayDTO>(key);
  const [busy, setBusy] = useState(false);

  async function act(a: MealAction | { action: "log_unplanned"; [k: string]: unknown } | { action: "void_log"; log_id: string }): Promise<boolean> {
    setBusy(true);
    try {
      const day = await api<DayDTO>(`${key}/actions`, { body: a });
      await swr.mutate(day, { revalidate: false });
      const undoable = a.action === "complete" && "meal_id" in a && !(swr.data?.meals.find((m) => m.id === a.meal_id)?.log);
      toast(MESSAGES[a.action] ?? "Saved.", undoable ? { action: { label: "Undo", run: () => void act({ action: "undo", meal_id: (a as { meal_id: string }).meal_id }) } } : {});
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save that");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function move(mealId: string, toDate: string, slot: string) {
    setBusy(true);
    try {
      const r = await api<{ from: DayDTO; to: DayDTO }>("/api/week/move", { body: { from_date: date, to_date: toDate, meal_id: mealId, to_slot: slot } });
      await swr.mutate(r.from, { revalidate: false });
      toast(toDate === date ? "Meal moved." : `Meal moved to ${toDate}.`);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't move that meal");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function favorite(mealId: string) {
    try {
      await api("/api/favorites", { body: { daily_meal_id: mealId } });
      toast("Saved to favorites.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save favorite");
    }
  }

  async function startDay() {
    setBusy(true);
    try {
      await swr.mutate(await api<DayDTO>(`${key}/start`, { body: {} }), { revalidate: false });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start this day");
    } finally {
      setBusy(false);
    }
  }

  return { ...swr, busy, act, move, favorite, startDay };
}
