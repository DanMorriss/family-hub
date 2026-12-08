import { TestBed } from '@angular/core/testing';
import { Family } from './family';
import { Todo } from './models';
import { moveTo } from './rank';
import { TodoCategories } from './todo-categories';
import { NO_FILTERS, UNASSIGNED, UNCATEGORISED, groupTodos } from './todo-groups';
import { TodoDraft, TodoStore } from './todo-store';

const draft = (title: string, more: Partial<TodoDraft> = {}): TodoDraft => ({
  title,
  body: '',
  notes: '',
  links: [],
  categoryId: null,
  assigneeId: null,
  important: false,
  ...more,
});

describe('moveTo (ranks)', () => {
  const items = [
    { id: 'a', rank: 1 },
    { id: 'b', rank: 2 },
    { id: 'c', rank: 3 },
  ];

  it('changes only the moved item, between its new neighbours', () => {
    expect(moveTo(items, 'c', 0)).toEqual([{ id: 'c', rank: 0 }]);
    expect(moveTo(items, 'a', 2)).toEqual([{ id: 'a', rank: 4 }]);
    expect(moveTo(items, 'c', 1)).toEqual([{ id: 'c', rank: 1.5 }]);
  });

  it('numbers them all again once there is no room between two', () => {
    const tight = [
      { id: 'a', rank: 1 },
      { id: 'b', rank: 1 },
      { id: 'c', rank: 3 },
    ];
    expect(moveTo(tight, 'c', 1)).toEqual([
      { id: 'a', rank: 1 },
      { id: 'c', rank: 2 },
      { id: 'b', rank: 3 },
    ]);
  });
});

describe('TodoStore, categories and family', () => {
  let todos: TodoStore;
  let categories: TodoCategories;
  let family: Family;
  const titles = () => todos.todos().map((t) => t.title);

  beforeEach(() => {
    todos = TestBed.inject(TodoStore);
    categories = TestBed.inject(TodoCategories);
    family = TestBed.inject(Family);
  });

  it('adds todos at the end, dated, and dates an update but not a move', () => {
    const a = todos.add(draft('Mow the lawn'));
    const b = todos.add(draft('Weed the beds'));
    expect(titles()).toEqual(['Mow the lawn', 'Weed the beds']);
    expect(a.createdAt).toBe(a.updatedAt);

    todos.move(todos.todos(), b.id, 0);
    expect(titles()).toEqual(['Weed the beds', 'Mow the lawn']);
    expect(todos.byId(b.id)!.updatedAt).toBe(b.updatedAt);

    vi.spyOn(Date, 'now').mockReturnValue(a.updatedAt + 60_000);
    todos.update(a.id, draft('Mow the front lawn', { important: true }));
    expect(todos.byId(a.id)).toMatchObject({ title: 'Mow the front lawn', important: true });
    expect(todos.byId(a.id)!.updatedAt).toBeGreaterThan(a.updatedAt);
  });

  it('ticks a todo off with when, and back on', () => {
    const a = todos.add(draft('Post the parcel'));
    todos.setDone(a.id, true);
    expect(todos.byId(a.id)).toMatchObject({ done: true });
    expect(todos.byId(a.id)!.completedAt).not.toBeNull();
    todos.setDone(a.id, false);
    expect(todos.byId(a.id)).toMatchObject({ done: false, completedAt: null });
  });

  it('reorders categories, and moves their todos to Uncategorised when one goes, until undone', () => {
    const house = categories.add('House')!;
    const garden = categories.add('  Garden  ')!;
    expect(categories.categories().map((c) => c.name)).toEqual(['House', 'Garden']);
    categories.move(garden.id, 0);
    expect(categories.categories().map((c) => c.name)).toEqual(['Garden', 'House']);
    categories.rename(house.id, 'Home');
    expect(categories.categories().map((c) => c.name)).toEqual(['Garden', 'Home']);

    const mow = todos.add(draft('Mow', { categoryId: garden.id }));
    const removed = categories.remove(garden.id)!;
    expect(todos.byId(mow.id)!.categoryId).toBeNull();
    categories.restore(removed);
    expect(todos.byId(mow.id)!.categoryId).toBe(garden.id);
  });

  it('unassigns a removed person’s todos, and gives them back on undo', () => {
    const sam = family.add('Sam')!;
    family.add('Ella');
    expect(family.people().map((p) => p.name)).toEqual(['Ella', 'Sam']);
    const trip = todos.add(draft('Sign the trip form', { assigneeId: sam.id }));
    const removed = family.remove(sam.id)!;
    expect(todos.byId(trip.id)!.assigneeId).toBeNull();
    family.restore(removed);
    expect(todos.byId(trip.id)!.assigneeId).toBe(sam.id);
    expect(family.name(sam.id)).toBe('Sam');
  });
});

describe('groupTodos', () => {
  const todo = (id: string, more: Partial<Todo> = {}): Todo => ({
    id,
    title: id,
    body: '',
    notes: '',
    links: [],
    categoryId: null,
    assigneeId: null,
    important: false,
    done: false,
    rank: 1,
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...more,
  });
  const cats = [
    { id: 'c1', name: 'House', rank: 1 },
    { id: 'c2', name: 'Garden', rank: 2 },
  ];
  const all = [
    todo('tap', { categoryId: 'c1', important: true, assigneeId: 'p1' }),
    todo('loft', { categoryId: 'c1', body: 'old toys' }),
    todo('alarm', { categoryId: 'c1', done: true, completedAt: 5 }),
    todo('books', { categoryId: 'gone' }),
  ];

  it('puts important first, then the rest, hides done ones, and catches lost categories', () => {
    const sections = groupTodos(all, cats, NO_FILTERS);
    expect(sections.map((s) => s.name)).toEqual(['House', 'Garden', 'Uncategorised']);
    expect(sections[0].important.map((t) => t.id)).toEqual(['tap']);
    expect(sections[0].others.map((t) => t.id)).toEqual(['loft']);
    expect(sections[0].done).toEqual([]);
    expect(sections[2].others.map((t) => t.id)).toEqual(['books']);
  });

  it('filters by person, category, importance, search, and shows done ones when asked', () => {
    const by = (f: Partial<typeof NO_FILTERS>) =>
      groupTodos(all, cats, { ...NO_FILTERS, ...f }).map((s) => [
        s.name,
        [...s.important, ...s.others, ...s.done].map((t) => t.id),
      ]);
    expect(by({ who: 'p1' })).toEqual([['House', ['tap']]]);
    expect(by({ who: UNASSIGNED })).toEqual([
      ['House', ['loft']],
      ['Uncategorised', ['books']],
    ]);
    expect(by({ category: UNCATEGORISED })).toEqual([['Uncategorised', ['books']]]);
    expect(by({ importantOnly: true })).toEqual([['House', ['tap']]]);
    expect(by({ search: 'TOYS' })).toEqual([['House', ['loft']]]);
    expect(by({ showDone: true, category: 'c1' })).toEqual([['House', ['tap', 'loft', 'alarm']]]);
  });
});
