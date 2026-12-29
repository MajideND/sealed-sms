import { t, errorText } from './i18n.js';
import { createQrReader, readPublicKeyQr, readQrImage, stopCameraStream } from './sms-qr.js';

export function setupQrScanner({ $, report, getIdentity }) {
  let qrReader = null,
    cameraStream = null,
    cameraLoop = null,
    cameraDeadline = null,
    cameraVersion = 0,
    scanning = false;
  createQrReader()
    .then((reader) => {
      qrReader = reader;
      $('choose-contact-qr').disabled = false;
      $('scan-contact-qr').disabled = !navigator.mediaDevices?.getUserMedia;
      refreshLanguage();
    })
    .catch(() => {
      refreshLanguage();
    });
  function refreshLanguage() {
    $('qr-support').textContent = t(
      qrReader
        ? 'QR ready. Images and camera frames stay on your device. Maximum 8 MB.'
        : 'QR scanning is unavailable in this browser. Paste the public key instead.',
    );
  }
  function stopQrCamera() {
    cameraVersion++;
    scanning = false;
    clearTimeout(cameraLoop);
    clearTimeout(cameraDeadline);
    stopCameraStream(cameraStream);
    cameraStream = null;
    $('qr-camera').srcObject = null;
    $('qr-scanner').hidden = true;
    $('scan-contact-qr').disabled = !qrReader || !navigator.mediaDevices?.getUserMedia;
    $('choose-contact-qr').disabled = !qrReader;
  }
  function acceptQrKey(key) {
    if (key.id === getIdentity()?.id)
      throw new Error('That QR contains your own key. Scan the other person’s public key instead.');
    $('contact-public-key').value = key.text;
    report(
      'Key found. Review and add the contact. QR codes do not verify identity.',
      false,
      'qr-status',
    );
    $('contact-name').focus();
  }
  $('choose-contact-qr').addEventListener('click', () => {
    if (!qrReader) return;
    stopQrCamera();
    $('contact-qr-file').click();
  });
  $('contact-qr-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !qrReader) return;
    stopQrCamera();
    const version = cameraVersion;
    $('choose-contact-qr').disabled = true;
    report('Reading the QR image on your device…', false, 'qr-status');
    try {
      const key = await readQrImage(qrReader, file);
      if (version === cameraVersion && $('contact-dialog').open) acceptQrKey(key);
    } catch (error) {
      if (version === cameraVersion && $('contact-dialog').open)
        report(errorText(error), true, 'qr-status');
    } finally {
      if (version === cameraVersion) $('choose-contact-qr').disabled = !qrReader;
    }
  });
  $('scan-contact-qr').addEventListener('click', async () => {
    if (!qrReader || scanning || !navigator.mediaDevices?.getUserMedia) return;
    stopQrCamera();
    scanning = true;
    const version = cameraVersion;
    $('scan-contact-qr').disabled = true;
    $('choose-contact-qr').disabled = true;
    $('qr-scanner').hidden = false;
    report('Allow camera access to scan. Stop at any time.', false, 'qr-status');
    cameraDeadline = setTimeout(() => {
      if (version !== cameraVersion) return;
      stopQrCamera();
      report('Camera stopped after 30 seconds. Try again or choose an image.', false, 'qr-status');
    }, 30000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
      });
      if (version !== cameraVersion || !$('contact-dialog').open) {
        stopCameraStream(stream);
        return;
      }
      cameraStream = stream;
      $('qr-camera').srcObject = stream;
      await $('qr-camera').play();
      if (version !== cameraVersion) return;
      report('Keep the entire public-key QR inside the frame.', false, 'qr-status');
      const frame = async () => {
        if (version !== cameraVersion || !$('contact-dialog').open) return;
        if ($('qr-camera').readyState >= 2) {
          try {
            const key = await readPublicKeyQr(qrReader, $('qr-camera'));
            if (version === cameraVersion && $('contact-dialog').open) {
              acceptQrKey(key);
              stopQrCamera();
              return;
            }
          } catch (error) {
            if (version === cameraVersion) report(errorText(error), false, 'qr-status');
          }
        }
        if (version === cameraVersion) cameraLoop = setTimeout(frame, 300);
      };
      frame();
    } catch (error) {
      if (version !== cameraVersion) return;
      stopQrCamera();
      report(
        error.name === 'NotAllowedError'
          ? 'Camera access denied. Choose an image or paste the key.'
          : 'Camera unavailable. Choose an image or paste the key.',
        true,
        'qr-status',
      );
    }
  });
  $('stop-qr-camera').addEventListener('click', () => {
    stopQrCamera();
    report('Camera stopped.', false, 'qr-status');
  });
  $('contact-dialog').addEventListener('close', stopQrCamera);
  $('contact-dialog').addEventListener('cancel', stopQrCamera);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && scanning) {
      stopQrCamera();
      report('Camera stopped while this tab was hidden.', false, 'qr-status');
    }
  });
  window.addEventListener('pagehide', stopQrCamera);
  return { stop: stopQrCamera, refreshLanguage };
}
