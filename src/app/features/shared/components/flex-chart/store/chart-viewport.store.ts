/**
 * Chart Viewport Store
 *
 * Per-instance NgRx Signal Store for a single FlexChartComponent.
 * Holds crosshair state, hover state, Y-axis viewport, and lifecycle state.
 *
 * The store is provided at the component level so each chart instance has
 * isolated state, while a page-level coordinator can still synchronize
 * crosshair values across chart instances.
 */

import { computed } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

/** Lifecycle of the Syncfusion chart wrapper */
export type ChartLifecycleState = 'initializing' | 'ready';

/** Y-axis viewport descriptor produced by the active scale strategy.
 *  Always a plain Double-axis min/max — axis units are price for linear,
 *  log10(price) for log (series data is transformed upstream). */
export interface ChartYAxisViewport {
  /** Axis minimum in axis units */
  min: number;
  /** Axis maximum in axis units */
  max: number;
}

/** State shape for the chart viewport store */
export interface ChartViewportState {
  /** Whether the mouse is currently over this chart */
  hovered: boolean;
  /** Crosshair date (from the chart under the mouse or a synced value) */
  crosshairDate: Date | null;
  /** Crosshair price (from the chart under the mouse or a synced value) */
  crosshairPrice: number | null;
  /** Current Y-axis viewport computed from the visible bars */
  yAxisViewport: ChartYAxisViewport | null;
  /** #1799 — the IV overlay axis's visible-window viewport, recomputed on
   *  every window move beside `yAxisViewport` (the price-axis fit does not
   *  reach named axes — without this the IV axis auto-ranges the whole
   *  dataSource once and never tracks the window). */
  ivYAxisViewport: ChartYAxisViewport | null;
  /** Round-price ticks drawn as gridlines in log mode — the single source for
   *  both the stripLine positions and the gutter label divs. */
  logTicks: number[];
  /** Current lifecycle state of the Syncfusion wrapper */
  lifecycle: ChartLifecycleState;
  /** Last recorded mouse Y pixel position for the hovered price overlay */
  hoveredPriceTop: number | null;
}

const initialState: ChartViewportState = {
  hovered: false,
  crosshairDate: null,
  crosshairPrice: null,
  yAxisViewport: null,
  ivYAxisViewport: null,
  logTicks: [],
  lifecycle: 'initializing',
  hoveredPriceTop: null,
};

export const ChartViewportStore = signalStore(
  withState(initialState),

  withComputed((state) => ({
    /** Formatted crosshair date string for the overlay label */
    crosshairDateLabel: computed(() => {
      const date = state.crosshairDate();
      if (!date) return null;
      return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }),

    /** Formatted crosshair price string for the overlay label */
    crosshairPriceLabel: computed(() => {
      const price = state.crosshairPrice();
      if (price === null) return null;
      return `$${Math.round(price).toLocaleString('en-US')}`;
    }),
  })),

  withMethods((state) => ({
    /** Mark whether the mouse is over this chart instance */
    setHovered(hovered: boolean): void {
      patchState(state, { hovered });
    },

    /** Set both crosshair values together (e.g., from a mouse move or sync event) */
    setCrosshair(date: Date | null, price: number | null): void {
      patchState(state, { crosshairDate: date, crosshairPrice: price });
    },

    /** Set only the crosshair date */
    setCrosshairDate(date: Date | null): void {
      patchState(state, { crosshairDate: date });
    },

    /** Set only the crosshair price */
    setCrosshairPrice(price: number | null): void {
      patchState(state, { crosshairPrice: price });
    },

    /** Clear the crosshair */
    clearCrosshair(): void {
      patchState(state, { crosshairDate: null, crosshairPrice: null });
    },

    /** Set the Y-axis viewport computed from the active scale strategy */
    setYAxisViewport(viewport: ChartYAxisViewport | null): void {
      patchState(state, { yAxisViewport: viewport });
    },

    /** #1799 — set the IV overlay axis's visible-window viewport (null =
     *  no IV data in the window → axis falls back to auto-range). */
    setIvYAxisViewport(viewport: ChartYAxisViewport | null): void {
      patchState(state, { ivYAxisViewport: viewport });
    },

    /** Set the round-price ticks for log-mode gridlines + gutter labels */
    setLogTicks(ticks: number[]): void {
      patchState(state, { logTicks: ticks });
    },

    /** Update the lifecycle state of the chart wrapper */
    setLifecycle(lifecycle: ChartLifecycleState): void {
      patchState(state, { lifecycle });
    },

    /** Set the last recorded mouse Y pixel position */
    setHoveredPriceTop(pixel: number | null): void {
      patchState(state, { hoveredPriceTop: pixel });
    },

    /** Reset per-dataset UI state (crosshair/hover/lifecycle). Deliberately does
     *  NOT clear yAxisViewport/logTicks — those are owned by the facade's zoom
     *  effect, which always writes a fresh viewport on dataset change; clearing
     *  them here would race that write (this reset runs after it).
     */
    resetViewport(): void {
      patchState(state, {
        hovered: false,
        crosshairDate: null,
        crosshairPrice: null,
        lifecycle: 'initializing',
        hoveredPriceTop: null,
      });
    },
  }))
);

export type ChartViewportStore = InstanceType<typeof ChartViewportStore>;
