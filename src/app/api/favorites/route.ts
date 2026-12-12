import { z } from "zod";
import { body, route } from "@/lib/api";
import { listFavorites, saveFavorite } from "@/lib/services/favorites";

export const GET = route(async ({ user }) => listFavorites(user.id));

const schema = z.union([z.object({ daily_meal_id: z.string().uuid() }), z.object({ template_meal_id: z.string().uuid() })]);
export const POST = route(async ({ user, req }) => ({ id: await saveFavorite(user.id, await body(req, schema)) }));
