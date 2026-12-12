import type { IngredientLine } from "@/lib/nutrition/types";
import { cn } from "@/lib/utils";

const CATEGORY_COLOR: Record<string, string> = {
  meat_poultry: "#c8794a",
  seafood: "#e59a7a",
  dairy: "#f3efe4",
  fruits: "#7a5fa8",
  vegetables: "#7fa34a",
  grains_bread: "#d9b26a",
  nuts: "#a77b52",
  oils_seasonings: "#e3c84f",
  other: "#b9b3a2",
};

/**
 * A schematic plate: each ingredient is a portion of the plate sized by its calories
 * and coloured by food group. An illustration, not a photo or portion reference.
 */
export function MealIllustration({ lines, imageUrl, className, size = 88 }: { lines: Pick<IngredientLine, "kcal" | "grocery_category" | "name">[]; imageUrl?: string | null; className?: string; size?: number }) {
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" width={size} height={size} className={cn("rounded-2xl object-cover", className)} style={{ width: size, height: size }} />;
  }
  const total = lines.reduce((a, l) => a + Math.max(l.kcal, 5), 0) || 1;
  const r = 34;
  const cx = 50;
  const starts = lines.reduce<number[]>((acc, l) => [...acc, acc[acc.length - 1] + (Math.max(l.kcal, 5) / total) * Math.PI * 2], [-Math.PI / 2]);
  const slices = lines.map((l, i) => {
    const a0 = starts[i];
    const a1 = starts[i + 1];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p0 = [cx + r * Math.cos(a0), cx + r * Math.sin(a0)];
    const p1 = [cx + r * Math.cos(a1), cx + r * Math.sin(a1)];
    const d = lines.length === 1
      ? `M ${cx} ${cx - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cx - r} Z`
      : `M ${cx} ${cx} L ${p0[0]} ${p0[1]} A ${r} ${r} 0 ${large} 1 ${p1[0]} ${p1[1]} Z`;
    return <path key={i} d={d} fill={CATEGORY_COLOR[l.grocery_category ?? "other"]} stroke="var(--surface)" strokeWidth={1.5}><title>{l.name}</title></path>;
  });
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={cn("shrink-0", className)} aria-hidden>
      <circle cx="50" cy="50" r="47" fill="var(--surface-2)" />
      <circle cx="50" cy="50" r="41" fill="var(--surface)" stroke="var(--border)" />
      {slices}
      <circle cx="50" cy="50" r="10" fill="var(--surface)" opacity="0.85" />
    </svg>
  );
}

export const CATEGORY_COLORS = CATEGORY_COLOR;
