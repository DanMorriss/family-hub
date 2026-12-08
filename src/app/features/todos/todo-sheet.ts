import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import {
  FormField,
  applyEach,
  form,
  maxLength,
  pattern,
  required,
  schema,
  submit,
} from '@angular/forms/signals';
import { Family } from '../../core/family';
import { Todo } from '../../core/models';
import { TodoCategories } from '../../core/todo-categories';
import {
  TODO_LINKS_MAX,
  TODO_TEXT_MAX,
  TODO_TITLE_MAX,
  TodoDraft,
  TodoStore,
} from '../../core/todo-store';
import { Sheet } from '../../shared/sheet';

/** What the sheet is for: a todo to change, a new one (in a category, or none), or nothing. */
export type TodoSheetTarget = Todo | { newIn: string | null } | null;

interface LinkRow {
  url: string;
  label: string;
}

interface Draft {
  title: string;
  /** '' for none, as a <select> needs a string. */
  categoryId: string;
  assigneeId: string;
  important: boolean;
  body: string;
  notes: string;
  links: LinkRow[];
}

/** A web address, with or without https:// (added on saving). */
const WEB_ADDRESS = /^(https?:\/\/)?[^\s/.]+\.[^\s]+$/i;

const todoSchema = schema<Draft>((p) => {
  required(p.title, { message: 'Give the todo a title.' });
  maxLength(p.title, TODO_TITLE_MAX);
  maxLength(p.body, TODO_TEXT_MAX);
  maxLength(p.notes, TODO_TEXT_MAX);
  applyEach(p.links, (l) => {
    required(l.url, { message: 'Enter the web address, or remove the link.' });
    pattern(l.url, WEB_ADDRESS, { message: 'Enter a web address, like example.com/page.' });
    maxLength(l.url, 2000);
    maxLength(l.label, 100);
  });
});

/** A new row object, never a spread of another: see "Signal Forms" in CLAUDE.md. */
const linkRow = (url = '', label = ''): LinkRow => ({ url, label });

function toDraft(target: TodoSheetTarget): Draft {
  if (target && 'id' in target) {
    return {
      title: target.title,
      categoryId: target.categoryId ?? '',
      assigneeId: target.assigneeId ?? '',
      important: target.important,
      body: target.body,
      notes: target.notes,
      links: target.links.map((l) => linkRow(l.url, l.label)),
    };
  }
  const categoryId = target?.newIn ?? '';
  return {
    title: '',
    categoryId,
    assigneeId: '',
    important: false,
    body: '',
    notes: '',
    links: [],
  };
}

const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

function toTodo(draft: Draft): TodoDraft {
  return {
    title: draft.title.trim(),
    categoryId: draft.categoryId || null,
    assigneeId: draft.assigneeId || null,
    important: draft.important,
    body: draft.body.trim(),
    notes: draft.notes.trim(),
    links: draft.links.map((l) => ({ url: withScheme(l.url.trim()), label: l.label.trim() })),
  };
}

/** Adds a todo, or shows one to change or delete, with when it was added and last changed. */
@Component({
  selector: 'app-todo-sheet',
  imports: [DatePipe, FormField, Sheet],
  templateUrl: './todo-sheet.html',
  styleUrl: './todo-sheet.css',
})
export class TodoSheet {
  readonly target = input<TodoSheetTarget>(null);
  readonly closed = output<void>();
  readonly added = output<Todo>();
  readonly deleted = output<Todo>();

  private readonly store = inject(TodoStore);
  protected readonly categories = inject(TodoCategories).categories;
  protected readonly people = inject(Family).people;
  private readonly sheet = viewChild.required(Sheet);
  private readonly formEl = viewChild.required<ElementRef<HTMLElement>>('formEl');
  private readonly injector = inject(Injector);
  protected readonly linksMax = TODO_LINKS_MAX;

  /** The last target shown stays while the sheet moves away. */
  private readonly shown = linkedSignal<TodoSheetTarget, TodoSheetTarget>({
    source: this.target,
    computation: (target, previous) => target ?? previous?.value ?? null,
  });
  /** The todo being changed, as it is now (another phone may change it meanwhile). */
  protected readonly existing = computed(() => {
    const shown = this.shown();
    return shown && 'id' in shown ? (this.store.byId(shown.id) ?? shown) : null;
  });
  /** Starts afresh on each opening; kept as it was while the sheet closes. */
  protected readonly model = linkedSignal<TodoSheetTarget, Draft>({
    source: this.target,
    computation: (target, previous) =>
      target ? toDraft(target) : (previous?.value ?? toDraft(null)),
  });
  protected readonly f = form(this.model, todoSchema);

  protected addLink(): void {
    this.model.update((m) => ({ ...m, links: [...m.links, linkRow()] }));
    this.focus(`#todo-link-url-${this.model().links.length - 1}`);
  }

  protected removeLink(index: number): void {
    this.model.update((m) => ({ ...m, links: m.links.filter((_, i) => i !== index) }));
    const left = this.model().links.length;
    this.focus(left ? `#todo-link-url-${Math.min(index, left - 1)}` : '#todo-add-link');
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const existing = this.existing();
    const saved = await submit(this.f, async () => {
      const draft = toTodo(this.model());
      if (existing) this.store.update(existing.id, draft, existing);
      else this.added.emit(this.store.add(draft));
      return undefined;
    });
    if (saved) this.close();
    else this.focus('[aria-invalid="true"]');
  }

  protected remove(): void {
    const existing = this.existing();
    this.close();
    if (existing) this.deleted.emit(existing);
  }

  protected close(): void {
    this.sheet().dismiss();
  }

  private focus(selector: string): void {
    afterNextRender(
      () => this.formEl().nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      {
        injector: this.injector,
      },
    );
  }
}
