import { TestBed } from '@angular/core/testing';
import { Picture } from '../core/models';
import { PictureStore } from '../core/picture-store';

/** A photo, as from a phone's library: a plain colour, 40 × 30 unless told otherwise. */
export async function testPhoto(width = 40, height = 30, colour = '#a33'): Promise<File> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  context.fillStyle = colour;
  context.fillRect(0, 0, width, height);
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'photo.png', {
    type: 'image/png',
  });
}

/** Chooses a file in the picture field inside `root`, as the phone's picker does. */
export function choosePicture(root: ParentNode, file: File): void {
  const input = root.querySelector<HTMLInputElement>('#picture-file')!;
  const files = new DataTransfer();
  files.items.add(file);
  input.files = files.files;
  input.dispatchEvent(new Event('change'));
}

/** A picture kept on this device, to give a recipe or a place. */
export async function addTestPicture(width = 40, height = 30): Promise<Picture> {
  const id = await TestBed.inject(PictureStore).add(await testPhoto(width, height));
  return { id: id!, width, height };
}
