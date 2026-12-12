"use client";
import { useSearchParams } from "next/navigation";
import { isValidDate } from "@/lib/dates";
import { TodayView } from "./today-view";

export function TodayFromQuery() {
  const q = useSearchParams().get("date");
  return <TodayView key={q ?? "today"} initialDate={q && isValidDate(q) ? q : undefined} />;
}
