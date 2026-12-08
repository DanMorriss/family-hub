import { Component, computed, input } from '@angular/core';
import { emailText, linkParts } from '../../core/bill-email';
import { BillEmail } from '../../core/bill-email-models';

/**
 * An email's text as sent (its HTML made plain where it has no text), with its web addresses as links that open in a new tab. Each piece is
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
  readonly email = input.required<BillEmail>();
  protected readonly parts = computed(() => linkParts(emailText(this.email())));
}
