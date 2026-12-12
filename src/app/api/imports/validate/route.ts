import { route } from "@/lib/api";
import { revalidate } from "@/lib/services/imports";

export const POST = route(async ({ user, req }) => revalidate(user.id, (await req.json()).plan));
