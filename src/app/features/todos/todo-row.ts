import { DatePipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Todo } from '../../core/models';
import { DragHandle } from '../../shared/drag-handle';

/** The address without https:// and www., for a link with no label. */
function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}

/** One todo in the list: tick it off, open it, follow its links, drag it into place. */
@Component({
  selector: 'app-todo-row',
  imports: [DatePipe, DragHandle],
  template: `
    @let t = todo();
    @if (draggable()) {
      <button appDragHandle [label]="'Move ' + t.title"></button>
    }
    <input
      type="checkbox"
      class="todo-check"
      [id]="'done-' + t.id"
      [checked]="t.done"
      [attr.aria-label]="'Done: ' + t.title"
      (change)="toggled.emit()"
    />
    <div class="todo-main">
      <button type="button" class="todo-title" [id]="'open-' + t.id" (click)="opened.emit()">
        {{ t.title }}
      </button>
      @if (t.body) {
        <p class="todo-body">{{ t.body }}</p>
      }
      <p class="todo-meta">
        @if (assignee(); as name) {
          <span class="tag">For {{ name }}</span>
        }
        @for (link of links(); track $index) {
          <a [href]="link.url" target="_blank" rel="noopener noreferrer">{{ link.text }}</a>
        }
        @if (t.notes) {
          <span>Has notes</span>
        }
        @if (t.completedAt) {
          <span>Done {{ t.completedAt | date: 'd MMM' }}</span>
        } @else {
          <span>Added {{ t.createdAt | date: 'd MMM' }}</span>
          @if (t.updatedAt > t.createdAt) {
            <span>Updated {{ t.updatedAt | date: 'd MMM' }}</span>
          }
        }
      </p>
    </div>
  `,
  styleUrl: './todo-row.css',
})
export class TodoRow {
  readonly todo = input.required<Todo>();
  /** The person it's for, if anyone. */
  readonly assignee = input<string>();
  readonly draggable = input(false);
  readonly toggled = output<void>();
  readonly opened = output<void>();

  protected readonly links = computed(() =>
    this.todo().links.map((l) => ({ url: l.url, text: l.label || shortUrl(l.url) })),
  );
}
