/**
 * @topic #984 — ST Firestore Reorg (task #997)
 *
 * Pins the canonical `st-`-prefixed collection/doc paths and the path-helper
 * contract both BE (functions) and FE (Angular) consume via `@st/collections`.
 */
import {
  ST_BACKTEST_PERMUTATIONS_ROOT,
  ST_BACKTEST_RUNS_ROOT,
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
  ST_CONFIG_ROOT,
  ST_CONFIG_STATUS_DOC,
  SIGNAL_REVIEW_CONFIG_DOC,
  ST_JOBS_SUBCOLLECTION_NAME,
  ST_OPTIONS_ANALYSIS_RESULTS_ROOT,
  ST_OPTIONS_CONTRACT_LISTS_ROOT,
  ST_OPTIONS_REPLAY_RUNS_ROOT,
  ST_ORDER_TICKETS_ROOT,
  ST_PAPER_TRADING_ROOT,
  ST_PORTFOLIO_ROOT,
  ST_POSITION_GROUPS_ROOT,
  ST_RUNS_ROOT,
  ST_SCANNER_LATEST_RUNS_ANCHOR,
  ST_SCANNER_PROPOSALS_ANCHOR,
  ST_SCANNER_ROOT,
  ST_SIGNALS_ROOT,
  ST_STRATEGY_INSTANCES_ROOT,
  ST_SYMBOL_LISTS_ROOT,
  ST_SYMBOLS_ROOT,
  StPaperTradingKind,
  StPortfolioKind,
  stRunJobsPath,
  stRunJobDocPath,
  stPaperTradingDocPath,
  stPaperTradingItemsPath,
  stPortfolioDocPath,
  stPortfolioItemsPath,
  stScannerLatestRunDocPath,
  stScannerLatestRunsPath,
  stScannerProposalDocPath,
  stScannerProposalsPath,
  stOptionsContractListDocId,
  stOptionsAnalysisResultDocId,
  stConfigDocPath,
  stOrderTicketDocPath,
  stStrategyInstanceDocPath,
  stPositionGroupDocPath,
  stSymbolListDocPath,
} from './st-collections';
import {
  analysisDatasetDocPath,
  analysisDatasetGcsPath,
  analysisSliceDocPath,
} from './paper-trading-ids';
import type { StOptionsEnabledSymbolsDoc } from './st-collections';
import {
  PaperTradingKind,
} from './paper-trading-ids';
import {
  PORTFOLIO_ATTRIBUTIONS_COLLECTION,
  PORTFOLIO_BUCKETS_COLLECTION,
} from './portfolio-allocation-ids';

const FLAT_ROOTS = [
  ST_SYMBOLS_ROOT,
  ST_SIGNALS_ROOT,
  ST_RUNS_ROOT,
  ST_ORDER_TICKETS_ROOT,
  ST_POSITION_GROUPS_ROOT,
  ST_STRATEGY_INSTANCES_ROOT,
  ST_CONFIG_ROOT,
  ST_SYMBOL_LISTS_ROOT,
  ST_BACKTEST_RUNS_ROOT,
  ST_BACKTEST_PERMUTATIONS_ROOT,
  ST_OPTIONS_REPLAY_RUNS_ROOT,
  ST_OPTIONS_CONTRACT_LISTS_ROOT,
  ST_OPTIONS_ANALYSIS_RESULTS_ROOT,
] as const;

const ANCHORED_ROOTS = [ST_PAPER_TRADING_ROOT, ST_PORTFOLIO_ROOT, ST_SCANNER_ROOT] as const;

describe('st-collections roots', () => {
  it('exposes the canonical flat roots', () => {
    expect(ST_SYMBOLS_ROOT).toBe('st-symbols');
    expect(ST_SIGNALS_ROOT).toBe('st-signals');
    expect(ST_RUNS_ROOT).toBe('st-runs');
    expect(ST_ORDER_TICKETS_ROOT).toBe('st-order-tickets');
    expect(ST_POSITION_GROUPS_ROOT).toBe('st-position-groups');
    expect(ST_STRATEGY_INSTANCES_ROOT).toBe('st-strategy-instances');
    expect(ST_CONFIG_ROOT).toBe('st-config');
    expect(ST_SYMBOL_LISTS_ROOT).toBe('st-symbol-lists');
    expect(ST_BACKTEST_RUNS_ROOT).toBe('st-backtest-runs');
    expect(ST_BACKTEST_PERMUTATIONS_ROOT).toBe('st-backtest-permutations');
    expect(ST_OPTIONS_REPLAY_RUNS_ROOT).toBe('st-options-replay-runs');
    expect(ST_OPTIONS_CONTRACT_LISTS_ROOT).toBe('st-options-contract-lists');
    expect(ST_OPTIONS_ANALYSIS_RESULTS_ROOT).toBe('st-options-analysis-results');
  });

  it('pins renamed singleton ids (legacy current → status; jobs subcollection)', () => {
    expect(ST_CONFIG_STATUS_DOC).toBe('status');
    expect(ST_JOBS_SUBCOLLECTION_NAME).toBe('jobs');
  });

  it('pins the signal-review st-config doc id (Thread #1117)', () => {
    expect(SIGNAL_REVIEW_CONFIG_DOC).toBe('signalReview');
    // A st-config doc id is a single path segment — never a path.
    expect(SIGNAL_REVIEW_CONFIG_DOC.split('/')).toHaveLength(1);
  });

  it('flat roots are single path segments (collection paths)', () => {
    for (const root of FLAT_ROOTS) {
      expect(root.split('/')).toHaveLength(1);
      expect(root.startsWith('st-')).toBe(true);
    }
  });

  it('anchored roots are single path segments', () => {
    for (const root of ANCHORED_ROOTS) {
      expect(root.split('/')).toHaveLength(1);
      expect(root.startsWith('st-')).toBe(true);
    }
  });
});

