import { Pipe, PipeTransform } from '@angular/core';
import { formatQuantity } from '../core/ingredient-utils';
import { Unit } from '../core/models';

@Pipe({ name: 'quantity' })
export class QuantityPipe implements PipeTransform {
  transform(quantity: number | null, unit: Unit | null): string {
    return formatQuantity(quantity, unit);
  }
}
