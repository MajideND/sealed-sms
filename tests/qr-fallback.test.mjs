import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity } from '../site/assets/sms-crypto.js';
import { QrCode } from '../site/assets/qrcodegen-1.8.0.js';
import { createQrReader, readPublicKeyQr, readQrImage } from '../site/assets/sms-qr.js';

function pixels(text) {
  const qr = QrCode.encodeText(text, QrCode.Ecc.MEDIUM),
    scale = 5,
    border = 4;
  const width = (qr.size + border * 2) * scale,
    data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      if (!qr.getModule(Math.floor(x / scale) - border, Math.floor(y / scale) - border)) continue;
      const offset = (y * width + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = 0;
    }
  return { data, width, height: width };
}

test('a real QR image decodes when native BarcodeDetector is absent or detect throws', async () => {
  const identity = await generateIdentity(),
    image = pixels(identity.publicKeyText);
  let calls = 0;
  class FailingDetector {
    async detect() {
      calls++;
      throw new DOMException('Failed to execute detect', 'NotSupportedError');
    }
  }
  for (const Detector of [
    undefined,
    FailingDetector,
    class {
      static async getSupportedFormats() {
        return [];
      }
    },
  ]) {
    const reader = await createQrReader(Detector, () => image);
    assert.equal((await readPublicKeyQr(reader, {})).text, identity.publicKeyText);
    assert.equal((await readPublicKeyQr(reader, {})).text, identity.publicKeyText);
  }
  assert.equal(calls, 1, 'Broken native detector should not be retried on each frame');
  const reader = await createQrReader(FailingDetector, () => image);
  let closed = false;
  const result = await readQrImage(reader, { type: 'image/png', size: 100 }, async () => ({
    ...image,
    close() {
      closed = true;
    },
  }));
  assert.equal(result.id, identity.id);
  assert.ok(closed);
});

test('offline decoder does not accept a URL QR as a contact', async () => {
  const reader = await createQrReader(undefined, () => pixels('https://example.invalid/'));
  await assert.rejects(readPublicKeyQr(reader, {}), /does not contain/);
});
