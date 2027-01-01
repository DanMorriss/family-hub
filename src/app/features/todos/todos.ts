import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { Family } from '../../core/family';
import { Todo } from '../../core/models';
import { StorageService } from '../../core/storage.service';
import { TodoCategories } from '../../core/todo-categories';
import {
  NO_FILTERS,
  TodoFilters as Filters,
  TodoSection,
  UNASSIGNED,
  UNCATEGORISED,
  groupTodos,
  isFiltering,
} from '../../core/todo-groups';
import { TodoStore } from '../../core/todo-store';
import { CategoryManager } from '../../shared/category-manager';
import { Flip } from '../../shared/flip';
import { Icon } from '../../shared/icon';
import { Reorder, ReorderEvent } from '../../shared/reorder';
import { SearchBox } from '../../shared/search-box';
import { Sheet } from '../../shared/sheet';
import { focusPageHeading, returnFocus } from '../../shared/focus-heading';
import { UndoService, focusUndo } from '../../shared/undo';
import { TodoFilters } from './todo-filters';
import { TodoRow } from './todo-row';
import { TodoSheet, TodoSheetTarget } from './todo-sheet';
import { liveMessage } from '../../shared/live-message';
import { Tooltip } from '../../shared/tooltip';

/**
 * The household's todos, in their categories, important ones first in each. Anyone can add
 * one, give it to someone in the family, tick it off, and drag it into place.
 */
@Component({
  selector: 'app-todos',
  imports: [
    Tooltip,
    Icon,
    CategoryManager,
    Reorder,
    SearchBox,
    Sheet,
    TodoFilters,
    TodoRow,
    TodoSheet,
  ],
  templateUrl: './todos.html',
  styleUrl: './todos.css',
})
export class Todos {
  protected readonly store = inject(TodoStore);
  protected readonly family = inject(Family);
  protected readonly categories = inject(TodoCategories).categories;
  private readonly undo = inject(UndoService);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly flip = new Flip();

  private readonly storage = inject(StorageService);
  /** Each person filters for themselves, so it's kept on this device. */
  private readonly savedFilters = this.storage.persisted('todo-filters', NO_FILTERS);
  /** The categories collapsed on this device, by id. */
  private readonly collapsedIds = this.storage.persisted<string[]>('todo-collapsed', []);
  protected readonly collapsed = computed(() => new Set(this.collapsedIds.value()));
  /** The people and categories there are to filter by. */
  private readonly choices = computed(() => ({
    who: new Set([...this.family.people().map((p) => p.id), '', UNASSIGNED]),
    category: new Set([...this.categories().map((c) => c.id), '', UNCATEGORISED]),
  }));
  /**
   * What the page shows. A person or category filtered by that has gone (from here, or another
   * phone) stops being filtered by.
   */
  protected readonly filters = linkedSignal<{ who: Set<string>; category: Set<string> }, Filters>({
    source: this.choices,
    computation: (choices, previous) => {
      const f = previous?.value ?? { ...NO_FILTERS, ...this.savedFilters.value() };
      const who = choices.who.has(f.who) ? f.who : '';
      const category = choices.category.has(f.category) ? f.category : '';
      return who === f.who && category === f.category ? f : { ...f, who, category };
    },
  });

  protected readonly sections = computed(() =>
    groupTodos(this.store.todos(), this.categories(), this.filters()),
  );
  protected readonly filtering = computed(() => isFiltering(this.filters()));
  protected readonly openCount = computed(() => this.store.todos().filter((t) => !t.done).length);
  protected readonly doneCount = computed(() => this.store.todos().length - this.openCount());
  protected readonly hiddenDone = computed(() => (this.filters().showDone ? 0 : this.doneCount()));

  protected readonly sheetTarget = signal<TodoSheetTarget>(null);
  protected readonly categoriesOpen = signal(false);
  private readonly live = liveMessage();
  protected readonly spoken = this.live.text;

