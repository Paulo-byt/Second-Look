/** Input limits shared by the API route and the client form. */

/**
 * Server limit per image. Below Vercel Hobby's 4.5 MB request-body cap, so the
 * friendly error is ours, not the platform's. The client downscales first.
 */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
/** Largest original file the browser will try to downscale. */
export const MAX_ORIGINAL_IMAGE_BYTES = 25 * 1024 * 1024;
/** Client downscale target: longest side, quality, and size goal. */
export const IMAGE_MAX_SIDE = 2000;
export const IMAGE_QUALITY = 0.85;
export const IMAGE_TARGET_BYTES = 1.5 * 1024 * 1024;

export const MAX_TEXT_CHARS = 10_000;
export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
