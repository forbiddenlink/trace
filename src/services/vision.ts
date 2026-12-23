/**
 * Image helpers for the screenshot-based features.
 * The Gemini key stays server-side; the frontend only converts files to data URLs
 * and POSTs them to /api/generate.
 */

/** Longest side sent to the model. Larger screenshots are scaled down first. */
export const MAX_IMAGE_SIDE = 2400;

/**
 * Largest image payload (in decoded bytes) sent as-is. Vercel rejects request bodies over
 * 4.5 MB and base64 adds a third, so this leaves room for the code sent with a refine.
 */
export const MAX_UPLOAD_BYTES = 2.8 * 1024 * 1024;

const SENDABLE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/** Scale dimensions down so the longest side fits `max`. Never scales up. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Read a Blob into a base64 data URL (`data:<mime>;base64,...`). */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))),
      type,
      quality,
    );
  });
}

/**
 * Turn any image the browser can decode into a data URL the API accepts, scaled and
 * re-encoded only when it is too big or in a format the API does not take.
 */
export async function prepareImage(blob: Blob): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error('That file could not be read as an image. Try a PNG, JPEG, or WebP.');
  }
  try {
    const size = fitWithin(bitmap.width, bitmap.height, MAX_IMAGE_SIDE);
    const unchanged = size.width === bitmap.width && size.height === bitmap.height;
    if (unchanged && blob.size <= MAX_UPLOAD_BYTES && SENDABLE_TYPES.has(blob.type)) {
      return await blobToDataUrl(blob);
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process that image.');
    const draw = (width: number, height: number) => {
      canvas.width = width;
      canvas.height = height;
      // JPEG has no alpha channel, so transparent pixels need a ground.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
    };

    draw(size.width, size.height);
    let out = await canvasToBlob(canvas, 'image/png');
    if (out.size > MAX_UPLOAD_BYTES) out = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    if (out.size > MAX_UPLOAD_BYTES) {
      const smaller = fitWithin(size.width, size.height, MAX_IMAGE_SIDE / 2);
      draw(smaller.width, smaller.height);
      out = await canvasToBlob(canvas, 'image/jpeg', 0.85);
    }
    return await blobToDataUrl(out);
  } finally {
    bitmap.close();
  }
}
