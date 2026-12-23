export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export function decodeImageDataUrl(value) {
  if (typeof value !== 'string') return null;
  const match = IMAGE_DATA_URL.exec(value);
  if (!match || match[2].length % 4 !== 0) return null;

  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;

  const mimeType = match[1] === 'jpg' ? 'image/jpeg' : `image/${match[1]}`;
  return { bytes: new Uint8Array(bytes), mimeType };
}
