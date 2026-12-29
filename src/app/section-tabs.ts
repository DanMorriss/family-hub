import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SectionPage } from './sections';
import { TabBubble } from './shared/tab-bubble';

/** The pages of a section (Meals: Planner and Recipes), as tabs along the top of each. */
@Component({
  selector: 'app-section-tabs',
  imports: [RouterLink, TabBubble],
  template: `
    <nav class="container" [attr.aria-label]="label()">
      <div class="track">
        <app-tab-bubble [current]="current()" />
        <ul>
          @for (page of pages(); track page.path) {
            <li>
              <a
                [routerLink]="page.path"
                [attr.aria-current]="page.path === current() ? 'page' : null"
                >{{ page.label }}</a
              >
            </li>
          }
        </ul>
      </div>
    </nav>
  `,
  styleUrl: './section-tabs.css',
})
export class SectionTabs {
  /** The section's name, for screen readers. */
  readonly label = input.required<string>();
  readonly pages = input.required<readonly SectionPage[]>();
  /** The path of the page showing. */
  readonly current = input.required<string>();
}
