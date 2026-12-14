import Link from "next/link";
import { CalendarCheck2, CalendarClock, ChefHat, Compass, LineChart, MapPin, MessageCircle, RefreshCw, ShoppingBasket, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const FEATURES = [
  { icon: CalendarCheck2, title: "Your plan, not a generic one", body: "Import the weekly plan you already follow from a PDF, Word, Excel or a photo, or have a 7-day plan created for your targets. Review it, approve it, and it becomes your daily guide." },
  { icon: ChefHat, title: "Plans built around your tastes", body: "Created plans leave out cuisines you don't like, include your must-have foods every week, favour the cooking methods you prefer and never use the ones you avoid. Allergies are always excluded.", isNew: true },
  { icon: CalendarClock, title: "Start when you're ready", body: "Pick the date a plan starts and whether it repeats every week. Schedule next week's plan while the current one keeps running.", isNew: true },
  { icon: RefreshCw, title: "One tap to log", body: "Mark meals as eaten, or record exactly how much you had down to each ingredient. Totals update instantly and accurately." },
  { icon: Sparkles, title: "Adapts to your real day", body: "Ate out or skipped lunch? See what you can reasonably eat next, without guilt, extreme restriction or compensation." },
  { icon: MapPin, title: "Food near you", body: "When you're away from home, find nearby places and dishes that fit what's left of your day, with clear sources for every estimate." },
  { icon: ShoppingBasket, title: "Shop at your store", body: "Your week's grocery list, sorted into the usual sections at Trader Joe's, Whole Foods, Costco and other chains, with search links and typical bulk packs. Based on general store knowledge, not live stock or prices.", isNew: true },
  { icon: LineChart, title: "Progress and weekly reports", body: "Weight trends, calories and protein over time, a calm weekly report, gentle reminders, barcode scanning and Apple Health sync." },
  { icon: MessageCircle, title: "An assistant that knows your plan", body: "Ask what to have for dinner or log food in plain words. It answers from your own data and changes nothing until you confirm." },
];

const COMPARE = [
  ["Meal planning", "Generic or manual", "Your imported plan, or one created for your tastes"],
  ["Food tracking", "Search and log every food", "One-tap meal completion"],
  ["Unplanned meals", "Record the excess", "Adjust the rest of the day"],
  ["Eating out", "Search individual foods", "Nearby meals that fit your plan"],
  ["Groceries", "A separate app", "A list from your plan, sorted for your store"],
  ["Daily decisions", "You do the math", "You see what to eat next"],
];

export default function Landing() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2 font-display text-xl font-semibold"><Compass className="size-6 text-olive" /> MyMeal Compass</span>
        <Button variant="ghost" asChild><Link href="/login">Sign in</Link></Button>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-20">
        <section className="py-12 md:py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-olive">Personal nutrition, planned around you</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold leading-[1.05] md:text-6xl">Not another calorie counter. Your meal plan, adapted to your real day.</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">MyMeal Compass starts from the weekly plan you approve, tracks what you actually eat, and helps you decide what to eat next when life gets in the way.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" asChild><Link href="/login?mode=signup">Create your free account</Link></Button>
            <Button size="lg" variant="outline" asChild><Link href="/login">Sign in</Link></Button>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
              <div className="flex items-center justify-between">
                <f.icon className="size-6 text-olive" />
                {f.isNew && <span className="rounded-full bg-olive-soft px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-olive-strong">New</span>}
              </div>
              <h2 className="mt-3 font-display text-lg font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </section>
        <section className="mt-14 overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
              <tr><th className="px-4 py-3"></th><th className="px-4 py-3">Typical tracker</th><th className="px-4 py-3 text-olive">MyMeal Compass</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {COMPARE.map(([a, b, c]) => (
                <tr key={a}><td className="px-4 py-3 font-medium">{a}</td><td className="px-4 py-3 text-muted">{b}</td><td className="px-4 py-3">{c}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <p className="mt-10 text-xs text-muted">MyMeal Compass is a planning and tracking tool, not medical advice. Your health data is private to your account, and you can export or delete it at any time.</p>
      </main>
    </div>
  );
}
