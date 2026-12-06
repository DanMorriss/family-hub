/** A photo made small enough to send: at most 1600 px on its longest side, as a JPEG. */
export interface PreparedPhoto {
  mediaType: 'image/jpeg';
  /** Base64, without the data: prefix. */
  data: string;
}

const LONGEST_SIDE = 1600;

/** Shrinks a photo from the camera or library before it's sent; null if it can't be read. */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  // Not a <canvas>: Chrome's toBlob() waits for the page to be idle, which can take several
  // seconds while anything is animating
  const canvas = new OffscreenCanvas(
    Math.round(bitmap.width * scale),
    Math.round(bitmap.height * scale),
  );
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let blob: Blob;
  try {
    blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  } catch {
    return null;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { mediaType: 'image/jpeg', data: btoa(binary) };
}
