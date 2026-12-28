import { Service, inject } from '@angular/core';
import { Router } from '@angular/router';
import { UndoService } from './undo';

/** Something with a page of its own (a recipe, a place), to delete from that page. */
export interface PageToDelete {
  name: string;
  /** Its page, which Undo goes back to. */
  page: string[];
  /** The list to go back to. */
  list: string;
  /** Deletes it; returns what puts it back. */
  remove: () => () => void;
}

/**
 * Deletes what a page shows, with Undo on the list it goes back to. It stays on screen until
 * the list has loaded, rather than the page saying it can't be found.
 */
@Service()
export class DeletePage {
  private readonly router = inject(Router);
  private readonly undo = inject(UndoService);

  async run({ name, page, list, remove }: PageToDelete): Promise<void> {
    let putBack = () => undefined as void;
    this.undo.show({
      message: `Deleted ${name}.`,
      undo: () => {
        putBack();
        void this.router.navigate(page);
      },
    });
    const left = await this.router.navigate([list]).catch(() => false);
    if (!left) {
      // Offline, say, with the list not downloaded yet: nothing has been deleted
      this.undo.dismiss();
      return;
    }
    putBack = remove();
  }
}
