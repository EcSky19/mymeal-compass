import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline" };

export default function Offline() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <WifiOff className="size-8 text-olive" />
      <h1 className="font-display text-2xl font-semibold">You&apos;re offline</h1>
      <p className="max-w-sm text-sm text-muted">MyMeal Compass needs a connection to load and save your meals. Your data is safe; reconnect and try again.</p>
    </div>
  );
}
