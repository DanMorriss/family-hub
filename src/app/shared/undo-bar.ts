import {
  Component,
  DOCUMENT,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { focusPageHeading } from './focus-heading';
import { UndoService } from './undo';
import { Tooltip } from './tooltip';

/** Shows the latest thing that can be undone, along the bottom of the screen. */
@Component({
  selector: 'app-undo-bar',
  imports: [Tooltip],
  // Only the message is announced; focus moving to Undo says the rest
  host: { class: 'undo-region' },
  template: `
    @if (service.offer(); as offer) {
      <div #bar class="undo-bar">
        <p class="undo-message" role="status">{{ offer.message }}</p>
        <button type="button" class="undo-button" (click)="undo()">Undo</button>
        <button
          type="button"
          class="undo-close"
          aria-label="Dismiss"
          appTooltip="Dismiss"
          (click)="dismiss()"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    }
  `,
  styleUrl: './undo-bar.css',
})
export class UndoBar {
  protected readonly service = inject(UndoService);
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);

  /** Puts focus on Undo, as the page changes after a deletion. */
  focus(): void {
    this.bar()?.nativeElement.querySelector<HTMLElement>('.undo-button')?.focus();
  }

  protected undo(): void {
    this.leaving(() => this.service.undo());
  }

  protected dismiss(): void {
    this.leaving(() => this.service.dismiss());
  }

  /** The bar goes; focus in it moves to the page's heading rather than being lost. */
  private leaving(change: () => void): void {
    const hadFocus = !!this.bar()?.nativeElement.contains(this.doc.activeElement);
    change();
    if (!hadFocus) return;
    afterNextRender(
      () => {
        // Unless something else (the page Undo went back to) has taken it meanwhile
        const active = this.doc.activeElement;
        if (active && active !== this.doc.body) return;
        focusPageHeading(this.doc);
      },
      { injector: this.injector },
    );
  }
}
