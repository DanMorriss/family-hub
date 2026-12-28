import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TodoCategories } from '../../core/todo-categories';
import { TodoDraft, TodoStore } from '../../core/todo-store';
import { UndoBar } from '../../shared/undo-bar';
import { Todos } from './todos';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The page with the Undo bar beside it, as the app shell has. */
@Component({
  imports: [Todos, UndoBar],
  template: `<main><app-todos /></main>
    <app-undo-bar />`,
})
class Host {}

const draft = (title: string, categoryId: string | null): TodoDraft => ({
  title,
  body: '',
  notes: '',
  links: [],
  categoryId,
  assigneeId: null,
  important: false,
});

describe('Todos page', () => {
  let fixture: ComponentFixture<Host>;
  let store: TodoStore;

  beforeEach(async () => {
    const house = TestBed.inject(TodoCategories).add('House')!;
    store = TestBed.inject(TodoStore);
    for (const title of ['Fix the tap', 'Clear the loft', 'Hoover']) {
      store.add(draft(title, house.id));
    }
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement);
    await settle();
  });

  afterEach(() => fixture.nativeElement.remove());

  const el = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;
  const titles = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('.todo-title')].map((b) =>
      b.textContent?.trim(),
    );
  const idOf = (title: string) => store.todos().find((t) => t.title === title)!.id;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await wait(0);
    await fixture.whenStable();
  }

  it('moves a todo with the arrow keys on its handle, keeping focus on it', async () => {
    const handle = el(`[data-reorder-id="${idOf('Hoover')}"] [data-reorder-handle]`);
    handle.focus();
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await settle();
    expect(titles()).toEqual(['Fix the tap', 'Hoover', 'Clear the loft']);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Move Hoover');
    expect(el('[aria-live=polite]').textContent).toContain('Hoover moved to 2 of 3.');
  });

  it('ticking one off hides it, offers Undo, and moves focus to the next', async () => {
    el<HTMLInputElement>(`#done-${idOf('Clear the loft')}`).click();
    await settle();
    expect(titles()).toEqual(['Fix the tap', 'Hoover']);
    expect(document.activeElement?.id).toBe(`done-${idOf('Hoover')}`);
    expect(el('.undo-message').textContent).toContain('Done: Clear the loft.');
    el<HTMLButtonElement>('.undo-button').click();
    await settle();
    expect(titles()).toEqual(['Fix the tap', 'Clear the loft', 'Hoover']);
  });

  it('adds a todo from the sheet, refusing it without a title', async () => {
    el<HTMLButtonElement>('.page-header .primary').click();
    await settle();
    expect(el<HTMLDialogElement>('dialog.todo-sheet').open).toBe(true);
    el<HTMLFormElement>('dialog.todo-sheet form').requestSubmit();
    await settle();
    expect(el('#todo-title-error').textContent).toContain('Give the todo a title.');
    expect(document.activeElement?.id).toBe('todo-title');

    const title = el<HTMLInputElement>('#todo-title');
    title.value = 'Book the boiler service';
    title.dispatchEvent(new Event('input'));
    el<HTMLFormElement>('dialog.todo-sheet form').requestSubmit();
    await settle();
    expect(el<HTMLDialogElement>('dialog.todo-sheet').open).toBe(false);
    expect(titles()).toContain('Book the boiler service');
  });

  it('deleting from the sheet puts focus on Undo, which brings it back', async () => {
    el<HTMLButtonElement>(`#open-${idOf('Hoover')}`).click();
    await settle();
    expect(el('.todo-dates').textContent).toContain('Added');
    [...el('.sheet-actions').querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Delete'))!
      .click();
    await settle();
    expect(titles()).toEqual(['Fix the tap', 'Clear the loft']);
    expect(document.activeElement?.classList).toContain('undo-button');
    el<HTMLButtonElement>('.undo-button').click();
    await settle();
    expect(titles()).toEqual(['Fix the tap', 'Clear the loft', 'Hoover']);
  });

  it('collapses a category from its heading, and remembers it', async () => {
    const toggle = el<HTMLButtonElement>('.collapse-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el(`#${toggle.getAttribute('aria-controls')}`).hidden).toBe(true);
    expect(localStorage.getItem('meal-planner:v1:todo-collapsed')).toContain(
      store.todos()[0].categoryId!,
    );
    toggle.click();
    await settle();
    expect(el(`#${toggle.getAttribute('aria-controls')}`).hidden).toBe(false);
  });

  it('deletes every completed todo at once, with focus on Undo, which brings them back', async () => {
    expect(el('app-todo-filters .danger')).toBeNull();
    store.setDone(idOf('Fix the tap'), true);
    store.setDone(idOf('Hoover'), true);
    await settle();
    el<HTMLButtonElement>('app-todo-filters .danger').click();
    await settle();
    expect(store.todos().map((t) => t.title)).toEqual(['Clear the loft']);
    expect(el('.undo-message').textContent).toContain('Deleted 2 completed todos.');
    expect(document.activeElement?.classList).toContain('undo-button');
    el<HTMLButtonElement>('.undo-button').click();
    await settle();
    expect(store.todos()).toHaveLength(3);
  });

  it('after saving a todo moved by the change, focus is back on it', async () => {
    const opener = el<HTMLButtonElement>(`#open-${idOf('Hoover')}`);
    opener.focus();
    opener.click();
    await settle();
    el<HTMLInputElement>('dialog.todo-sheet input[type=checkbox]').click();
    el<HTMLFormElement>('dialog.todo-sheet form').requestSubmit();
    await settle();
    await wait(300);
    await settle();
    expect(titles()[0]).toBe('Hoover');
    expect(document.activeElement?.id).toBe(`open-${idOf('Hoover')}`);
  });

  it('ticking off the only todo a search shows moves focus to the page heading', async () => {
    const search = el<HTMLInputElement>('#todo-search');
    search.value = 'loft';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(titles()).toEqual(['Clear the loft']);
    el<HTMLInputElement>(`#done-${idOf('Clear the loft')}`).click();
    await settle();
    expect(document.activeElement?.tagName).toBe('H1');
  });

  it('removing a category in the Categories sheet keeps focus in the sheet, and says so', async () => {
    [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.page-header button',
      ),
    ]
      .find((b) => b.textContent?.includes('Categories'))!
      .click();
    await settle();
    el<HTMLButtonElement>('dialog.categories-sheet .name-list .danger').click();
    await settle();
    const dialog = el<HTMLDialogElement>('dialog.categories-sheet');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.textContent).toContain('Undo shows once this is closed.');
  });
});
