import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const kcal = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString());
export const grams = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n * 10) / 10}`);
