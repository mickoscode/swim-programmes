// Makes a chosen picture small enough to upload: at most 512 pixels, keeping transparency. -> base64 text.
const MAX_BYTES = 300 * 1024;

export async function toBase64(blob) {
  let binary = '';
  for (const b of new Uint8Array(await blob.arrayBuffer())) binary += String.fromCharCode(b);
  return btoa(binary);
}

export async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  for (const size of [512, 384, 256]) {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const type of ['image/png', 'image/webp']) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
      if (blob && blob.size <= MAX_BYTES) return toBase64(blob);
    }
  }
  throw new Error('too large');
}
