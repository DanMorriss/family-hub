import { Pipe, PipeTransform } from '@angular/core';
import { formatChange, formatPounds } from '../../core/money';

/** Pence as pounds, e.g. 8450 as £84.50; `change` adds a sign, as in +£4.20. */
@Pipe({ name: 'pounds' })
export class PoundsPipe implements PipeTransform {
  transform(pence: number, change?: 'change'): string {
    return change ? formatChange(pence) : formatPounds(pence);
  }
}
