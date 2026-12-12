"use client";
import { createContext, useContext } from "react";
import type { KeyedMutator } from "swr";
import type { Me } from "@/lib/client/types";

export const MeContext = createContext<{ me: Me; refresh: KeyedMutator<Me> } | null>(null);

export function useMe() {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error("useMe must be used inside AppShell");
  return ctx;
}
