/**
 * Functions: Partner types
 * Options contract DTOs are shared via @options-contract/contracts
 * (shared/options-contract-contracts.ts) and re-exported below.
 */

/** Public DTO for tracked symbols returned by partner-backed callable.
 *  Mirrors the upstream/tracked-symbols document shape so we can persist
 *  consistent docs into `symbol-data`.
 */
export interface TrackedSymbolDTO {
  symbol: string;
  name?: string;
  supported?: boolean;
  isBaseline?: boolean;
  currency?: string;
  region?: string;
  timezone?: string;
  type?: string;
  marketOpen?: string;
  marketClose?: string;
  matchScore?: string;
}

/** Response shape for getTrackedSymbols callable. */
export interface GetTrackedSymbolsResponse {
  items: TrackedSymbolDTO[];
  cached: boolean;
  updatedAt?: number;
}

/** Partner function endpoint path segments. */
export enum PartnerEndpointPath {
  TRACKED_SYMBOLS = 'partnerListTrackedSymbolsV2',
  TIME_SERIES = 'partnerTimeSeriesV2',
  MARKET_HOLIDAYS = 'partnerMarketHolidays',
  INTRADAY_SNAPSHOT = 'partnerIntradaySnapshotV2',
  COMPANY_OVERVIEW = 'partnerCompanyOverviewV2',
  HISTORICAL_OPTIONS = 'partnerHistoricalOptionsV2',
  HISTORICAL_OPTIONS_CONTRACT_V2 = 'partnerHistoricalOptionsContractV2',
  LIST_CONTRACTS_V2 = 'partnerListContractsV2',
  CONTRACT_CATALOG_V2 = 'partnerContractCatalogV2',
  CONTRACT_AVAILABILITY_V1 = 'partnerContractAvailabilityV1',
  SPREAD_TIME_SERIES_BATCH = 'partnerSpreadTimeSeriesBatch',
  REALTIME_OPTIONS = 'partnerRealtimeOptions',
  IV_METRICS_V2 = 'partnerIvMetricsV2',
  IV_RANK_V2 = 'partnerIvRankV2',
  /** SA "add to tracked" endpoint — as-built contract confirmed in
   *  av-proxy-api/docs/partner/add-tracked-symbol-endpoint.md (#1839;
   *  shipped as V2, not the requested partnerAddTrackedSymbol). */
  ADD_TRACKED_SYMBOL = 'partnerAddTrackedSymbolV2',
}

/** Request body for partnerAddTrackedSymbolV2 (#1778). */
export interface PartnerAddTrackedSymbolRequest {
  symbol: string;
  source: string;
}

/** Raw response from partnerAddTrackedSymbolV2 — status is ACCEPTED /
 *  ALREADY_TRACKED / REACTIVATED on 2xx (all ok:true; the proxy folds
 *  them into its thin union), error+code on non-2xx. */
export interface PartnerAddTrackedSymbolResponse {
  ok?: boolean;
  status?: string;
  error?: string;
  code?: string;
  reason?: string;
}

export { OptionType } from '@options/common';

import type {
  HistoricalOptionContract,
  HistoricalOptionsAnalysisSummary,
  HistoricalOptionsExpirationGroup,
  HistoricalOptionsStrikeGroup,
} from '@options-contract/contracts';

/** Response shape for partnerHistoricalOptionsV2 endpoint. */
export interface PartnerHistoricalOptionsResponse {
  ok: boolean;
  symbol: string;
  date: string | null;
  source: string;
  endpoint: string;
  data: {
    endpoint?: string;
    message?: string;
    data: HistoricalOptionContract[];
  };
  analysis: {
    summary: HistoricalOptionsAnalysisSummary;
    expirations: HistoricalOptionsExpirationGroup[];
    strikes: HistoricalOptionsStrikeGroup[];
  };
  timestamp: string;
  processingTimeMs: number;
}

export type {
  HistoricalOptionsContractV2Observation,
  PartnerHistoricalOptionsContractV2Response,
  GetHistoricalOptionsContractRequest,
  ListContractsV2Contract,
  PartnerListContractsV2Response,
  GetListContractsRequest,
  ContractLatestSnapshot,
  ContractCatalogEntry,
  ContractCatalogResponse,
  ContractAvailabilityEntry,
  ContractAvailabilityRequest,
  ContractAvailabilityResponse,
  ContractAvailabilityLatestSnapshot,
  ContractSummaryResponse,
  QueryContractCatalogRequest,
  HistoricalOptionContract,
  HistoricalOptionsAnalysisSummary,
  HistoricalOptionsExpirationGroup,
  HistoricalOptionsStrikeGroup,
  GetHistoricalOptionsChainRequest,
  GetHistoricalOptionsChainResponse,
} from '@options-contract/contracts';

export type {
  IvMetricsRequest,
  IvMetricsRow,
  IvMetricsResponse,
  IvRankRequest,
  IvRankRow,
  IvRankResponse,
  IvRankSortField,
  IvRankDirection,
  GetIvMetricsRequest,
  GetIvRankRequest,
} from '@iv-metrics/contracts';

/** Raw AV data fields from company overview — all values are strings. */
export interface PartnerOverviewData extends Record<string, string> {}

/** Response shape for partnerCompanyOverviewV2 endpoint. */
export interface PartnerCompanyOverviewResponse {
  ok: boolean;
  symbol: string;
  data: PartnerOverviewData;
  metadata: {
    lastUpdated: string;
    nextUpdate: string;
    ttlSeconds: number;
    vendor: string;
    endpoint: string;
  };
  timestamp: string;
  processingTimeMs: number;
}

/** RS calculation phase for a day's value. */
export enum RsPhase {
  PRE = 'pre',
  POST = 'post',
}

export enum MarketHolidayStatus {
  CLOSED = 'closed',
  EARLY_CLOSE = 'early_close',
}

export interface MarketHolidayItem {
  name: string;
  date: string; // YYYY-MM-DD
  status: MarketHolidayStatus;
  earlyCloseEt?: string;
  notes?: string;
}

export interface PartnerMarketHolidaysResponse {
  ok: boolean;
  year: string;
  holidays: MarketHolidayItem[];
  processingTimeMs?: number;
  timestamp?: string;
}

/** Intraday snapshot item from partnerIntradaySnapshotV2 endpoint. */
export interface IntradaySnapshotItem {
  symbol: string;
  ip: number;      // Latest intraday price
  ipc: number;     // Intraday change %
  io: number;      // Epoch ms timestamp
  it: string;      // Time string (e.g., "10:30")
  ic: number;      // Intraday change $
}

/** Response shape for partnerIntradaySnapshotV2 endpoint. */
export interface PartnerIntradaySnapshotResponse {
  ok: true;
  marketDate: string;
  count: number;
  snapshots: IntradaySnapshotItem[];
}

/** Response shape for partnerListTrackedSymbolsV2 endpoint. */
export interface PartnerListTrackedSymbolsResponse {
  ok: true;
  count: number;
  symbols: string[];  // Just the symbol strings
  timestamp?: string;
}

// PhasePreference removed: selection is fixed by rubric (historical: POST-only; today: POST else PRE)
