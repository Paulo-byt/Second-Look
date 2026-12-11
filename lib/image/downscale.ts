import { IMAGE_MAX_SIDE, IMAGE_QUALITY, IMAGE_TARGET_BYTES, MAX_IMAGE_BYTES } from "@/lib/check/limits";

/** Scales (w, h) to fit within `max` on the longest side. Never upscales. */
export function fitWithin(width: number, height: number, max: number = IMAGE_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), scale };
}

export class ImagePrepError extends Error {}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Browser only. Downscales a screenshot before upload: longest side 2000px,
 * WebP (JPEG where WebP encoding isn't supported) at ~85%, aiming under 1.5 MB.
 * Small screenshots that already fit are sent as they are.
 */
export async function prepareScreenshot(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImagePrepError("Couldn't read that image. Try a PNG or JPEG screenshot, or paste the text instead.");
  }
  const { width, height, scale } = fitWithin(bitmap.width, bitmap.height);
  const alreadyFine = scale === 1 && file.size <= IMAGE_TARGET_BYTES && /^image\/(png|jpeg|webp)$/.test(file.type);
  if (alreadyFine) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImagePrepError("Your browser couldn't process that image. Try pasting the text instead.");
  // JPEG has no transparency: flatten onto white so transparent areas don't turn black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let best: Blob | null = null;
  for (const quality of [IMAGE_QUALITY, 0.75, 0.65]) {
    for (const type of ["image/webp", "image/jpeg"]) {
      const blob = await toBlob(canvas, type, quality);
      if (!blob || blob.type !== type) continue; // e.g. no WebP encoder
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= IMAGE_TARGET_BYTES) return asFile(blob, file.name);
      break; // the first supported type is preferred; only lower quality from here
    }
  }
  if (best && best.size <= MAX_IMAGE_BYTES) return asFile(best, file.name);
  throw new ImagePrepError("That screenshot is too large even after shrinking it. Try cropping it, or paste the text instead.");
}

function asFile(blob: Blob, name: string): File {
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  return new File([blob], `${name.replace(/\.[^.]+$/, "") || "screenshot"}.${ext}`, { type: blob.type });
}
