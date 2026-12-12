import "server-only";

export type UploadKind = "pdf" | "docx" | "xlsx" | "image" | "text";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function detectKind(filename: string, mime: string): UploadKind | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (ext === "docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  if (ext === "xlsx" || mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx";
  if (ext === "csv" || ext === "txt" || ext === "md" || mime.startsWith("text/")) return "text";
  if (["png", "jpg", "jpeg", "webp", "heic", "gif"].includes(ext) || mime.startsWith("image/")) return "image";
  return null;
}

/** Returns plain text for documents; images return null (sent to the vision model). */
export async function extractText(kind: UploadKind, bytes: Uint8Array): Promise<string | null> {
  switch (kind) {
    case "pdf": {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      const { text } = await pdfText(pdf, { mergePages: true });
      return text;
    }
    case "docx": {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      return value;
    }
    case "xlsx": {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
      const out: string[] = [];
      wb.eachSheet((sheet) => {
        out.push(`# ${sheet.name}`);
        sheet.eachRow((row) => {
          const cells = (row.values as unknown[]).slice(1).map((v) => cellText(v)).filter((v) => v !== "");
          if (cells.length) out.push(cells.join(" | "));
        });
      });
      return out.join("\n");
    }
    case "text":
      return new TextDecoder().decode(bytes);
    case "image":
      return null;
  }
}

function cellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return String(o.result ?? "");
    if ("text" in o) return String(o.text ?? "");
    if ("richText" in o && Array.isArray(o.richText)) return o.richText.map((r: { text: string }) => r.text).join("");
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).trim();
}
