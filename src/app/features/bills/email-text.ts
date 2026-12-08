import { Component, computed, input } from '@angular/core';
import { linkParts } from '../../core/bill-email';

/**
 * An email's text as sent, with its web addresses as links that open in a new tab. Each piece is
 * an element, as Angular drops the whitespace between them but would pad loose text.
 */
@Component({
  selector: 'app-email-text',
  template: `<p class="email-text">
    @for (part of parts(); track $index) {
      @if (part.href) {
        <a [href]="part.href" target="_blank" rel="noopener noreferrer">{{ part.text }}</a>
      } @else {
        <span>{{ part.text }}</span>
      }
    }
  </p>`,
  styles: `
    .email-text {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0;
      font-size: 0.9375rem;
    }
  `,
})
export class EmailText {
  readonly text = input.required<string>();
  protected readonly parts = computed(() => linkParts(this.text()));
}
