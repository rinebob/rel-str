/**
 * Gallery Group
 *
 * One expando section of the grouped gallery layout (#743/#783): a
 * mat-expansion-panel whose header carries the group label + card count and
 * whose body is the card grid for that group. Mirrors the signal-review
 * GroupPanelComponent shape, but the panel body renders GalleryCards instead
 * of symbol rows.
 */
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { SignalTimeframe } from '../../common/constants';
import { GalleryGroup } from '../../utils/gallery-cards.util';
import { cardMintKey } from '../../utils/gallery-card-actions.util';
import { GalleryCardAction, GalleryCardComponent } from '../gallery-card/gallery-card.component';

@Component({
  selector: 'app-gallery-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GalleryCardComponent],
  templateUrl: './gallery-group.component.html',
  styleUrl: './gallery-group.component.scss',
})
export class GalleryGroupComponent {
  readonly group = input.required<GalleryGroup>();
  /** Expansion state — owned by GalleryUiStore so expand-all can drive it. */
  readonly expanded = input.required<boolean>();
  readonly expandedChange = output<boolean>();

  /** Local open state — re-seeds when the store-owned input flips
   *  (expand-all), then self-manages between writes (dse-acc contract). */
  readonly open = linkedSignal(() => this.expanded());

  onToggle(): void {
    const next = !this.open();
    this.open.set(next);
    this.expandedChange.emit(next);
  }

  /** Card decision-button state, forwarded to each card (#755). */
  readonly actionsDisabled = input.required<boolean>();
  /** Card keys with an action in flight — disables that card's buttons
   *  while the stage/send resolves (#755). */
  readonly busyKeys = input<ReadonlySet<string>>(new Set<string>());
  /** Session-minted signal dedupe keys — a card whose mint key is in the
   *  set renders Paper disabled (#1952). */
  readonly mintedKeys = input<ReadonlySet<string>>(new Set<string>());
  /** Keys of cards in the session comparison set — drives each card's
   *  checkbox state (#2074). */
  readonly selectedKeys = input<ReadonlySet<string>>(new Set<string>());
  /** Card → the dedupe key its mint writes — exposed for the template's
   *  per-card papered binding. */
  protected readonly cardMintKey = cardMintKey;
  /** Card decision actions re-emitted for the page to dispatch. */
  readonly cardAction = output<GalleryCardAction>();

  /** Cards carrying at least one daily occurrence (D+W cards count in both).
   *  Counts read allOccurrences — the card's true content — so a timeframe
   *  filter doesn't zero out the opposite count while the card's chart can
   *  still draw those dots (#819 r2). */
  readonly dailyCount = computed(() =>
    this.group().cards.filter((c) => c.allOccurrences.some((o) => o.timeframe === SignalTimeframe.DAILY)).length,
  );
  readonly weeklyCount = computed(() =>
    this.group().cards.filter((c) => c.allOccurrences.some((o) => o.timeframe === SignalTimeframe.WEEKLY)).length,
  );
  readonly longCount = computed(() => this.group().cards.filter((c) => c.side === 'buy').length);
  readonly shortCount = computed(() => this.group().cards.filter((c) => c.side === 'sell').length);
}
