import { Service, signal } from '@angular/core';

export interface UndoOffer {
  /** What happened, e.g. "Deleted Banana bread." */
  message: string;
  undo: () => void;
}

/**
 * Something just done that can be taken back, shown by the app shell as a bar with an Undo
 * button (`shared/undo-bar.ts`), in place of asking "Are you sure?" first. It lasts through the
 * page change that usually follows (deleting a recipe goes back to the list), which puts focus
 * on Undo, and goes at the next one, or when dismissed.
 */
@Service()
export class UndoService {
  private readonly current = signal<UndoOffer | null>(null);
  readonly offer = this.current.asReadonly();
  private keepThroughNavigation = false;

  show(offer: UndoOffer): void {
    this.current.set(offer);
    this.keepThroughNavigation = true;
  }

  undo(): void {
    const offer = this.current();
    this.dismiss();
    offer?.undo();
  }

  dismiss(): void {
    this.current.set(null);
    this.keepThroughNavigation = false;
  }

  /** The app shell calls this on each page change: true if Undo should take focus. */
  navigated(): boolean {
    if (!this.current()) return false;
    if (this.keepThroughNavigation) {
      this.keepThroughNavigation = false;
      return true;
    }
    this.dismiss();
    return false;
  }
}
