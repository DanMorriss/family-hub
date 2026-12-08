import { Service, computed, inject } from '@angular/core';
import { LocalRecords } from './local-records';
import { NAME_MAX_LENGTH, TodoCategory } from './models';
import { byRank, moveTo, nextRank } from './rank';
import { TodoStore } from './todo-store';

/** A category just deleted, and the todos that were in it, to put back. */
export interface RemovedCategory {
  category: TodoCategory;
  todoIds: string[];
}

/** The categories todos are sorted into, in the order the household puts them. */
@Service()
export class TodoCategories {
  private readonly records = inject(LocalRecords).collection<TodoCategory>('category');
  private readonly todos = inject(TodoStore);

  readonly categories = computed(() => [...this.records.items()].sort(byRank));

  add(name: string): TodoCategory | undefined {
    const trimmed = name.trim().slice(0, NAME_MAX_LENGTH);
    if (!trimmed) return undefined;
    const category = { id: crypto.randomUUID(), name: trimmed, rank: nextRank(this.categories()) };
    this.records.put(category.id, category);
    return category;
  }

  rename(id: string, name: string): void {
    const category = this.records.get(id);
    const trimmed = name.trim().slice(0, NAME_MAX_LENGTH);
    if (!category || !trimmed || trimmed === category.name) return;
    this.records.put(id, { ...category, name: trimmed });
  }

  move(id: string, to: number): void {
    this.records.apply(
      moveTo(this.categories(), id, to).flatMap(({ id: changed, rank }) => {
        const category = this.records.get(changed);
        return category ? [{ id: changed, data: { ...category, rank } }] : [];
      }),
    );
  }

  /** Deletes it; its todos move to Uncategorised. */
  remove(id: string): RemovedCategory | undefined {
    const category = this.records.get(id);
    if (!category) return undefined;
    const todoIds = this.todos
      .todos()
      .filter((t) => t.categoryId === id)
      .map((t) => t.id);
    this.todos.reassign(todoIds, { categoryId: null });
    this.records.remove(id);
    return { category, todoIds };
  }

  restore({ category, todoIds }: RemovedCategory): void {
    this.records.put(category.id, category);
    this.todos.reassign(todoIds, { categoryId: category.id });
  }
}
