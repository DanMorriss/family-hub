import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccountService } from '../../sync/account.service';
import { FakeBackend, provideFakeBackend } from '../../testing/fake-backend';
import { RecipeForm } from './recipe-form';

const DAL = {
  name: 'Red lentil dal',
  servings: 4,
  ingredients: [
    { quantity: 250, unit: 'g', name: 'red lentils', aisle: 'pantry' },
    { quantity: 1, unit: null, name: 'onion, chopped', aisle: 'other' },
  ],
  steps: ['Rinse the lentils.', 'Simmer.'],
};

describe('New recipe: tidying up text or a photo', () => {
  let fixture: ComponentFixture<RecipeForm>;
  let backend: FakeBackend;

  beforeEach(async () => {
    backend = new FakeBackend();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideFakeBackend(backend)] });
    fixture = TestBed.createComponent(RecipeForm);
    await TestBed.inject(AccountService).verifyCode('me@example.com', backend.code);
    await settle();
    page().querySelector<HTMLDetailsElement>('.tidy-panel')!.open = true;
    await settle();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => page().querySelector<T>(selector)!;
  const value = (selector: string) => el<HTMLInputElement>(selector).value;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('reads pasted text into the form, then focuses the name to check it', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ recipe: DAL }));
    const area = el<HTMLTextAreaElement>('#tidy-text');
    area.value = 'Dal. 250g red lentils, 1 onion. Rinse, simmer.';
    area.dispatchEvent(new Event('input'));
    el<HTMLFormElement>('.tidy-form').requestSubmit();
    await settle();

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/tidy-recipe');
    expect(JSON.parse(String(init?.body))).toEqual({ text: area.value });
    expect(value('#name')).toBe('Red lentil dal');
    expect(value('#servings')).toBe('4');
    expect(value('#ing-name-1')).toBe('onion, chopped');
    // "other" from Claude is a guess the app can improve on
    expect(value('#ing-aisle-1')).toBe('produce');
    expect(value('#method')).toBe('Rinse the lentils.\nSimmer.');
    expect(document.activeElement?.id).toBe('name');
  });

  it('shrinks a photo to a JPEG and sends it', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(Response.json({ recipe: DAL }));
    const canvas = new OffscreenCanvas(3200, 2000);
    canvas.getContext('2d');
    const png = await canvas.convertToBlob();
    const files = new DataTransfer();
    files.items.add(new File([png], 'card.png', { type: 'image/png' }));
    const input = el<HTMLInputElement>('#tidy-photo');
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    // Decoding, shrinking and encoding a large photo takes a while on a busy test machine
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalled(), { timeout: 10_000 });
    await settle();

    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(body.image.mediaType).toBe('image/jpeg');
    const bytes = Uint8Array.from(atob(body.image.data), (c) => c.charCodeAt(0));
    const sent = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    expect([sent.width, sent.height]).toEqual([1600, 1000]);
    expect(value('#name')).toBe('Red lentil dal');
  }, 15_000);

  it('says what went wrong and keeps focus on the text', async () => {
    vi.spyOn(window, 'fetch').mockResolvedValue(
      Response.json({ error: 'no-recipe' }, { status: 422 }),
    );
    const area = el<HTMLTextAreaElement>('#tidy-text');
    area.value = 'Shopping: milk';
    area.dispatchEvent(new Event('input'));
    el<HTMLFormElement>('.tidy-form').requestSubmit();
    await settle();

    expect(el('#tidy-error').textContent).toContain("doesn't look like a recipe");
    expect(area.getAttribute('aria-invalid')).toBe('true');
    expect(area.getAttribute('aria-describedby')).toBe('tidy-error');
    expect(document.activeElement?.id).toBe('tidy-text');
    expect(value('#name')).toBe('');
  });

  it('puts focus back on the photo picker when a photo fails', async () => {
    const files = new DataTransfer();
    files.items.add(new File(['not a picture'], 'notes.txt', { type: 'text/plain' }));
    const input = el<HTMLInputElement>('#tidy-photo');
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(page().querySelector('#tidy-error')).not.toBeNull());
    await settle();

    expect(el('#tidy-error').textContent).toContain("Couldn't open that photo");
    expect(input.disabled).toBe(false);
    expect(document.activeElement?.id).toBe('tidy-photo');
  });

  it('asks for a recipe before sending nothing', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch');
    el<HTMLFormElement>('.tidy-form').requestSubmit();
    await settle();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(el('#tidy-error').textContent).toContain('Paste a recipe first');
  });
});
