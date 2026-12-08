import { Todo, TodoCategory } from './models';

/** What the Todos page shows. Saved per device: each person filters for themselves. */
export interface TodoFilters {
  search: string;
  /** '' for everyone, UNASSIGNED, or a person's id. */
  who: string;
  /** '' for all, UNCATEGORISED, or a category's id. */
  category: string;
  importantOnly: boolean;
  showDone: boolean;
}

export const UNASSIGNED = 'none';
export const UNCATEGORISED = 'none';

export const NO_FILTERS: TodoFilters = {
  search: '',
  who: '',
  category: '',
  importantOnly: false,
  showDone: false,
};

/** Whether anything narrows the list (showing done todos widens it, so doesn't count). */
export const isFiltering = (f: TodoFilters): boolean =>
  !!f.search.trim() || !!f.who || !!f.category || f.importantOnly;

/** One category's todos: important ones first, then the rest, then those done. */
export interface TodoSection {
  /** The category's id, or UNCATEGORISED. */
  id: string;
  name: string;
  important: Todo[];
  others: Todo[];
  done: Todo[];
}

function matches(todo: Todo, f: TodoFilters, q: string): boolean {
  if (f.who && (todo.assigneeId ?? UNASSIGNED) !== f.who) return false;
  if (f.importantOnly && !todo.important) return false;
  if (!f.showDone && todo.done) return false;
  if (!q) return true;
  const text = [todo.title, todo.body, todo.notes, ...todo.links.flatMap((l) => [l.label, l.url])];
  return text.some((t) => t.toLowerCase().includes(q));
}

/**
 * The todos (in rank order) sorted into their categories (in rank order), with Uncategorised,
 * for those without one or whose category has gone, last. Unfiltered, every category shows,
 * even empty, so there's somewhere to start; filtered, only those with something to show.
 */
export function groupTodos(
  todos: readonly Todo[],
  categories: readonly TodoCategory[],
  f: TodoFilters,
): TodoSection[] {
  const q = f.search.trim().toLowerCase();
  const known = new Set(categories.map((c) => c.id));
  const sections = [
    ...categories.map((c) => ({ id: c.id, name: c.name })),
    { id: UNCATEGORISED, name: 'Uncategorised' },
  ].map((c): TodoSection => ({ ...c, important: [], others: [], done: [] }));
  const byId = new Map(sections.map((s) => [s.id, s]));

  for (const todo of todos) {
    if (!matches(todo, f, q)) continue;
    const id = todo.categoryId && known.has(todo.categoryId) ? todo.categoryId : UNCATEGORISED;
    const section = byId.get(id)!;
    if (todo.done) section.done.push(todo);
    else if (todo.important) section.important.push(todo);
    else section.others.push(todo);
  }
  for (const section of sections) {
    section.done.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  }

  const filtering = isFiltering(f);
  return sections.filter((s) => {
    if (f.category && s.id !== f.category) return false;
    const count = s.important.length + s.others.length + s.done.length;
    return count > 0 || (!filtering && s.id !== UNCATEGORISED);
  });
}
