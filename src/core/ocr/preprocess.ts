/**
 * Browser-side receipt image preprocessing via Canvas API.
 * Mirrors Phase 0 sharp pipeline: resize (max 1600px) -> grayscale -> contrast normalize.
 * Image never leaves the device.
 */
export async function preprocessReceiptImage(file: Blob, maxWidth = 1600): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas 2D tidak tersedia di browser ini.');
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;

  // Pass 1: luminance grayscale + find min/max for contrast stretch
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    data[i] = data[i + 1] = data[i + 2] = lum;
    if (lum < min) min = lum;
    if (lum > max) max = lum;
  }

  // Pass 2: linear contrast normalization
  const range = max - min;
  if (range > 10 && range < 255) {
    const factor = 255 / range;
    for (let i = 0; i < data.length; i += 4) {
      const norm = Math.min(255, Math.max(0, Math.round((data[i] - min) * factor)));
      data[i] = data[i + 1] = data[i + 2] = norm;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
