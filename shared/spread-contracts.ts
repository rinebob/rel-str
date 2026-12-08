/**
 * All spread-specific types, enums, and request/response interfaces.
 * Pure type definitions with no runtime dependencies — importable by both
 * the Firebase functions backend and the Angular frontend.
 *
 * The SA response/batch shapes below mirror av-proxy-api's
 * spread-request.types.ts verbatim (verified 2026-12-08) — values are
 * formatted strings, matching the contract V2 convention.
 *
 * The LEGACY section keeps the shapes consumed only by the retiring
 * spread-chart page / run infra — deleted alongside them (#1889, #1893).
 */

import { OptionType } from './options-common';

// ── Enums ──────────────────────────────────────

export enum SpreadType {
  VERTICAL = 'vertical',
  STRADDLE = 'straddle',
  STRANGLE = 'strangle',
  IRON_CONDOR = 'iron_condor',
  /** @deprecated SA's validator accepts only the four named shapes — kept
   *  until the legacy builder/dialog is deleted. */
  CUSTOM = 'custom',
}

export enum DebitOrCredit {
  DEBIT = 'debit',
  CREDIT = 'credit',
}

/** @deprecated Legacy spread-chart staging — deleted with spread-viewer.store (#1893). */
export enum SpreadStatus {
  PENDING = 'pending',
  LOADING = 'loading',
  LOADED = 'loaded',
  ERROR = 'error',
}

// ── Spread Definition (request — sent to SA) ────

export interface SpreadLeg {
  optionType: OptionType;
  strike: number;
  expiration: string;
  direction: 'long' | 'short';
}

export interface SpreadDefinition {
  spreadType: SpreadType;
  symbol: string;
  legs: SpreadLeg[];
  /** FE-side position-entry anchor — NOT part of SA's SpreadRequest;
   *  callers must strip it before POSTing to the partner endpoint. */
  entryDate?: string;
  startDate?: string;
  endDate?: string;
}

// ── SA Response Types (single spread) ──────────

export interface LegObservation {
  date: string;
  mark: string;
}

export interface SpreadLegResponse {
  contractID: string;
  expiration: string;
  strike: number;
  optionType: OptionType;
  direction: 'long' | 'short';
  firstObserved: string;
  lastObserved: string;
  series: LegObservation[];
}

export interface SpreadObservation {
  date: string;
  /** Composed spread mark: Σ signed leg marks — the observed close. */
  mark: string;
  /** Composed package bid/ask — present all-or-nothing per date. */
  bid?: string;
  ask?: string;
  delta: string;
  gamma: string;
  theta: string;
  vega: string;
  rho: string;
  /** BSM-interpolated OHLC — all-or-nothing per observation. */
  open?: string;
  high?: string;
  low?: string;
  /** @deprecated Legacy numeric field — SA v2 emits `mark` (string); kept
   *  until the retiring spread-chart page is deleted (#1893). */
  price?: number;
}

/** Envelope fields describing the interpolated-OHLC pass. */
export interface SpreadOhlcEnvelope {
  ohlcMethod: 'interpolated';
  ohlcDisclaimer: string;
  /** Length bucket — calendar days from first all-legs-observable date to
   *  the shared leg expiration ('—' when underivable). */
  contractLength: string;
}

export interface SpreadTimeSeriesResponse extends SpreadOhlcEnvelope {
  ok: true;
  spreadType: SpreadType;
  symbol: string;
  debitOrCredit: DebitOrCredit;
  startDate: string;
  endDate: string;
  gaps: string[];
  legs: SpreadLegResponse[];
  series: SpreadObservation[];
}

// ── SA Batch endpoint (partnerSpreadTimeSeriesBatch) ──

export enum SpreadErrorCode {
  BAD_REQUEST = 'BAD_REQUEST',
  FORBIDDEN = 'FORBIDDEN',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  METHOD_NOT_ALLOWED = 'METHOD_NOT_ALLOWED',
  OPTIONS_NOT_ENABLED = 'OPTIONS_NOT_ENABLED',
  RESPONSE_TOO_LARGE = 'RESPONSE_TOO_LARGE',
  NOT_FOUND = 'NOT_FOUND',
}

export interface SpreadBatchRequest {
  spreads: SpreadDefinition[];
  startDate?: string;
  endDate?: string;
}

/** Per-spread success — series only, no leg series (SA omits legs in batch
 *  mode to keep the payload small). */
export interface SpreadBatchItemSuccess extends SpreadOhlcEnvelope {
  ok: true;
  index: number;
  spreadType: SpreadType;
  symbol: string;
  debitOrCredit: DebitOrCredit;
  startDate: string;
  endDate: string;
  gaps: string[];
  series: SpreadObservation[];
}

export interface SpreadBatchItemFailure {
  ok: false;
  index: number;
  error: string;
  code: SpreadErrorCode;
}

export type SpreadBatchItem = SpreadBatchItemSuccess | SpreadBatchItemFailure;

export interface SpreadBatchResponse {
  ok: true;
  total: number;
  succeeded: number;
  failed: number;
  results: SpreadBatchItem[];
}

/** Top-level failure envelope (400/405/413/500) — no `results`. */
export interface SpreadBatchErrorResponse {
  ok: false;
  error: string;
  code: SpreadErrorCode;
  timestamp: string;
}

// ── LEGACY — consumed only by the retiring spread page/run infra ──

/** @deprecated Legacy runtime type — replaced by the plotted-contract
 *  record; deleted with spread-viewer.store (#1893). */
export interface Spread extends SpreadDefinition {
  id: string;
  status: SpreadStatus;
  series?: SpreadObservation[];
  debitOrCredit?: DebitOrCredit;
  gaps?: string[];
  legMetadata?: LegMetadata[];
  error?: string;
}

/** @deprecated Superseded by `SpreadLegResponse`. */
export interface LegMetadata {
  contractID: string;
  optionType: OptionType;
  strike: number;
  expiration: string;
  direction: 'long' | 'short';
  firstObserved?: string;
  lastObserved?: string;
}

/** @deprecated Run infra — deleted with the orchestrator (#1889). */
export interface SubmitSpreadRunRequest {
  spreads: SpreadDefinition[];
}

/** @deprecated Run infra — deleted with the orchestrator (#1889). */
export interface SubmitSpreadRunResponse {
  runId: string;
}

/** @deprecated Run infra — deleted with the worker (#1889). */
export enum SpreadRunStatus {
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETE = 'COMPLETE',
  PARTIAL = 'PARTIAL',
  FAILED = 'FAILED',
}

/** @deprecated Run infra — deleted with the worker (#1889). */
export enum SpreadJobStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  SUCCESS = 'SUCCESS',
  TRANSIENT_FAILURE = 'TRANSIENT_FAILURE',
  PERMANENT_FAILURE = 'PERMANENT_FAILURE',
}

/** @deprecated `spread-lists` is a dead collection — deleted with
 *  spread-list.service (#1893). */
export interface SpreadListDoc {
  id?: string;
  userId: string;
  name: string;
  spreads: SpreadDefinition[];
  createdAt: unknown;
  updatedAt: unknown;
}