describe('st-runs jobs path', () => {
  it('stRunJobsPath builds the jobs subcollection path', () => {
    expect(stRunJobsPath('run-abc')).toBe('st-runs/run-abc/jobs');
  });

  it('stRunJobsPath yields an odd segment count (collection path)', () => {
    expect(stRunJobsPath('run-abc').split('/').length % 2).toBe(1);
  });

  it('stRunJobDocPath builds a doc path (even segments)', () => {
    expect(stRunJobDocPath('run-abc', 'ADPT')).toBe('st-runs/run-abc/jobs/ADPT');
    expect(stRunJobDocPath('run-abc', 'ADPT').split('/').length % 2).toBe(0);
  });

  it('stRunJobDocPath uppercases the symbol', () => {
    expect(stRunJobDocPath('run-abc', 'adpt')).toBe('st-runs/run-abc/jobs/ADPT');
  });
});

describe('st-paper-trading anchored paths', () => {
  it('maps each kind to its anchor', () => {
    expect(stPaperTradingItemsPath(StPaperTradingKind.ACCOUNT)).toBe('st-paper-trading/accounts/items');
    expect(stPaperTradingItemsPath(StPaperTradingKind.TRADE)).toBe('st-paper-trading/trades/items');
    expect(stPaperTradingItemsPath(StPaperTradingKind.STATS)).toBe('st-paper-trading/stats/items');
    expect(stPaperTradingItemsPath(StPaperTradingKind.RAW_QUOTE)).toBe('st-paper-trading/raw-quotes/items');
    expect(stPaperTradingItemsPath(StPaperTradingKind.ANALYSIS_DATASET)).toBe('st-paper-trading/analysis-datasets/items');
    expect(stPaperTradingItemsPath(StPaperTradingKind.ANALYSIS_SLICE)).toBe('st-paper-trading/analysis-slices/items');
    // #1805 — rejections ride the same anchored seam as claims.
    expect(stPaperTradingItemsPath(StPaperTradingKind.SIGNAL_REJECTION)).toBe('st-paper-trading/signal-rejections/items');
  });

  it('carries exactly the migrated kind set (instances/cohorts moved out)', () => {
    expect(Object.values(StPaperTradingKind).sort()).toEqual([
      'account',
      'analysis-dataset',
      'analysis-slice',
      'raw-quote',
      'signal-rejection',
      'stats',
      'trade',
    ]);
  });

  it('accepts legacy PaperTradingKind values cast-free for dual-write code', () => {
    expect(stPaperTradingItemsPath(PaperTradingKind.TRADE)).toBe('st-paper-trading/trades/items');
    expect(stPaperTradingItemsPath(PaperTradingKind.ACCOUNT)).toBe('st-paper-trading/accounts/items');
  });

  it('throws for kinds with no st-paper-trading anchor (instance/cohort)', () => {
    expect(() => stPaperTradingItemsPath(PaperTradingKind.INSTANCE)).toThrow(/no anchor/);
    // #1661 — PaperTradingKind.COHORT is deleted outright: 'cohort' can
    // only arrive as a runtime string and is rejected by the own-property check.
  });

  it('throws for non-member strings incl. Object.prototype names', () => {
    // 'toString' is truthy via prototype lookup — must not build a path.
    expect(() => stPaperTradingItemsPath('toString' as StPaperTradingKind)).toThrow(/no anchor/);
  });

  it('st- paths mirror the pre-#1661 legacy anchors (drift pin)', () => {
    const LEGACY_ANCHORS: Record<string, string> = {
      account: 'accounts',
      trade: 'trades',
      stats: 'stats',
      'raw-quote': 'raw-quotes',
      'analysis-dataset': 'analysis-datasets',
      'analysis-slice': 'analysis-slices',
      'signal-rejection': 'signal-rejections',
    };
    for (const kind of Object.values(StPaperTradingKind)) {
      expect(stPaperTradingItemsPath(kind)).toBe(`st-paper-trading/${LEGACY_ANCHORS[kind]}/items`);
    }
    expect(stPortfolioItemsPath(StPortfolioKind.BUCKET)).toBe(
      PORTFOLIO_BUCKETS_COLLECTION.replace('portfolio/', 'st-portfolio/'),
    );
    expect(stPortfolioItemsPath(StPortfolioKind.ATTRIBUTION)).toBe(
      PORTFOLIO_ATTRIBUTIONS_COLLECTION.replace('portfolio/', 'st-portfolio/'),
    );
  });

  it('items paths are collection paths (odd segments), doc paths even', () => {
    for (const kind of Object.values(StPaperTradingKind)) {
      expect(stPaperTradingItemsPath(kind).split('/').length % 2).toBe(1);
      expect(stPaperTradingDocPath(kind, 'doc-1').split('/').length % 2).toBe(0);
    }
    expect(stPaperTradingDocPath(StPaperTradingKind.TRADE, 'ADPT-260927-sig-EQ-01')).toBe(
      'st-paper-trading/trades/items/ADPT-260927-sig-EQ-01',
    );
  });

  it('refuses unusable doc ids — no literal-undefined/garbage docs can be built (#1774)', () => {
    // Stored docs never persist `id` — every path interpolates a caller
    // value; an undefined one minted the real 'undefined' trades doc.
    for (const bad of [
      undefined, null, '', '   ', 'undefined', 'null', 'NaN', '[object Object]', 'a/b',
    ] as const) {
      expect(() =>
        stPaperTradingDocPath(StPaperTradingKind.TRADE, bad as string),
      ).toThrow(/unusable doc id/);
    }
    expect(() =>
      stPaperTradingDocPath(StPaperTradingKind.TRADE, 'doc-1'),
    ).not.toThrow();
  });
});

