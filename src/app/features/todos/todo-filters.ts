import { Component, computed, input, model } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { Person, TodoCategory } from '../../core/models';
import {
  NO_FILTERS,
  TodoFilters as Filters,
  UNASSIGNED,
  UNCATEGORISED,
  isFiltering,
} from '../../core/todo-groups';

/** Narrows the Todos page: search, who it's for, category, important only, and done ones. */
@Component({
  selector: 'app-todo-filters',
  imports: [FormField],
  template: `
    <form
      class="todo-filters"
      role="search"
      aria-label="Filter todos"
      (submit)="$event.preventDefault()"
    >
      <div class="field search">
        <label for="todo-search">Search</label>
        <input id="todo-search" type="search" autocomplete="off" [formField]="f.search" />
      </div>
      <div class="field">
        <label for="todo-who">For</label>
        <select id="todo-who" [formField]="f.who">
          <option value="">Everyone</option>
          <option [value]="unassigned">Not assigned</option>
          @for (person of people(); track person.id) {
            <option [value]="person.id">{{ person.name }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="todo-category-filter">Category</label>
        <select id="todo-category-filter" [formField]="f.category">
          <option value="">All categories</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.id">{{ c.name }}</option>
          }
          <option [value]="uncategorised">Uncategorised</option>
        </select>
      </div>
      <div class="toggles">
        <label>
          <input type="checkbox" [formField]="f.importantOnly" />
          Important only
        </label>
        <label>
          <input type="checkbox" [formField]="f.showDone" />
          Show completed
        </label>
        @if (filtering()) {
          <button type="button" class="link-button" (click)="clear()">Clear filters</button>
        }
      </div>
    </form>
  `,
  styles: `
    .todo-filters {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 0 1rem;
      margin-bottom: 1rem;
    }

    .field {
      margin-bottom: 0.75rem;
    }

    .search {
      flex: 1 1 14rem;
    }

    .toggles {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 1rem;
      margin-bottom: 0.75rem;
      min-height: 2.5rem;
    }

    .toggles label {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 2.75rem;
      font-weight: 500;
    }

    .toggles input {
      width: 1.2rem;
      height: 1.2rem;
      min-height: 0;
      margin: 0;
      accent-color: var(--primary);
    }

    @media (max-width: 639.98px) {
      .field:not(.search) {
        flex: 1 1 8rem;
      }

      select {
        width: 100%;
      }
    }
  `,
})
export class TodoFilters {
  readonly filters = model.required<Filters>();
  readonly people = input.required<readonly Person[]>();
  readonly categories = input.required<readonly TodoCategory[]>();

  protected readonly unassigned = UNASSIGNED;
  protected readonly uncategorised = UNCATEGORISED;
  protected readonly f = form(this.filters);
  protected readonly filtering = computed(() => isFiltering(this.filters()));

  /** Back to everything; whether done todos show is kept. */
  protected clear(): void {
    this.filters.update((f) => ({ ...NO_FILTERS, showDone: f.showDone }));
  }
}
