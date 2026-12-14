import "server-only";
import { withUser } from "../db/client";
import { features } from "../env";
import { extractPlanWithAI } from "../ai/extract-plan";
import { detectKind, extractText, MAX_UPLOAD_BYTES, type UploadKind } from "../import/extract-text";
import { parseMealPlanText } from "../import/heuristic";
import { extractedPlanSchema, type ExtractedPlan } from "../import/schema";
import { validatePlan } from "../nutrition/validate";
import { HttpError } from "../api";
import { getCurrentTargets, getTimezone } from "./profile";
import { localToday } from "../dates";
import { createTemplateFromPlan, type PlanSchedule } from "./templates";
import { uploadPrivateFile } from "./storage";

export interface ImportResult {
  id: string;
  plan: ExtractedPlan;
  validation: ReturnType<typeof validatePlan>;
  extractor: string;
  unparsed: string[];
}

/**
 * Extract a plan from a file or pasted text. Uses the deterministic parser first;
 * if it finds nothing (or the file is an image) and a Claude API key is configured, uses AI (Claude reads PDFs and images directly).
 */
export async function importFromSource(
  userId: string,
  src: { kind: UploadKind | "manual"; filename?: string | null; mime?: string; bytes?: Uint8Array; text?: string | null },
): Promise<ImportResult> {
  let text = src.text ?? null;
  let imageDataUrl: string | null = null;
  if (src.bytes) {
    if (src.bytes.byteLength > MAX_UPLOAD_BYTES) throw new HttpError(413, "Files must be 10 MB or smaller");
    if (src.kind === "image") {
      imageDataUrl = `data:${src.mime || "image/png"};base64,${Buffer.from(src.bytes).toString("base64")}`;
    } else if (src.kind !== "manual") {
      try {
        text = await extractText(src.kind, src.bytes);
      } catch (e) {
        console.error(e);
        // Claude can still read a PDF the text extractor can't (e.g. a scanned one).
        if (!(src.kind === "pdf" && features.ai())) throw new HttpError(422, "We couldn't read this file. Try another format or paste the text instead.");
      }
    }
  }

  let plan: ExtractedPlan | null = null;
  let extractor = "heuristic";
  let unparsed: string[] = [];
  if (text) {
    const h = parseMealPlanText(text, src.filename?.replace(/\.[^.]+$/, "") || "Imported meal plan");
    if (h.plan.meals.length > 0 && h.plan.meals.every((m) => m.ingredients.length > 0)) {
      plan = h.plan;
      unparsed = h.unparsed;
    }
  }
  if (!plan) {
    if (!features.ai()) {
      throw new HttpError(
        422,
        src.kind === "image"
          ? "Reading meal plans from images needs AI, which isn't configured yet. Paste the text or enter the plan manually."
          : "We couldn't find a meal plan layout we recognise. AI extraction isn't configured yet, so paste the plan as text with one ingredient per line, or enter it manually.",
        "needs_ai",
      );
    }
    try {
      plan = await extractPlanWithAI({ text, imageDataUrl, pdf: src.kind === "pdf" && src.bytes ? src.bytes : null, filename: src.filename });
      extractor = "claude";
    } catch (e) {
      console.error(e);
      throw new HttpError(502, "AI extraction failed. Please try again, or paste the plan as text.");
    }
  }
  return withUser(userId, async (tx) => {
    const targets = await getCurrentTargets(tx, userId, localToday(await getTimezone(tx, userId)));
    const validation = validatePlan(plan!, targets);
    let filePath: string | null = null;
    if (src.bytes && features.storage()) {
      filePath = await uploadPrivateFile("meal-plan-uploads", userId, src.filename || "upload", src.bytes, src.mime);
    }
    const [row] = await tx<{ id: string }[]>`
      insert into meal_plan_imports (user_id, source, file_path, original_filename, raw_text, extraction, validation, extractor, status)
      values (${userId}, ${src.kind}, ${filePath}, ${src.filename ?? null}, ${text ? text.slice(0, 200_000) : null},
        ${tx.json(plan as never)}, ${tx.json(validation as never)}, ${extractor}, 'extracted')
      returning id`;
    return { id: row.id, plan: plan!, validation, extractor, unparsed };
  });
}

export function kindFor(filename: string, mime: string) {
  return detectKind(filename, mime);
}

/** Re-validate an edited plan from the review screen. */
export async function revalidate(userId: string, plan: ExtractedPlan) {
  const parsed = extractedPlanSchema.parse(plan);
  return withUser(userId, async (tx) => {
    const targets = await getCurrentTargets(tx, userId, localToday(await getTimezone(tx, userId)));
    return validatePlan(parsed, targets);
  });
}

export async function approveImport(
  userId: string,
  importId: string | null,
  plan: ExtractedPlan,
  activate: boolean,
  schedule: PlanSchedule = {},
) {
  const parsed = extractedPlanSchema.parse(plan);
  if (parsed.meals.length === 0) throw new HttpError(400, "Add at least one meal before approving");
  if (parsed.meals.some((m) => m.ingredients.length === 0)) throw new HttpError(400, "Every meal needs at least one ingredient");
  return withUser(userId, async (tx) => {
    if (importId) {
      const [imp] = await tx`select id, status from meal_plan_imports where id = ${importId}`;
      if (!imp) throw new HttpError(404, "Import not found");
      if (imp.status === "approved") throw new HttpError(409, "This import was already approved");
      await tx`update meal_plan_imports set extraction = ${tx.json(parsed as never)} where id = ${importId}`;
    }
    return createTemplateFromPlan(tx, userId, parsed, { activate, importId, schedule });
  });
}

export async function discardImport(userId: string, importId: string) {
  return withUser(userId, (tx) => tx`update meal_plan_imports set status = 'discarded' where id = ${importId} and status <> 'approved'`);
}
