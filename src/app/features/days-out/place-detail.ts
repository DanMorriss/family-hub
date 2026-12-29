import {
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlaceSummary } from '../../core/days-out';
import { shortDate } from '../../core/date-utils';
import {
  FACILITY_LABELS,
  GO_AGAIN_LABELS,
  PLACE_TYPE_LABELS,
  Place,
  SETTING_LABELS,
  Visit,
} from '../../core/days-out-models';
import { DaysOutStore } from '../../core/days-out-store';
import { formatPounds } from '../../core/money';
import { shortUrl } from '../../core/web-address';
import { DeletePage } from '../../shared/delete-page';
import { returnFocus } from '../../shared/focus-heading';
import { Icon } from '../../shared/icon';
import { PageHistory } from '../../shared/page-history';
import { PictureView } from '../../shared/picture-view';
import { SwipeBack } from '../../shared/swipe-back';
import { UndoService, focusUndo } from '../../shared/undo';
import { OsmCredit } from './osm-credit';
import { PlaceSheet, PlaceSheetTarget } from './place-sheet';
import { Stars } from './stars';
import { VisitSheet, VisitSheetTarget } from './visit-sheet';
import { Tooltip } from '../../shared/tooltip';

interface Showing {
  found: PlaceSummary | undefined;
  id: string;
  writing: boolean;
}

/** One place: what's there, how to get there, and every visit with how it was. */
@Component({
  selector: 'app-place-detail',
  imports: [
    Tooltip,
    Icon,
    OsmCredit,
    PictureView,
    PlaceSheet,
    RouterLink,
    Stars,
    SwipeBack,
    VisitSheet,
  ],
  templateUrl: './place-detail.html',
  styleUrl: './place-detail.css',
})
export class PlaceDetail {
  readonly id = input.required<string>();

  private readonly store = inject(DaysOutStore);
  private readonly undo = inject(UndoService);
  private readonly deletePage = inject(DeletePage);
  private readonly history = inject(PageHistory);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly placeSheet = signal<PlaceSheetTarget>(null);
  protected readonly visitSheet = signal<VisitSheetTarget>(null);
  /**
   * The place, as it is now. Deleted on another phone while a sheet is open here, it stays until
   * the sheet closes, so what's being written isn't lost: saving it brings the place back.
   */
  protected readonly summary = linkedSignal<Showing, PlaceSummary | undefined>({
    source: () => ({
      found: this.store.summaries().find((s) => s.place.id === this.id()),
      id: this.id(),
      writing: !!(this.placeSheet() || this.visitSheet()),
    }),
    computation: ({ found, id, writing }, previous) => {
      const before = previous?.value;
      return found ?? (writing && before?.place.id === id ? before : undefined);
    },
  });
  protected readonly goAgain = GO_AGAIN_LABELS;
  protected readonly shortUrl = shortUrl;

  /** What's known about it, as labels and values. */
  protected readonly facts = computed(() => {
    const place = this.summary()?.place;
    if (!place) return [];
    return [
      { label: 'Type', value: place.type ? PLACE_TYPE_LABELS[place.type] : '' },
      { label: 'Where', value: place.setting ? SETTING_LABELS[place.setting] : '' },
      { label: "What's there", value: place.facilities.map((f) => FACILITY_LABELS[f]).join(', ') },
      { label: 'How long to allow', value: place.timeNeeded },
      { label: 'Address', value: place.location?.address ?? '' },
    ].filter((fact) => fact.value);
  });
  /** Opens the phone's maps app, or Google Maps, at the place. */
  protected readonly mapsUrl = computed(() => {
    const at = this.summary()?.place.location;
    return at ? `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lon}` : null;
  });

  protected when(visit: Visit): string {
    return shortDate(visit.date, true);
  }

  protected cost(pence: number): string {
    return pence ? formatPounds(pence) : 'Free';
  }

  protected placeSheetClosed(): void {
    this.placeSheet.set(null);
    this.afterRender(() => returnFocus(this.doc, 'edit-place'));
  }

  /** Focus goes back to the visit's Edit button, which a new date may have moved. */
  protected visitSheetClosed(): void {
    const target = this.visitSheet();
    this.visitSheet.set(null);
    const id = target && target !== 'new' ? `edit-visit-${target.id}` : 'add-visit';
    this.afterRender(() => returnFocus(this.doc, id));
  }

  protected deleteVisit(visit: Visit): void {
    this.store.removeVisit(visit.id);
    this.undo.show(
      {
        message: `Deleted the visit on ${this.when(visit)}.`,
        undo: () => this.store.restoreVisit(visit),
      },
      false,
    );
    this.afterRender(() => focusUndo(this.doc));
  }

  /** Swiped closed: to the list, or the map if that was showing. */
  protected goBack(): void {
    this.history.leave(`/days-out/${this.id()}`, ['/days-out']);
  }

  protected delete(place: Place): void {
    void this.deletePage.run({
      name: place.name,
      page: ['/days-out', place.id],
      list: '/days-out',
      remove: () => {
        const removed = this.store.remove(place);
        return () => this.store.restore(removed);
      },
    });
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }
}
