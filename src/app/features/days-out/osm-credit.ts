import { Component } from '@angular/core';

/** The credit OpenStreetMap asks for wherever its places are shown. */
@Component({
  selector: 'app-osm-credit',
  template: `
    Places ©
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
      >OpenStreetMap contributors<span class="visually-hidden"> (opens in a new tab)</span></a
    >
  `,
  host: { class: 'hint' },
})
export class OsmCredit {}
