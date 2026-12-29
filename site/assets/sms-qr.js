import { parsePublicKey } from './sms-crypto.js';
import jsQR from './vendor/jsqr/index.js';

export const NATIVE_QR_UNAVAILABLE =
  'This browser has no native QR reader. Scan with your phone’s camera app, then paste the public key below.';
const MAX_EDGE = 1600;

export function decodeQrPixels(image) {
  const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
  return code ? [{ rawValue: code.data }] : [];
}

function pixelsFromSource(source) {
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height) return null;
  const ratio = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export async function createQrReader(
  Detector = globalThis.BarcodeDetector,
  getPixels = pixelsFromSource,
) {
  let native = null;
  try {
    if (
      typeof Detector === 'function' &&
      (typeof Detector.getSupportedFormats !== 'function' ||
        (await Detector.getSupportedFormats()).includes('qr_code'))
    ) {
      native = new Detector({ formats: ['qr_code'] });
    }
  } catch {
    /* The locally bundled decoder also works without native support. */
  }
  return {
    async detect(source) {
      if (native) {
        try {
          const codes = await native.detect(source);
          if (codes.length) return codes;
        } catch {
          native = null;
        }
      }
      const image = getPixels(source);
      return image ? decodeQrPixels(image) : [];
    },
  };
}

export async function readPublicKeyQr(reader, source) {
  const codes = await reader.detect(source),
    keys = new Map();
  for (const code of codes.slice(0, 10)) {
    try {
      const key = await parsePublicKey(code.rawValue);
      keys.set(key.id, key);
    } catch {}
  }
  if (keys.size > 1)
    throw new Error(
      'More than one public-key QR was found. Show or crop to just one contact’s code.',
    );
  if (!keys.size)
    throw new Error(
      codes.length
        ? 'This QR does not contain a supported MJP1 public key. Links and other QR contents are not opened.'
        : 'No public-key QR found. Try a clear image with the entire code visible.',
    );
  return keys.values().next().value;
}

export async function readQrImage(reader, file, createBitmap = globalThis.createImageBitmap) {
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Choose a PNG, JPEG or WebP QR image.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Choose a QR image smaller than 8 MB.');
  let bitmap, url;
  try {
    if (typeof createBitmap === 'function') {
      try {
        bitmap = await createBitmap(file);
      } catch {
        /* Try the browser's image element decoder. */
      }
    }
    if (!bitmap) {
      url = URL.createObjectURL(file);
      bitmap = new Image();
      bitmap.src = url;
      await bitmap.decode();
    }
    const width = bitmap.naturalWidth || bitmap.width,
      height = bitmap.naturalHeight || bitmap.height;
    if (!width || !height || width * height > 20000000)
      throw new Error('Use an image below 20 megapixels. A cropped QR screenshot works well.');
    return await readPublicKeyQr(reader, bitmap);
  } finally {
    bitmap?.close?.();
    if (url) URL.revokeObjectURL(url);
  }
}
export function stopCameraStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
