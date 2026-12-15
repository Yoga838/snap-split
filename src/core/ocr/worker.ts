import { createWorker, type Worker } from 'tesseract.js';
import { preprocessReceiptImage } from './preprocess';
import { parseReceiptText, type ParsedReceipt } from './parser';

export interface OcrSession {
  run: (file: Blob, onProgress?: (pct: number) => void) => Promise<ParsedReceipt>;
  cancel: () => Promise<void>;
}

/**
 * Creates a cancellable browser-only Tesseract.js OCR session (`ind`).
 * Always call `cancel()` on user abort or component unmount.
 */
export function createOcrSession(): OcrSession {
  let worker: Worker | null = null;
  let cancelled = false;

  async function cancel() {
    cancelled = true;
    if (worker) {
      const w = worker;
      worker = null;
      await w.terminate().catch(() => {});
    }
  }

  async function run(file: Blob, onProgress?: (pct: number) => void): Promise<ParsedReceipt> {
    cancelled = false;
    onProgress?.(5);
    const canvas = await preprocessReceiptImage(file);
    if (cancelled) throw new Error('Scan dibatalkan.');

    onProgress?.(15);
    worker = await createWorker('ind', 1, {
      logger: (m) => {
        if (cancelled) return;
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress?.(Math.min(95, 20 + Math.round(m.progress * 75)));
        }
      },
    });

    if (cancelled) {
      await cancel();
      throw new Error('Scan dibatalkan.');
    }

    try {
      const { data } = await worker.recognize(canvas);
      if (cancelled) throw new Error('Scan dibatalkan.');
      onProgress?.(100);
      return parseReceiptText(data.text ?? '');
    } finally {
      await cancel();
    }
  }

  return { run, cancel };
}
