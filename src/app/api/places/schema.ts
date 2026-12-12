import { z } from "zod";
import { CATEGORIES } from "@/lib/places/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const num = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();

export const searchInput = z
  .object({
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
    query: z.string().trim().max(200).nullable().optional(),
    category: z.enum(CATEGORIES.map((c) => c.id) as [string, ...string[]]),
    radius_m: z.number().int().min(200).max(40_000).default(3000),
    open_now: z.boolean().default(false),
    max_price: z.number().int().min(1).max(4).nullable().optional(),
    vegetarian: z.boolean().default(false),
    min_rating: num(1, 5),
    travel_mode: z.enum(["walk", "drive"]).default("drive"),
    max_kcal: num(50, 3000),
    min_protein_g: num(0, 200),
    date,
    meal_id: z.string().uuid().nullable().optional(),
  })
  .refine((v) => v.location || v.query, { message: "Share your location or type an address, ZIP code or neighbourhood" });

const url = z.string().url().max(2000).nullable();
export const placeSchema = z.object({
  id: z.string().min(1).max(300),
  name: z.string().min(1).max(200),
  address: z.string().max(400).nullable(),
  location: z.object({ lat: z.number(), lng: z.number() }),
  distance_m: z.number(),
  travel: z.object({ minutes: z.number(), distance_m: z.number(), mode: z.enum(["walk", "drive"]), source: z.enum(["google", "estimate"]) }).nullable(),
  rating: z.number().nullable(),
  rating_count: z.number().nullable(),
  price_level: z.number().nullable(),
  price_range: z.string().max(60).nullable(),
  open_now: z.boolean().nullable(),
  hours: z.array(z.string().max(200)).max(14).nullable(),
  website: url,
  maps_url: url,
  directions_url: z.string().url().max(2000),
  phone: z.string().max(60).nullable(),
  types: z.array(z.string().max(80)).max(40),
  type_label: z.string().max(100).nullable(),
  takeout: z.boolean().nullable(),
  delivery: z.boolean().nullable(),
  dine_in: z.boolean().nullable(),
  vegetarian: z.boolean().nullable(),
  demo: z.boolean().optional(),
});

export const menuInput = z
  .object({
    place: placeSchema,
    text: z.string().max(8000).nullable().optional(),
    lookup: z.boolean().default(false),
    date,
    meal_id: z.string().uuid().nullable().optional(),
    max_kcal: num(50, 3000),
    min_protein_g: num(0, 200),
  })
  .refine((v) => v.lookup || (v.text && v.text.trim().length > 2), { message: "Paste a few menu items, or look the menu up online" });
