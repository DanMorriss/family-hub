import { shrinkPhoto } from '../../shared/shrink-photo';

/** A photo made small enough to send: at most 1600 px on its longest side, as a JPEG. */
export interface PreparedPhoto {
  mediaType: 'image/jpeg';
  /** Base64, without the data: prefix. */
  data: string;
}

/** Shrinks a photo of a recipe before it's sent to be read; null if it can't be opened. */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto | null> {
  const photo = await shrinkPhoto(file, 1600, 0.85);
  if (!photo) return null;
  const bytes = new Uint8Array(await photo.blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { mediaType: 'image/jpeg', data: btoa(binary) };
}
