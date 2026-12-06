import { Service, inject } from '@angular/core';
import { LocalRecords } from './local-records';
import { DayNote } from './models';

/** The longest a day's note can be: a line or two, not a diary. */
export const NOTE_MAX_LENGTH = 200;

/** A note per day on the plan ("Eating out", "Mum's here"), one record each, its id the date. */
@Service()
export class DayNotes {
  private readonly records = inject(LocalRecords).collection<DayNote>('note');

  note(date: string): string {
    return this.records.get(date)?.text ?? '';
  }

  /** Saves a day's note; an empty one removes it. */
  set(date: string, text: string): void {
    const trimmed = text.trim().slice(0, NOTE_MAX_LENGTH);
    if (trimmed === this.note(date)) return;
    if (trimmed) this.records.put(date, { date, text: trimmed });
    else this.records.remove(date);
  }
}
