export interface ShrunkPhoto {
  /** A JPEG, with none of what the camera noted in the photo, such as where it was taken. */
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Shrinks a photo from the camera or library, to at most `longestSide` px; null if the browser
 * can't read it (an iPhone's HEIC, say, anywhere but in Safari).
 */
export async function shrinkPhoto(
  file: Blob,
  longestSide: number,
  quality: number,
): Promise<ShrunkPhoto | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  // Not a <canvas>: Chrome's toBlob() waits for the page to be idle, which can take several
  // seconds while anything is animating
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (context) {
    // A JPEG has no see-through parts: they'd come out black
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
  }
  bitmap.close();
  try {
    return { blob: await canvas.convertToBlob({ type: 'image/jpeg', quality }), width, height };
  } catch {
    return null;
  }
}
