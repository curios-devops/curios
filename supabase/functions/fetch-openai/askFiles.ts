// Ask your file: turns { type: "ask_file", path, name, mime } blocks into OpenAI Responses
// inputs. The file sits in the private ask-files bucket; we sign a short-lived URL so OpenAI
// can read it for this one answer. Images → input_image, documents → input_file.
// Guests are capped server-side too (the app caps free/paid accounts itself).

export const ASK_FILES_BUCKET = "ask-files";
const SIGNED_URL_SECONDS = 600;

export interface AskFileBlock { type: "ask_file"; path: string; name?: string; mime?: string }
export type Signer = (path: string, seconds: number) => Promise<string | null>;
export type Sizer = (url: string) => Promise<number | null>;

export class AskFileError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

const isAskFile = (b: unknown): b is AskFileBlock =>
  !!b && typeof b === "object" && (b as { type?: unknown }).type === "ask_file" &&
  typeof (b as { path?: unknown }).path === "string";

/** Only our upload folder, no traversal. */
export const validAskPath = (p: string) => /^uploads\/[A-Za-z0-9._-]{1,120}$/.test(p) && !p.includes("..");

/**
 * Replace every ask_file block in `messages` with a signed input_image / input_file block.
 * `maxBytes` caps each file (null = no cap beyond the bucket's 20 MB). Throws AskFileError.
 */
export async function resolveAskFiles<T extends { role?: string; content?: unknown }>(
  messages: T[],
  sign: Signer,
  size: Sizer,
  maxBytes: number | null,
): Promise<T[]> {
  let count = 0;
  const out: T[] = [];
  for (const m of messages) {
    if (!Array.isArray(m.content) || !m.content.some(isAskFile)) { out.push(m); continue; }
    const content: unknown[] = [];
    for (const block of m.content) {
      if (!isAskFile(block)) { content.push(block); continue; }
      if (++count > 5) throw new AskFileError("Too many files (max 5)", 400);
      if (!validAskPath(block.path)) throw new AskFileError("Invalid file path", 400);
      const url = await sign(block.path, SIGNED_URL_SECONDS);
      if (!url) throw new AskFileError("File not found", 404);
      if (maxBytes !== null) {
        const bytes = await size(url);
        if (bytes !== null && bytes > maxBytes) throw new AskFileError("File too large for this account", 413);
      }
      const isImage = (block.mime ?? "").startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(block.path);
      content.push(isImage
        ? { type: "input_image", image_url: url, detail: "auto" }
        : { type: "input_file", file_url: url }); // the prompt text names the file
    }
    out.push({ ...m, content });
  }
  return out;
}
