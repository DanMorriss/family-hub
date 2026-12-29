import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { Picture } from '../core/models';
import { PictureStore } from '../core/picture-store';
import { focusAfterRender } from './focus-heading';
import { PictureView } from './picture-view';
import { ShrunkPhoto, shrinkPhoto } from './shrink-photo';

/** A picture just chosen, not kept anywhere until the form it's in is saved. */
type NewPicture = ShrunkPhoto;
/** What a form has for its picture: the one it came with, a new one, or none. */
export type PictureChoice = Picture | NewPicture | null;

const LONGEST_SIDE = 1200;
/** The household's store takes no more than this (supabase/schema.sql). */
const MAX_BYTES = 1024 * 1024;

const isNew = (choice: PictureChoice): choice is NewPicture => !!choice && 'blob' in choice;

async function preparePicture(file: Blob): Promise<NewPicture | null> {
  // About 200 kB at first; only something very busy needs the next
  for (const quality of [0.8, 0.5]) {
    const picture = await shrinkPhoto(file, LONGEST_SIDE, quality);
    if (!picture || picture.blob.size <= MAX_BYTES) return picture;
  }
  return null;
}

/**
 * A form's picture: add one (a phone offers its camera or library), see it, change it or take it
 * away. The form calls save() as it's saved, for what to put in the record.
 */
@Component({
  selector: 'app-picture-field',
  imports: [PictureView],
  template: `
    <div class="field" role="group" aria-labelledby="picture-label">
      <p id="picture-label" class="label">Picture <span class="muted">(optional)</span></p>
      @if (choice()) {
        @if (saved(); as picture) {
          <app-picture class="preview" [picture]="picture" alt="The picture chosen" />
        } @else if (preview()) {
          <img class="preview" [src]="preview()" alt="The picture chosen" />
        }
      }
      <div class="actions">
        <input
          id="picture-file"
          class="visually-hidden file-input"
          type="file"
          accept="image/*"
          [attr.aria-describedby]="problem() ? 'picture-error' : null"
          (change)="choose($event)"
        />
        <label for="picture-file" class="button">{{
          preparing() ? 'Opening the picture…' : choice() ? 'Change picture' : 'Add a picture'
        }}</label>
        @if (choice()) {
          <button type="button" class="button" (click)="remove()">Remove picture</button>
        }
      </div>
      @if (problem()) {
        <p id="picture-error" class="error" role="alert">{{ problem() }}</p>
      }
      <p class="visually-hidden" aria-live="polite">{{ announcement() }}</p>
    </div>
  `,
  styles: `
    .label {
      margin: 0;
      font-weight: 600;
      font-size: 0.9rem;
    }

    .label .muted {
      font-weight: 400;
    }

    .preview {
      width: 8rem;
      height: 6rem;
      object-fit: cover;
      border-radius: var(--radius-control);
      margin: 0.25rem 0;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
})
export class PictureField {
  readonly choice = model.required<PictureChoice>();
  /** Starts again when this changes, for a sheet closing or opening: a save waiting is off. */
  readonly opening = input<unknown>();

  private readonly store = inject(PictureStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly focusFirst = focusAfterRender();
  protected readonly saved = computed(() => {
    const choice = this.choice();
    return isNew(choice) ? null : choice;
  });
  protected readonly preview = signal('');
  protected readonly preparing = signal(false);
  protected readonly problem = signal('');
  protected readonly announcement = signal('');
  /** The file being opened. Another chosen meanwhile, or taking it away, takes its place. */
  private opened: Promise<void> | null = null;
  /** Goes up as the form is closed, opened again or left. */
  private turn = 0;

  constructor() {
    effect((onCleanup) => {
      const choice = this.choice();
      const url = isNew(choice) ? URL.createObjectURL(choice.blob) : '';
      this.preview.set(url);
      if (url) onCleanup(() => URL.revokeObjectURL(url));
    });
    effect(() => {
      this.opening();
      this.turn++;
      untracked(() => this.stop());
    });
    inject(DestroyRef).onDestroy(() => this.turn++);
  }

  /**
   * Keeps a new picture on this device; gives the one the record should have, or undefined if
   * the form shouldn't be saved: there's a problem, now showing and focused, or it has been
   * closed meanwhile.
   */
  async save(): Promise<Picture | null | undefined> {
    // Saved while it's still being opened. One that turns out not to open stops this save, but
    // not the next, which goes without it.
    const turn = this.turn;
    if (this.opened) {
      await this.opened;
      if (this.problem() || turn !== this.turn) return undefined;
    }
    const choice = this.choice();
    if (!isNew(choice)) return choice;
    const id = await this.store.add(choice.blob);
    if (turn !== this.turn) return undefined;
    if (!id) {
      this.fail("Couldn't keep the picture: this device may be full. Remove it to save without.");
      return undefined;
    }
    return { id, width: choice.width, height: choice.height };
  }

  protected choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.stop();
    this.preparing.set(true);
    this.announcement.set('Opening the picture…');
    const opened: Promise<void> = preparePicture(file).then((picture) => {
      if (this.opened !== opened) return;
      this.stop();
      if (picture) {
        this.choice.set(picture);
        this.announcement.set('Picture added.');
      } else {
        this.fail("Couldn't open that picture. Try a JPEG or PNG.");
      }
    });
    this.opened = opened;
  }

  protected remove(): void {
    this.stop();
    this.choice.set(null);
    this.announcement.set('Picture removed.');
    this.focusInput();
  }

  private stop(): void {
    this.opened = null;
    this.preparing.set(false);
    this.problem.set('');
    this.announcement.set('');
  }

  private fail(problem: string): void {
    this.problem.set(problem);
    this.focusInput();
  }

  /** Once what's changed is showing, so the field is announced with any problem. */
  private focusInput(): void {
    this.focusFirst(this.host, '#picture-file');
  }
}
