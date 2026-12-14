import { z } from "zod";
import { body, route } from "@/lib/api";
import { STORE_IDS, type StoreId } from "@/lib/stores/profiles";
import { setPreferredStore } from "@/lib/services/grocery";

const schema = z.object({ store: z.enum(STORE_IDS as [string, ...string[]]).nullable() });

/** Save the chain the user shops at (null = any store). */
export const PUT = route(async ({ user, req }) => setPreferredStore(user.id, (await body(req, schema)).store as StoreId | null));
