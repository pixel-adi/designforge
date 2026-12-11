/**
 * Lazy HEIC/HEIF to JPEG conversion helper.
 * Dynamically imports `heic2any` only when needed so the main bundle stays lean.
 */

export function isHeicFile(nameOrUrl: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('heic') || mime.includes('heif')) {
    return true;
  }
  const cleanUrl = (nameOrUrl || '').split('?')[0].split('#')[0].toLowerCase();
  return cleanUrl.endsWith('.heic') || cleanUrl.endsWith('.heif');
}

export async function convertHeicBlobToJpeg(blob: Blob, quality = 0.88): Promise<Blob> {
  const { default: heic2any } = await import('heic2any');
  const converted = await heic2any({
    blob,
    toType: 'image/jpeg',
    quality,
  });
  return Array.isArray(converted) ? converted[0] : converted;
}
