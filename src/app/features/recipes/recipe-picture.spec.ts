import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { PictureFiles } from '../../core/picture-files';
import { PictureStore } from '../../core/picture-store';
import { RecipeStore } from '../../core/recipe-store';
import { addTestPicture, choosePicture, testPhoto } from '../../testing/pictures';

describe("A recipe's picture", () => {
  let fixture: ComponentFixture<App>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    fixture = TestBed.createComponent(App);
  });

  afterEach(() => TestBed.inject(PictureStore).clear());

  const root = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => root().querySelector<T>(selector)!;
  const button = (label: string) =>
    [...root().querySelectorAll('button')].find((b) => b.textContent.trim() === label)!;
  const recipes = () => TestBed.inject(RecipeStore).recipes();
  const field = () => el('app-picture-field');
  const wait = (check: () => void) => vi.waitFor(check, { timeout: 5000 });

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }

  async function addSoup() {
    const picture = await addTestPicture();
    return TestBed.inject(RecipeStore).add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [],
      picture,
    });
  }

  /** All a new recipe needs. */
  function fillIn(): void {
    for (const [id, text] of [
      ['#name', 'Omelette'],
      ['#ing-name-0', 'eggs'],
    ]) {
      el<HTMLInputElement>(id).value = text;
      el(id).dispatchEvent(new Event('input'));
    }
  }

  it('is added in the sheet, shrunk, and shown on the page and the card', async () => {
    await visit('/recipes/new');
    fillIn();
    choosePicture(root(), await testPhoto(2400, 1200));
    await wait(() => expect(field().querySelector('img')).not.toBeNull());
    expect(field().textContent).toContain('Change picture');
    button('Save recipe').click();
    await wait(() => expect(recipes()[0]?.picture).toMatchObject({ width: 1200, height: 600 }));

    await wait(() => expect(el('.page-picture img')).not.toBeNull());
    const picture = el<HTMLImageElement>('.page-picture img');
    expect(picture.alt).toBe('Picture of Omelette');
    await picture.decode();
    expect(picture.naturalWidth).toBe(1200);
    const kept = await TestBed.inject(PictureFiles).get(recipes()[0].picture!.id);
    expect(kept?.type).toBe('image/jpeg');

    await visit('/recipes');
    expect(el<HTMLImageElement>('.card-picture img').alt).toBe('');
  });

  it('is saved even if Save is pressed while it is still being opened', async () => {
    await visit('/recipes/new');
    fillIn();
    choosePicture(root(), await testPhoto());
    button('Save recipe').click();
    await wait(() => expect(recipes()[0]?.picture).toBeTruthy());
  });

  it('is not kept when the sheet is cancelled', async () => {
    await visit('/recipes/new');
    choosePicture(root(), await testPhoto());
    await wait(() => expect(field().querySelector('img')).not.toBeNull());
    [...root().querySelectorAll<HTMLButtonElement>('.recipe-sheet .sheet-actions button')]
      .find((b) => b.textContent.trim() === 'Cancel')!
      .click();
    expect((await TestBed.inject(PictureFiles).all()).size).toBe(0);
  });

  it('saves nothing if the sheet is cancelled while a picture is still being opened', async () => {
    await visit('/recipes/new');
    fillIn();
    let open = () => undefined as void;
    const bitmap = await createImageBitmap(await testPhoto());
    vi.spyOn(window, 'createImageBitmap').mockReturnValue(
      new Promise<ImageBitmap>((resolve) => (open = () => resolve(bitmap))),
    );
    choosePicture(root(), await testPhoto());
    button('Save recipe').click();
    el<HTMLButtonElement>('.recipe-sheet .sheet-actions button').click();
    await wait(() => expect(TestBed.inject(Router).url).toBe('/recipes'));
    await fixture.whenStable();
    open();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(recipes()).toEqual([]);
  });

  it('is changed, then removed, with focus back on the picker', async () => {
    const soup = await addSoup();
    await visit(`/recipes/${soup.id}/edit`);
    choosePicture(root(), await testPhoto(60, 60));
    await wait(() => expect(field().querySelector('img')?.src).toMatch(/^blob:/));
    await wait(() => expect(field().textContent).toContain('Picture added.'));
    button('Save recipe').click();
    await wait(() => expect(recipes()[0].picture?.width).toBe(60));
    expect(recipes()[0].picture!.id).not.toBe(soup.picture!.id);

    await wait(() => expect(TestBed.inject(Router).url).toBe(`/recipes/${soup.id}`));
    await visit(`/recipes/${soup.id}/edit`);
    button('Remove picture').click();
    await wait(() => expect(document.activeElement?.id).toBe('picture-file'));
    expect(field().textContent).toContain('Add a picture');
    button('Save recipe').click();
    await wait(() => expect(recipes()[0].picture).toBeUndefined());
  });

  it("says so when it can't be opened, and the recipe can still be saved", async () => {
    await visit('/recipes/new');
    fillIn();
    choosePicture(root(), new File(['nope'], 'IMG_1.HEIC', { type: 'image/heic' }));
    await wait(() => expect(el('#picture-error')?.textContent).toContain("Couldn't open"));
    expect(document.activeElement?.id).toBe('picture-file');
    expect(document.activeElement?.getAttribute('aria-describedby')).toBe('picture-error');
    button('Save recipe').click();
    await wait(() => expect(recipes()).toHaveLength(1));
  });

  it("isn't lost without a word when this device can't keep it", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(PictureFiles), 'put').mockRejectedValue(new Error('full'));
    await visit('/recipes/new');
    fillIn();
    choosePicture(root(), await testPhoto());
    button('Save recipe').click();
    await wait(() => expect(el('#picture-error')?.textContent).toContain('may be full'));
    expect(recipes()).toEqual([]);
    expect(el<HTMLDialogElement>('.recipe-sheet').open).toBe(true);
    button('Remove picture').click();
    button('Save recipe').click();
    await wait(() => expect(recipes()).toHaveLength(1));
  });

  it('comes back with the recipe on Undo', async () => {
    const soup = await addSoup();
    await visit(`/recipes/${soup.id}`);
    button('Delete recipe').click();
    await wait(() => expect(recipes()).toEqual([]));
    await wait(() => expect(button('Undo')).toBeDefined());
    button('Undo').click();
    await wait(() => expect(el('.page-picture img')).not.toBeNull());
  });

  it('keeps its room on the page when it is not on this device yet', async () => {
    const soup = await addSoup();
    await TestBed.inject(PictureStore).clear();
    await visit(`/recipes/${soup.id}`);
    await wait(() => expect(el('.page-picture svg')).not.toBeNull());
    const box = el('.page-picture').getBoundingClientRect();
    expect(box.width / box.height).toBeCloseTo(4 / 3, 1);
    expect(el('.page-picture').textContent).toContain('Picture of Soup, not on this device yet');
  });
});
