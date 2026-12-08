import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { AccountService, Household } from '../../sync/account.service';
import { SyncService } from '../../sync/sync.service';

/** In a household: its code to share, who's in it, how sync is going, and leaving. */
@Component({
  selector: 'app-household-details',
  imports: [DatePipe],
  styleUrl: './sharing-parts.css',
  template: `
    <section class="panel household" aria-labelledby="household-heading">
      <h3 id="household-heading">{{ household().name }}</h3>
      <p>
        Everyone here sees the same recipes, meal plan and shopping list, and changes show up on
        each other's devices straight away.
      </p>

      <h4>Invite someone</h4>
      <p class="hint" id="code-hint">
        They sign in on this page, choose Join a household, and type this code.
      </p>
      <div class="share-code">
        <code aria-describedby="code-hint">{{ displayCode() }}</code>
        <button type="button" class="button" (click)="copyCode()">Copy code</button>
      </div>

      <h4>In this household</h4>
      <ul class="members">
        @for (member of household().members; track member) {
          <li>
            {{ member }}
            @if (member === account.user()?.email) {
              <span class="muted">(you)</span>
            }
          </li>
        }
      </ul>

      <h4>Sync</h4>
      <div class="sync-row">
        <p class="sync-status">
          @switch (sync.status()) {
            @case ('syncing') {
              Syncing…
            }
            @case ('synced') {
              Up to date. Last synced at {{ sync.lastSyncedAt() | date: 'HH:mm' }}.
            }
            @case ('offline') {
              You're offline: changes will sync when you're back online.
            }
            @case ('failed') {
              It couldn't sync just now, and will try again in a minute.
            }
          }
        </p>
        <button type="button" class="button" (click)="sync.syncNow()">Sync now</button>
      </div>

      <div class="actions leave">
        <button type="button" class="button danger" (click)="leave.emit()">Leave household</button>
      </div>
    </section>
    <p class="visually-hidden" aria-live="polite">{{ copied() }}</p>
  `,
})
export class HouseholdDetails {
  readonly household = input.required<Household>();
  readonly leave = output<void>();

  protected readonly account = inject(AccountService);
  protected readonly sync = inject(SyncService);
  protected readonly copied = signal('');

  /** K7PM3QXR as K7PM-3QXR, easier to read out. */
  protected readonly displayCode = computed(() => {
    const code = this.household().joinCode;
    return `${code.slice(0, 4)}-${code.slice(4)}`;
  });

  protected async copyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.displayCode());
      this.copied.set('Code copied.');
    } catch {
      this.copied.set("Couldn't copy. Your browser may have blocked clipboard access.");
    }
  }
}
