import { DatePipe } from '@angular/common';
import {
  Component,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, form, maxLength, submit } from '@angular/forms/signals';
import { DayNotes, NOTE_MAX_LENGTH } from '../../core/day-notes';
import { Sheet } from '../../shared/sheet';

/** Writes, changes or removes a day's note. */
@Component({
  selector: 'app-note-sheet',
  imports: [DatePipe, FormField, Sheet],
  template: `
    <dialog
      appSheet
      [sheetOpen]="!!day()"
      class="picker note-sheet"
      aria-labelledby="note-sheet-title"
      (close)="closed.emit()"
    >
      <div class="sheet-grabber" aria-hidden="true"></div>
      <form class="picker-body" (submit)="save($event)">
        <h2 id="note-sheet-title">Note for {{ shown() | date: 'EEEE d MMM' }}</h2>
        <div class="field">
          <label for="note-text">Note</label>
          <textarea
            id="note-text"
            rows="3"
            [formField]="note.text"
            aria-describedby="note-hint"
          ></textarea>
          <p id="note-hint" class="muted">For example: eating out, or use up the spinach.</p>
        </div>
        <div class="note-sheet-actions">
          @if (hadNote()) {
            <button type="button" class="button danger" (click)="remove()">Remove note</button>
          }
          <button type="button" class="button" (click)="close()">Cancel</button>
          <button type="submit" class="button primary">Save</button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .note-sheet .picker-body {
      gap: 0.75rem;
    }

    .note-sheet h2 {
      margin: 0;
    }

    .note-sheet .field {
      margin: 0;
    }

    .note-sheet textarea {
      width: 100%;
      resize: vertical;
    }

    .note-sheet .muted {
      margin: 0.25rem 0 0;
      font-size: 0.875rem;
    }

    .note-sheet-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.5rem;
    }

    .note-sheet-actions .button {
      min-height: 2.75rem;
    }

    .note-sheet-actions .danger {
      margin-right: auto;
    }
  `,
})
export class NoteSheet {
  /** The day whose note is open, or null when closed. */
  readonly day = input<string | null>(null);
  readonly closed = output<void>();

  private readonly notes = inject(DayNotes);
  private readonly sheet = viewChild.required(Sheet);

  /** The last day shown stays while the sheet moves away. */
  protected readonly shown = linkedSignal<string | null, string | null>({
    source: this.day,
    computation: (day, previous) => day ?? previous?.value ?? null,
  });
  /** The day's note as it was on opening, to edit; kept as it was while the sheet closes. */
  private readonly model = linkedSignal<string | null, { text: string }>({
    source: this.day,
    computation: (day, previous) =>
      day ? { text: untracked(() => this.notes.note(day)) } : (previous?.value ?? { text: '' }),
  });
  protected readonly hadNote = linkedSignal<string | null, boolean>({
    source: this.day,
    computation: (day, previous) =>
      day ? !!untracked(() => this.notes.note(day)) : (previous?.value ?? false),
  });
  // Also sets the field's maxlength, so it stops at the limit
  protected readonly note = form(this.model, (p) => maxLength(p.text, NOTE_MAX_LENGTH));

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const day = this.day();
    if (!day) return;
    const saved = await submit(this.note, async () => {
      this.notes.set(day, this.model().text);
      return undefined;
    });
    if (saved) this.close();
  }

  protected remove(): void {
    const day = this.day();
    if (day) this.notes.set(day, '');
    this.close();
  }

  protected close(): void {
    this.sheet().dismiss();
  }
}
