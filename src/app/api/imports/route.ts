import { z } from "zod";
import { HttpError, rateLimit, route } from "@/lib/api";
import { MAX_UPLOAD_BYTES } from "@/lib/import/extract-text";
import { importFromSource, kindFor } from "@/lib/services/imports";

const textSchema = z.object({ text: z.string().trim().min(20, "Paste a bit more of the plan").max(200_000) });

/** multipart/form-data with `file`, or JSON { text } for pasted plans. */
export const POST = route(async ({ user, req }) => {
  await rateLimit(user.id, "import", 20, 3600);
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a file to upload");
    if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "Files must be 10 MB or smaller");
    const kind = kindFor(file.name, file.type);
    if (!kind) throw new HttpError(415, "Supported files: PDF, Word (.docx), Excel (.xlsx), images, or text");
    return importFromSource(user.id, { kind, filename: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  const { text } = textSchema.parse(await req.json());
  return importFromSource(user.id, { kind: "text", text });
});
