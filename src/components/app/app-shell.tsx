"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { CalendarDays, Compass, LineChart, MapPin, MoreHorizontal, Sparkles, Sun } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { Me } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { APP_NAME, brandName, brandOwner } from "@/lib/brand";
import { Skeleton } from "@/components/ui/states";
import { MeContext } from "./me-context";
import { SECONDARY } from "./nav";

const NAV = [
  { href: "/today", label: "Today", icon: Sun },
  { href: "/plan", label: "Meal Plan", short: "Plan", icon: CalendarDays },
  { href: "/assistant", label: "AI Assistant", short: "AI", icon: Sparkles },
  { href: "/explore", label: "Explore", icon: MapPin },
  { href: "/progress", label: "Progress", icon: LineChart },
];



export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: me, error, mutate } = useApi<Me>("/api/me");

  const onboarding = pathname.startsWith("/onboarding");
  useEffect(() => {
    if (me && !me.profile?.onboarding_completed_at && !onboarding) router.replace("/onboarding");
  }, [me, onboarding, router]);

  useEffect(() => {
    if (!me?.profile) return;
    const t = me.profile.theme;
    localStorage.setItem("mmc-theme", t);
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  }, [me?.profile]);

  if (error) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center">
        <div className="space-y-2">
          <p className="font-display text-xl">We couldn&apos;t load your account.</p>
          <p className="text-sm text-muted">{error.message}</p>
          <button className="text-sm font-medium text-olive underline" onClick={() => mutate()}>Try again</button>
        </div>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  }

  // Don't render pages (and their data fetches) until the account is set up.
  if (!me.profile?.onboarding_completed_at && !onboarding) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-6" aria-busy>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (onboarding) {
    return <MeContext value={{ me, refresh: mutate }}>{children}</MeContext>;
  }

  const brand = brandName(me.profile?.display_name, me.user.email);
  const owner = brandOwner(me.profile?.display_name, me.user.email);

  return (
    <MeContext value={{ me, refresh: mutate }}>
      <div className="min-h-dvh md:grid md:grid-cols-[240px_1fr]">
        <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border bg-surface/70 p-5 md:flex">
          <Link href="/today" title={brand} className="flex min-w-0 items-center gap-2 font-display text-xl font-semibold leading-tight">
            <Compass className="size-6 shrink-0 text-olive" />
            {owner ? (
              <span className="flex min-w-0 flex-col break-words">
                <span>{owner}</span>
                <span>Meal Compass</span>
              </span>
            ) : (
              <span className="min-w-0 break-words">{APP_NAME}</span>
            )}
          </Link>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2", pathname.startsWith(n.href) && "bg-olive-soft text-olive-strong")}>
                <n.icon className="size-4" /> {n.label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-border pt-4">
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-muted">More</p>
            <nav className="flex flex-col">
              {SECONDARY.map((n) => (
                <Link key={n.href} href={n.href} className={cn("rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-foreground", pathname === n.href && "text-foreground font-medium")}>
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </aside>
        <div className="flex min-h-dvh flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border/60 bg-background/85 px-4 py-3 backdrop-blur md:hidden">
            <Link href="/today" title={brand} className="flex min-w-0 items-center gap-2 font-display text-lg font-semibold leading-tight">
              <Compass className="size-5 shrink-0 text-olive" /> <span className="min-w-0 break-words">{brand}</span>
            </Link>
            <Link href="/more" aria-label="More pages" className="shrink-0 rounded-full p-2 hover:bg-surface-2"><MoreHorizontal className="size-5" /></Link>
          </header>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">{children}</main>
        </div>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Primary">
          {NAV.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted", active && "text-olive")} aria-current={active ? "page" : undefined}>
                <n.icon className={cn("size-5", active && "stroke-[2.4]")} />
                {n.short ?? n.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </MeContext>
  );
}

