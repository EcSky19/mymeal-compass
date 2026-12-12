import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export function ComingSoon({ phase, title, icon, children, items }: { phase: string; title: string; icon: React.ReactNode; children?: React.ReactNode; items: string[] }) {
  return (
    <Card className="p-6">
      <div className="flex items-center gap-3">
        <div className="rounded-full bg-sea-soft p-3 text-sea [&_svg]:size-5">{icon}</div>
        <div>
          <Badge variant="sea">{phase}</Badge>
          <h2 className="mt-1 font-display text-xl font-semibold">{title}</h2>
        </div>
      </div>
      {children && <div className="mt-3 text-sm text-muted">{children}</div>}
      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        {items.map((i) => <li key={i} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-sea" />{i}</li>)}
      </ul>
    </Card>
  );
}