describe('st-portfolio anchored paths', () => {
  it('maps each kind to its anchor', () => {
    expect(stPortfolioItemsPath(StPortfolioKind.BUCKET)).toBe('st-portfolio/buckets/items');
    expect(stPortfolioItemsPath(StPortfolioKind.ATTRIBUTION)).toBe('st-portfolio/attributions/items');
  });

  it('items paths are collection paths (odd segments), doc paths even', () => {
    for (const kind of Object.values(StPortfolioKind)) {
      expect(stPortfolioItemsPath(kind).split('/').length % 2).toBe(1);
      expect(stPortfolioDocPath(kind, 'doc-1').split('/').length % 2).toBe(0);
    }
    expect(stPortfolioDocPath(StPortfolioKind.BUCKET, 'bucket-1')).toBe(
      'st-portfolio/buckets/items/bucket-1',
    );
  });

  it('throws for non-member strings (plural anchor is not a kind)', () => {
    expect(() => stPortfolioItemsPath('buckets' as StPortfolioKind)).toThrow(/no anchor/);
  });
});

describe('st-scanner anchored paths', () => {
  it('exposes the root and proposals anchor', () => {
    expect(ST_SCANNER_ROOT).toBe('st-scanner');
    expect(ST_SCANNER_PROPOSALS_ANCHOR).toBe('proposals');
  });

  it('stScannerProposalsPath builds the items collection path (odd segments)', () => {
    expect(stScannerProposalsPath()).toBe('st-scanner/proposals/items');
    expect(stScannerProposalsPath().split('/').length % 2).toBe(1);
  });

  it('stScannerProposalDocPath builds a doc path (even segments)', () => {
    expect(stScannerProposalDocPath('prop-1')).toBe('st-scanner/proposals/items/prop-1');
    expect(stScannerProposalDocPath('prop-1').split('/').length % 2).toBe(0);
  });

  it('exposes the latest-runs anchor (#1232/#1254)', () => {
    expect(ST_SCANNER_LATEST_RUNS_ANCHOR).toBe('latest-runs');
  });

  it('stScannerLatestRunsPath builds the items collection path (odd segments)', () => {
    expect(stScannerLatestRunsPath()).toBe('st-scanner/latest-runs/items');
    expect(stScannerLatestRunsPath().split('/').length % 2).toBe(1);
  });

  it('stScannerLatestRunDocPath builds a recipeId doc path (even segments)', () => {
    expect(stScannerLatestRunDocPath('quality-large')).toBe(
      'st-scanner/latest-runs/items/quality-large',
    );
    expect(stScannerLatestRunDocPath('quality-large').split('/').length % 2).toBe(0);
  });
});