  constructor() {
    effect(() => this.savedFilters.set(this.filters()));
  }

  protected search(search: string): void {
    this.filters.update((f) => ({ ...f, search }));
  }

  protected clearFilters(): void {
    this.filters.update((f) => ({ ...NO_FILTERS, showDone: f.showDone }));
  }

  /** Collapses a category to its heading, or opens it again. */
  protected toggleSection(id: string): void {
    this.collapsedIds.update((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
  }

  /** Deletes every ticked-off todo, with Undo; the button goes, so focus moves to Undo. */
  protected deleteCompleted(): void {
    const removed = this.store.removeDone();
    if (!removed.length) return;
    const count = removed.length;
    this.undo.show(
      {
        message: `Deleted ${count} completed ${count === 1 ? 'task' : 'tasks'}.`,
        undo: () => this.store.restore(...removed),
      },
      false,
    );
    this.afterRender(() => focusUndo(this.doc) || focusPageHeading(this.doc));
  }

  protected openNew(categoryId: string | null = null): void {
    this.sheetTarget.set({ newIn: categoryId === UNCATEGORISED ? null : categoryId });
  }

  protected added(todo: Todo): void {
    const section = this.sections().find((s) => s.id === (todo.categoryId ?? UNCATEGORISED));
    this.live.say(`Added ${todo.title}${section ? ` to ${section.name}` : ''}.`);
  }

  protected deleted(todo: Todo): void {
    this.store.remove(todo.id);
    this.undo.show(
      { message: `Deleted ${todo.title}.`, undo: () => this.store.restore(todo) },
      false,
    );
    this.afterRender(() => focusUndo(this.doc));
  }

  /**
   * The sheet has closed. Focus goes back to the todo it was open on, which a change of
   * category or importance may have moved, unless something else (Undo, after deleting it)
   * has it already.
   */
  protected sheetClosed(): void {
    const target = this.sheetTarget();
    this.sheetTarget.set(null);
    if (!target || !('id' in target)) return;
    this.afterRender(() => returnFocus(this.doc, `open-${target.id}`));
  }

  /** Drops a todo in its new place among those shown with it. */
  protected move(shown: Todo[], event: ReorderEvent): void {
    this.store.move(shown, event.id, event.to);
    const title = shown.find((t) => t.id === event.id)?.title ?? '';
    this.live.say(`${title} moved to ${event.to + 1} of ${event.count}.`);
  }

  /**
   * Ticks it off or back on. It glides to its new place; if it's now hidden (done todos aren't
   * shown), focus moves to the next todo, and Undo is offered.
   */
  protected toggle(todo: Todo, section: TodoSection, list: Todo[]): void {
    const done = !todo.done;
    const index = list.findIndex((t) => t.id === todo.id);
    const neighbour = list[index + 1] ?? list[index - 1];
    this.flip.first(this.host.querySelectorAll<HTMLElement>('.todo-list > li'));
    this.store.setDone(todo.id, done);
    this.afterRender(() => {
      this.flip.play();
      const own = this.doc.getElementById(`done-${todo.id}`);
      if (own) {
        own.focus({ preventScroll: true });
        this.live.say(done ? `${todo.title} moved to Completed.` : `${todo.title} is to do again.`);
        return;
      }
      // The next todo, or the category's heading; filtered, the whole category may have gone
      const next =
        (neighbour && this.doc.getElementById(`done-${neighbour.id}`)) ??
        this.doc.getElementById(`cat-${section.id}`);
      if (next) next.focus();
      else focusPageHeading(this.doc);
    });
    if (done && !this.filters().showDone) {
      this.undo.show(
        { message: `Done: ${todo.title}.`, undo: () => this.store.setDone(todo.id, false) },
        false,
      );
    }
  }

  protected assignee(todo: Todo): string | undefined {
    return this.family.name(todo.assigneeId);
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
