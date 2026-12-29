import { Service, Signal, WritableSignal, inject, signal } from '@angular/core';
import { PictureFiles } from './picture-files';

/** Where a picture can be shown from; null if it isn't on this device, undefined until known. */
type PictureUrl = string | null | undefined;

/** The pictures on this device, to add and to show. */
@Service()
export class PictureStore {
  private readonly files = inject(PictureFiles);
  /** Those shown so far, kept so that going back to a page shows its pictures at once. */
  private readonly urls = new Map<string, WritableSignal<PictureUrl>>();

  /** The address to show a picture from. It changes if the picture arrives later. */
  url(id: string): Signal<PictureUrl> {
    let url = this.urls.get(id);
    if (!url) {
      url = signal<PictureUrl>(undefined);
      this.urls.set(id, url);
      void this.load(id, url);
    }
    return url.asReadonly();
  }

  /** Keeps a new picture; gives its id, or null if this device can't, as when it's full. */
  async add(picture: Blob): Promise<string | null> {
    const id = crypto.randomUUID();
    try {
      await this.files.put(id, picture, null);
    } catch (error) {
      console.error('Could not save a picture', error);
      return null;
    }
    this.show(id, picture);
    return id;
  }

  /** One from the household. Shown even if it can't be kept, until the app is next opened. */
  async received(id: string, picture: Blob, householdId: string): Promise<void> {
    this.show(id, picture);
    await this.files.put(id, picture, householdId).catch(() => undefined);
  }

  isShown(id: string): boolean {
    return !!this.urls.get(id)?.();
  }

  async remove(ids: readonly string[]): Promise<void> {
    await this.files.remove(ids);
    ids.forEach((id) => this.hide(id));
  }

  /** Signing out or leaving the household: its pictures leave this device with its records. */
  async clear(): Promise<void> {
    [...this.urls.keys()].forEach((id) => this.hide(id));
    await this.files
      .clear()
      .catch((error: unknown) => console.error('Could not remove the pictures', error));
  }

  private async load(id: string, url: WritableSignal<PictureUrl>): Promise<void> {
    const picture = await this.files.get(id).catch(() => null);
    // Unless it has arrived, or been cleared, meanwhile
    if (this.urls.get(id) !== url || url()) return;
    url.set(picture && URL.createObjectURL(picture));
  }

  private show(id: string, picture: Blob): void {
    const url = this.urls.get(id) ?? signal<PictureUrl>(undefined);
    this.urls.set(id, url);
    if (!url()) url.set(URL.createObjectURL(picture));
  }

  private hide(id: string): void {
    const url = this.urls.get(id);
    const shown = url?.();
    this.urls.delete(id);
    url?.set(null);
    if (shown) URL.revokeObjectURL(shown);
  }
}
