import { Component, inject } from '@angular/core';
import { Family } from '../../core/family';
import { CategoryManager } from '../../shared/category-manager';
import { NameList, Named } from '../../shared/name-list';
import { UndoService } from '../../shared/undo';
import { Sharing } from '../sharing/sharing';

/** Behind the cog in the header: the family, todo categories, and sharing. */
@Component({
  selector: 'app-settings',
  imports: [CategoryManager, NameList, Sharing],
  template: `
    <div class="page-header">
      <h1>Settings</h1>
    </div>

    <div class="settings">
      <section class="panel" id="family" aria-labelledby="family-heading">
        <h2 id="family-heading">Family</h2>
        <p class="hint">
          The people todos can be given to. They don't need to sign in, and everyone in the
          household sees the same list.
        </p>
        <app-name-list
          noun="Name"
          addLabel="Add someone"
          emptyText="No one yet."
          [items]="family.people()"
          (added)="family.add($event)"
          (renamed)="family.rename($event.id, $event.name)"
          (removed)="removePerson($event)"
        />
      </section>

      <section class="panel" id="categories" aria-labelledby="categories-heading">
        <h2 id="categories-heading">Todo categories</h2>
        <p class="hint">
          Todos are grouped by these, in this order: drag them to change it. Removing one moves its
          todos to Uncategorised.
        </p>
        <app-category-manager />
      </section>

      <section class="panel" id="sharing" aria-labelledby="sharing-heading">
        <h2 id="sharing-heading">Sharing</h2>
        <app-sharing />
      </section>
    </div>
  `,
  styles: `
    .settings {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      max-width: 900px;
    }

    h2 {
      font-size: 1.35rem;
      margin: 0.25rem 0 0.5rem;
    }
  `,
})
export class Settings {
  protected readonly family = inject(Family);
  private readonly undo = inject(UndoService);

  /** Their todos are then for anyone; Undo gives them back. */
  protected removePerson(person: Named): void {
    const removed = this.family.remove(person.id);
    if (!removed) return;
    this.undo.show(
      { message: `Removed ${person.name}.`, undo: () => this.family.restore(removed) },
      false,
    );
  }
}
