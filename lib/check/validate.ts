import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_TEXT_CHARS } from "./limits";

export interface CheckInput {
  text?: string;
  image?: File;
}

export type ParseResult =
  | { ok: true; input: CheckInput }
  | { ok: false; status: 400 | 413 | 415; error: string };

/** Largest body we will even start reading: image + text (UTF-8 worst case) + multipart overhead. */
const MAX_BODY_BYTES = MAX_IMAGE_BYTES + MAX_TEXT_CHARS * 4 + 64 * 1024;

const fail = (status: 400 | 413 | 415, error: string): ParseResult => ({ ok: false, status, error });

function checkText(raw: unknown): { text?: string } | ParseResult {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "string") return fail(400, "`text` must be a string.");
  const text = raw.trim();
  if (text.length > MAX_TEXT_CHARS) {
    return fail(413, `Message is too long. The limit is ${MAX_TEXT_CHARS.toLocaleString("en")} characters.`);
  }
  return text ? { text } : {};
}

/**
 * Validates a POST /api/check request. Accepts JSON `{ text }` or multipart form
 * data with `text` and/or `image`. Never logs or stores the message (rule d).
 */
export async function parseCheckRequest(request: Request): Promise<ParseResult> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return fail(413, "That upload is too large. Screenshots can be up to 4 MB. Try a smaller image or paste the text instead.");
  }

  const type = (request.headers.get("content-type") ?? "").toLowerCase();

  if (type.startsWith("application/json")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail(400, "Request body is not valid JSON.");
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return fail(400, "Request body must be a JSON object.");
    }
    const text = checkText((body as Record<string, unknown>).text);
    if ("ok" in text) return text;
    if (!text.text) return fail(400, "Paste a message or add a screenshot to check.");
    return { ok: true, input: { text: text.text } };
  }

  if (type.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(400, "Could not read the upload.");
    }
    const text = checkText(form.get("text") ?? undefined);
    if ("ok" in text) return text;

    const image = form.get("image");
    let file: File | undefined;
    if (image !== null && typeof image !== "string" && image.size > 0) {
      if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(image.type)) {
        return fail(415, "Screenshots must be PNG, JPEG, WebP or GIF.");
      }
      if (image.size > MAX_IMAGE_BYTES) {
        return fail(413, "That screenshot is over 4 MB. Try a smaller image, or paste the text instead.");
      }
      file = image;
    } else if (typeof image === "string" && image.length > 0) {
      return fail(400, "`image` must be a file.");
    }

    if (!text.text && !file) return fail(400, "Paste a message or add a screenshot to check.");
    return { ok: true, input: { text: text.text, image: file } };
  }

  return fail(415, "Send JSON or multipart form data.");
}
