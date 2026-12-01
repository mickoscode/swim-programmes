// Draws the two app icons from a picture: square, on white, with everything that shows inside the middle circle (80% of
// the width), which no phone's icon shape cuts into. Empty or white margins around the picture are ignored.
import { toBase64 } from './image-shrink.js';

const SIZES = { small: { size: 192, max: 80 * 1024 }, large: { size: 512, max: 360 * 1024 } };

function canvasOf(width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })];
}

// -> the centre of what shows, and how far from it the furthest part reaches.
function subject(bitmap) {
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const [width, height] = [bitmap.width, bitmap.height].map((n) => Math.max(1, Math.round(n * scale)));
  const [, g] = canvasOf(width, height);
  g.drawImage(bitmap, 0, 0, width, height);
  const { data } = g.getImageData(0, 0, width, height);
  const shows = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 16 && Math.min(data[i], data[i + 1], data[i + 2]) < 245) shows.push([x + 0.5, y + 0.5]);
    }
  }
  if (!shows.length) throw new Error('nothing to show');
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (const [x, y] of shows) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
  const radius = shows.reduce((far, [x, y]) => Math.max(far, Math.hypot(x - cx, y - cy)), 1);
  return { cx: cx / scale, cy: cy / scale, radius: radius / scale };
}

async function draw(bitmap, { cx, cy, radius }, { size, max }) {
  const [canvas, g] = canvasOf(size, size);
  const scale = (0.4 * size) / radius;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, size / 2 - cx * scale, size / 2 - cy * scale, bitmap.width * scale, bitmap.height * scale);
  // A detailed picture is given fewer shades until the file is small enough.
  for (const step of [1, 8, 16, 32, 64]) {
    if (step > 1) {
      const image = g.getImageData(0, 0, size, size);
      for (let i = 0; i < image.data.length; i++) image.data[i] = Math.min(255, Math.round(image.data[i] / step) * step);
      g.putImageData(image, 0, 0);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob && blob.size <= max) return toBase64(blob);
  }
  throw new Error('too large');
}

// source: a chosen file, or any picture as a Blob. -> { small, large } as base64 PNG.
export async function appIcons(source) {
  const bitmap = await createImageBitmap(source);
  const found = subject(bitmap);
  return { small: await draw(bitmap, found, SIZES.small), large: await draw(bitmap, found, SIZES.large) };
}