describe('st-config options-enabled mirror doc (#1831)', () => {
  it('pins the optionsEnabledSymbols doc id', () => {
    expect(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC).toBe('optionsEnabledSymbols');
    // A st-config doc id is a single path segment — never a path.
    expect(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC.split('/')).toHaveLength(1);
  });

  it('stConfigDocPath composes the singleton doc path (even segments)', () => {
    expect(stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC)).toBe(
      'st-config/optionsEnabledSymbols',
    );
    expect(
      stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC).split('/').length % 2,
    ).toBe(0);
  });

  it('StOptionsEnabledSymbolsDoc carries the mirror shape', () => {
    const doc = {
      symbols: ['AAPL', 'MSFT', 'QQQ'],
      updatedAt: '2026-12-07T00:00:00Z',
      source: 'sa-reconcile',
    } satisfies StOptionsEnabledSymbolsDoc;
    expect(doc.symbols).toContain('QQQ');
    expect(doc.source).toBe('sa-reconcile');
  });
});

describe('st-options selection-replay doc ids', () => {
  it('stOptionsContractListDocId IS the runId — run and list are 1:1 (#1430)', () => {
    expect(stOptionsContractListDocId('or-abc123_SPY')).toBe('or-abc123_SPY');
  });
});

describe('st-options analysis-result doc ids (#1368)', () => {
  it('stOptionsAnalysisResultDocId builds {contractListDocId}_{exitId}', () => {
    expect(stOptionsAnalysisResultDocId('or-abc123_QQQ', 'target-90')).toBe(
      'or-abc123_QQQ_target-90',
    );
  });

  it('composes a single-segment doc id (no path separators)', () => {
    const docId = stOptionsAnalysisResultDocId('or-abc123_QQQ', 'expiry');
    expect(docId.includes('/')).toBe(false);
  });
});

describe('doc-id floor across every id-interpolating builder (#1975)', () => {
  // Every `${itemsPath}/${id}` builder shares the #1774 hole: an
  // undefined/garbage caller id mints a literal 'undefined' doc. The
  // assertStDocId floor must sit inside each builder, not at call sites.
  const BAD_IDS = [
    undefined, null, '', '   ', 'undefined', 'null', 'NaN', '[object Object]', 'a/b',
  ] as const;

  const BUILDERS: ReadonlyArray<[string, (id: string) => string]> = [
    ['stConfigDocPath', (id) => stConfigDocPath(id)],
    ['stRunJobDocPath.runId', (id) => stRunJobDocPath(id, 'SPY')],
    ['stRunJobDocPath.symbol', (id) => stRunJobDocPath('run-1', id)],
    ['stPortfolioDocPath', (id) => stPortfolioDocPath(StPortfolioKind.BUCKET, id)],
    ['stScannerProposalDocPath', (id) => stScannerProposalDocPath(id)],
    ['stScannerLatestRunDocPath', (id) => stScannerLatestRunDocPath(id)],
    ['stRunJobsPath.runId', (id) => stRunJobsPath(id)],
    ['stOrderTicketDocPath', (id) => stOrderTicketDocPath(id)],
    ['stStrategyInstanceDocPath', (id) => stStrategyInstanceDocPath(id)],
    ['stPositionGroupDocPath', (id) => stPositionGroupDocPath(id)],
    ['stSymbolListDocPath.ownerUid', (id) => stSymbolListDocPath(id, 'list-1')],
    ['stSymbolListDocPath.listKey', (id) => stSymbolListDocPath('uid-1', id)],
    ['analysisDatasetDocPath', (id) => analysisDatasetDocPath(id)],
    ['analysisSliceDocPath', (id) => analysisSliceDocPath(id)],
    ['analysisDatasetGcsPath', (id) => analysisDatasetGcsPath(id)],
  ];

  for (const [name, build] of BUILDERS) {
    it(`${name} refuses unusable ids`, () => {
      for (const bad of BAD_IDS) {
        expect(() => build(bad as string)).toThrow(/unusable doc id/);
      }
    });
  }

  it('stOrderTicketDocPath composes st-order-tickets/{id} (even segments)', () => {
    expect(stOrderTicketDocPath('pap_abc-123')).toBe('st-order-tickets/pap_abc-123');
  });

  it('new flat-root builders compose their paths', () => {
    expect(stStrategyInstanceDocPath('inst-1')).toBe('st-strategy-instances/inst-1');
    expect(stPositionGroupDocPath('grp-1')).toBe('st-position-groups/grp-1');
    expect(stSymbolListDocPath('uid-1', 'list-1')).toBe('st-symbol-lists/uid-1_list-1');
  });

  it('analysis doc-path builders compose the anchored items path', () => {
    expect(analysisDatasetDocPath('ds-1')).toBe(
      'st-paper-trading/analysis-datasets/items/ds-1',
    );
    expect(analysisSliceDocPath('sl-1')).toBe(
      'st-paper-trading/analysis-slices/items/sl-1',
    );
  });
});
