import { HttpError, rateLimit, route } from "@/lib/api";
import { features } from "@/lib/env";
import { dateParam } from "@/lib/validators";
import { listProgressPhotos, setProgressPhoto } from "@/lib/services/progress";
import { signedUrl, uploadPrivateFile } from "@/lib/services/storage";

const MAX = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

/** Private progress photos: stored in the user's own folder, shown with short-lived signed links. */
export const GET = route(async ({ user }) => {
  if (!features.storageReady()) return { available: false, photos: [] };
  const rows = await listProgressPhotos(user.id);
  const photos = await Promise.all(rows.map(async (r) => ({ date: r.date, url: await signedUrl("progress-photos", user.id, r.photo_path) })));
  return { available: true, photos: photos.filter((p) => p.url) };
});

export const POST = route(async ({ user, req }) => {
  if (!features.storageReady()) throw new HttpError(422, "Photo storage isn't configured on the server yet.", "needs_storage");
  await rateLimit(user.id, "progress_photo", 20, 3600);
  const form = await req.formData();
  const file = form.get("file");
  const date = dateParam(String(form.get("date") ?? ""));
  if (!(file instanceof File)) throw new HttpError(400, "Choose a photo");
  if (file.size > MAX) throw new HttpError(413, "Photos can be up to 8 MB");
  if (!TYPES.includes(file.type)) throw new HttpError(415, "Use a JPEG, PNG, WebP or HEIC photo");
  const path = await uploadPrivateFile("progress-photos", user.id, `${date}-${file.name}`, new Uint8Array(await file.arrayBuffer()), file.type);
  if (!path) throw new HttpError(502, "Couldn't save the photo. Try again.");
  await setProgressPhoto(user.id, date, path);
  return { ok: true };
});
