import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormField, form, required, submit } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { formatQuantity } from '../../core/ingredient-utils';
import { MealPlanStore } from '../../core/meal-plan-store';
import { AISLES, AISLE_LABELS, Aisle } from '../../core/models';
import { ShoppingListService } from '../../core/shopping-list.service';
import { QuantityPipe } from '../../shared/quantity.pipe';
import { WeekNav } from '../../shared/week-nav';

@Component({
  selector: 'app-shopping-list',
  imports: [DatePipe, FormField, RouterLink, QuantityPipe, WeekNav],
  templateUrl: './shopping-list.html',
  styleUrl: './shopping-list.css',
})
export class ShoppingList {
  protected readonly plan = inject(MealPlanStore);
  protected readonly list = inject(ShoppingListService);
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;
  protected readonly status = signal('');

  protected readonly extraModel = signal<{ name: string; aisle: Aisle }>({
    name: '',
    aisle: 'other',
  });
  protected readonly extra = form(this.extraModel, (p) =>
    required(p.name, { message: 'Enter an item to add.' }),
  );

  protected async addExtra(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.extra, async () => {
      const { name, aisle } = this.extraModel();
      this.list.addManual(name, aisle);
      this.extraModel.set({ name: '', aisle });
      this.extra().reset();
      this.status.set(`Added ${name.trim()}.`);
      return undefined;
    });
  }

  protected async copy(): Promise<void> {
    const text = this.list
      .groups()
      .map((g) => {
        const lines = g.items
          .filter((i) => !i.checked)
          .map(
            (i) =>
              `- ${i.name}${i.quantity !== null ? ` (${formatQuantity(i.quantity, i.unit)})` : ''}`,
          );
        return lines.length ? `${g.label}\n${lines.join('\n')}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      this.status.set('Copied the items still to buy.');
    } catch {
      this.status.set("Couldn't copy. Your browser may have blocked clipboard access.");
    }
  }

  protected print(): void {
    window.print();
  }
}
