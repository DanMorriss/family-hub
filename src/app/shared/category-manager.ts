import { Component, inject } from '@angular/core';
import { TodoCategories } from '../core/todo-categories';
import { NameList, Named } from './name-list';
import { UndoService } from './undo';

/** Adds, renames, removes and orders todo categories: in Settings, and from the Todos page. */
@Component({
  selector: 'app-category-manager',
  imports: [NameList],
  template: `
    <app-name-list
      noun="Category"
      addLabel="New category"
      emptyText="No categories yet. Todos without one go in Uncategorised."
      [items]="store.categories()"
      [reorderable]="true"
      (added)="store.add($event)"
      (renamed)="store.rename($event.id, $event.name)"
      (removed)="remove($event)"
      (moved)="store.move($event.id, $event.to)"
    />
  `,
})
export class CategoryManager {
  protected readonly store = inject(TodoCategories);
  private readonly undo = inject(UndoService);

  /** Its todos move to Uncategorised; Undo puts them back. */
  protected remove(item: Named): void {
    const removed = this.store.remove(item.id);
    if (!removed) return;
    const count = removed.todoIds.length;
    const moved = count
      ? ` Its ${count} ${count === 1 ? 'todo is' : 'todos are'} uncategorised.`
      : '';
    this.undo.show(
      { message: `Removed ${item.name}.${moved}`, undo: () => this.store.restore(removed) },
      false,
    );
  }
}
