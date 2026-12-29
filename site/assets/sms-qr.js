import { parsePublicKey } from './sms-crypto.js';

export const NATIVE_QR_UNAVAILABLE = 'This browser has no native QR reader. Scan with your phone’s camera app, then paste the public key below.';
export async function createQrReader(Detector = globalThis.BarcodeDetector) {
    if (typeof Detector !== 'function') throw new Error(NATIVE_QR_UNAVAILABLE);
    try {
        if (typeof Detector.getSupportedFormats === 'function' && !(await Detector.getSupportedFormats()).includes('qr_code')) throw new Error();
        return new Detector({ formats: ['qr_code'] });
    } catch { throw new Error(NATIVE_QR_UNAVAILABLE); }
}
export async function readPublicKeyQr(reader, source) {
    const codes = await reader.detect(source), keys = new Map();
    for (const code of codes.slice(0, 10)) {
        try { const key = await parsePublicKey(code.rawValue); keys.set(key.id, key); } catch {}
    }
    if (keys.size > 1) throw new Error('More than one public-key QR was found. Show or crop to just one contact’s code.');
    if (!keys.size) throw new Error(codes.length ? 'This QR does not contain a supported MJP1 public key. Links and other QR contents are not opened.' : 'No public-key QR found. Try a clear image with the entire code visible.');
    return keys.values().next().value;
}
export async function readQrImage(reader, file, createBitmap = globalThis.createImageBitmap) {
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP QR image.');
    if (file.size > 8 * 1024 * 1024) throw new Error('Choose a QR image smaller than 8 MB.');
    if (typeof createBitmap !== 'function') throw new Error('This browser cannot read QR image files. Try the camera or paste the public key.');
    let bitmap;
    try {
        bitmap = await createBitmap(file);
        if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 20000000) throw new Error('Use an image below 20 megapixels. A cropped QR screenshot works well.');
        return await readPublicKeyQr(reader, bitmap);
    } finally { bitmap?.close(); }
}
export function stopCameraStream(stream) { stream?.getTracks().forEach(track => track.stop()); }
