// Ask your file: photos and documents a reader attaches to a question. They go to the
// private ask-files bucket (upload only; nobody can read them back through the API) and
// travel to the results page as { path, name, mime } refs. fetch-openai signs a short-lived
// URL for OpenAI to read each one. Documents are capped per account (env.uploads, MB).

import { supabase } from '../lib/supabase';
import { env } from '../config/env';

export const ASK_FILES_BUCKET = 'ask-files';
export const PHOTO_MAX_MB = 5;

export interface AskFileRef { path: string; name: string; mime: string }

export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'text/markdown': 'md',
};
/** For the file picker's accept attribute (extensions too: some phones send no MIME for .md). */
export const ASK_FILE_ACCEPT = [...PHOTO_TYPES, ...Object.keys(DOCUMENT_TYPES), ...Object.values(DOCUMENT_TYPES).map((e) => `.${e}`)].join(',');

const EXT_MIME = Object.fromEntries(Object.entries(DOCUMENT_TYPES).map(([m, e]) => [e, m]));

/** The file's MIME, from its type or (when the browser gives none) its extension; null if unsupported. */
export function askFileMime(file: { name: string; type: string }): string | null {
  if (PHOTO_TYPES.includes(file.type) || file.type in DOCUMENT_TYPES) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? null;
}

export const isPhoto = (mime: string) => mime.startsWith('image/');

/** Max MB for one document: guest / free account / paid account. */
export function documentCapMb(account: { signedIn: boolean; isPro: boolean }): number {
  if (!account.signedIn) return env.uploads.maxMbGuest;
  return account.isPro ? env.uploads.maxMbPro : env.uploads.maxMbFree;
}

export async function uploadAskFile(file: File): Promise<AskFileRef> {
  const mime = askFileMime(file);
  if (!mime) throw new Error('Unsupported file type');
  const ext = isPhoto(mime) ? (mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1]) : DOCUMENT_TYPES[mime];
  const path = `uploads/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(ASK_FILES_BUCKET).upload(path, file, { contentType: mime, upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return { path, name: file.name.slice(0, 120), mime };
}

/** URL param: compact JSON of the refs. */
export const encodeAskFiles = (refs: AskFileRef[]) => encodeURIComponent(JSON.stringify(refs));

export function decodeAskFiles(param: string | null): AskFileRef[] {
  if (!param) return [];
  try {
    const parsed = JSON.parse(param);
    return Array.isArray(parsed)
      ? parsed.filter((r) => typeof r?.path === 'string' && /^uploads\//.test(r.path)).slice(0, 5)
          .map((r) => ({ path: r.path, name: String(r.name ?? 'file'), mime: String(r.mime ?? '') }))
      : [];
  } catch {
    return [];
  }
}
