import { z } from "zod";
import { body, rateLimit, route } from "@/lib/api";
import { parseFood } from "@/lib/services/suggestions";

const input = z
  .object({
    text: z.string().trim().max(2000).nullable().optional(),
    // A downscaled photo as a data URL (the client resizes before sending).
    image_data_url: z.string().max(6_000_000).regex(/^data:image\/(png|jpe?g|webp|heic);base64,/, "Unsupported image").nullable().optional(),
  })
  .refine((x) => Boolean(x.text?.length || x.image_data_url), { message: "Describe what you ate or add a photo" });

export const POST = route(async ({ user, req }) => {
  const a = await body(req, input);
  await rateLimit(user.id, "log_parse", 80, 3600);
  return parseFood(user.id, { text: a.text ?? null, imageDataUrl: a.image_data_url ?? null });
});
