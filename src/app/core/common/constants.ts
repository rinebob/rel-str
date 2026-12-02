/** @topic #108 — Options Position Strategy Engine */
import { AppRoutes, NavItem, NavSection, PageInfo } from "./interfaces";

/** Workflow-ordered sidenav sections — the Journey Navigation data
 *  model (#660/#700). Groups match the PRD Sidenav Groups table; the
 *  empty-label section is the unlabeled tail. Auth items are NOT data —
 *  the shell renders them by auth state (T3). Dev surfaces live in the
 *  Tools ▸ Dev submenu; retired/legacy routes stay URL-reachable but
 *  absent here. */
export const NAV_SECTIONS: NavSection[] = [
    {
        label: 'Portfolio',
        items: [
            { name: 'portfolio-dashboard', text: 'Portfolio Dashboard', href: 'portfolio' },
            { name: 'portfolio-allocation', text: 'Portfolio Allocation', href: 'portfolio/allocation' },
        ],
    },
    {
        label: 'Signals',
        items: [
            { name: 'run-dashboard', text: 'Runs', href: 'signals/runs' },
            { name: 'signal-review', text: 'Signal Review', href: 'signals/review' },
            { name: 'symbol-review', text: 'Symbol Review', href: 'signals/symbol-review' },
            { name: 'chart-view', text: 'Chart View', href: 'trading/chart-view' },
        ],
    },
    {
        label: 'Trading',
        items: [
            { name: 'signal-gallery', text: 'Gallery', href: 'trading/gallery' },
            { name: 'signal-order', text: 'Live', href: 'trading/live' },
            { name: 'paper-trading', text: 'Paper', href: 'trading/paper' },
            { name: 'trade-analysis', text: 'Analysis', href: 'trading/analysis' },
            { name: 'scanner', text: 'Scanner', href: 'trading/scanner' },
        ],
    },
    {
        label: 'Options',
        items: [
            { name: 'option-chain', text: 'Chain', href: 'options/chain' },
            { name: 'option-chain-pct-change', text: '% Change', href: 'options/pct-change' },
            { name: 'option-chart', text: 'Chart', href: 'options/chart' },
            { name: 'spread-chart', text: 'Spread Chart', href: 'options/spread-chart' },
            { name: 'options-strategy-dashboard', text: 'Strategy Dashboard', href: 'options/strategy-dashboard' },
            { name: 'strategy-manage', text: 'Manage', href: 'options/strategy/manage' },
            { name: 'strategy-backtest', text: 'Backtest', href: 'options/strategy/backtest' },
            { name: 'iv-rank', text: 'IV Rank', href: 'options/iv-rank' },
        ],
    },
    {
        label: 'Analysis',
        items: [
            { name: 'swing-analysis', text: 'Swing Analysis', href: 'analysis/swings' },
        ],
    },
    {
        label: 'Tools',
        items: [
            { name: 'rh-account-inquiry', text: 'Account Inquiry', href: 'tools/account' },
            { name: 'topic-viewer', text: 'Topic Viewer', href: 'tools/topic-viewer' },
            {
                name: 'dev-menu', text: 'Dev', href: '',
                children: [
                    { name: 'flex-chart-sandbox', text: 'Flex Chart Sandbox', href: 'dev/flex-chart' },
                    { name: 'dev-gallery', text: 'Gallery (Dev)', href: 'dev/gallery' },
                    { name: 'dev-screenshot', text: 'Screenshot (Dev)', href: 'dev/screenshot' },
                    { name: 'ds-gallery', text: 'DS Gallery (Dev)', href: 'dev/ds' },
                    { name: 'ds-elements', text: 'DS Elements (Dev)', href: 'dev/ds-elements' },
                ],
            },
        ],
    },
    {
        label: '',
        items: [
            { name: 'dashboard-v3', text: 'Dashboard V3', href: 'dashboard-v3' },
        ],
    },
];

/** Flat view of NAV_SECTIONS — kept for consumers that still iterate a
 *  flat list (sidenav until T3; several specs). Submenu triggers (e.g.
 *  Dev) are not destinations; their children flatten in their place.
 *  Single source of truth is NAV_SECTIONS; do not extend this list
 *  directly. */
export const NAV_MENU_ITEMS: NavItem[] = NAV_SECTIONS.flatMap(
    (s) => s.items.flatMap((i) => i.children ?? [i]),
);

/** Signed-out sidenav content — auth actions only. Every href MUST resolve
 *  to an unguarded route (no canActivate); nav-sections.spec pins that
 *  invariant. Kept out of NAV_SECTIONS/NAV_MENU_ITEMS: auth items are shell
 *  state, not feature nav (#701/#740). */
export const SIGNED_OUT_SECTIONS: NavSection[] = [
    {
        label: '',
        items: [
            { name: 'login', text: 'Log in', href: 'login' },
            { name: 'signup', text: 'Sign up', href: 'signup' },
        ],
    },
];

/** Page identity registry — the single source for what the global header
 *  shows per route (#823). `icon` is a Material Icons ligature name — the
 *  font loaded by index.html (legacy set, not Material Symbols).
 *  `Record<AppRoutes, …>` makes coverage exhaustive
 *  at compile time: adding an AppRoutes member without a PAGE_INFO entry
 *  fails the build; core-routes.spec additionally pins non-empty fields.
 *  The header resolves the joined route path against these keys by
 *  longest-prefix match, so nested children inherit ancestor identity.
 *  Redirect-only members (CHART, LOGOUT) carry dormant entries — their
 *  targets' identity wins on arrival. */
export const PAGE_INFO: Record<AppRoutes, PageInfo> = {
    [AppRoutes.LOGIN]:                        { title: 'Log in',                     icon: 'login' },
    [AppRoutes.LOGOUT]:                       { title: 'Log out',                    icon: 'logout' },
    [AppRoutes.DASHBOARD]:                    { title: 'Dashboard',                  icon: 'dashboard' },
    [AppRoutes.DASHBOARD_V2]:                 { title: 'Dashboard V2',               icon: 'dashboard' },
    [AppRoutes.DASHBOARD_V3]:                 { title: 'Dashboard V3',               icon: 'dashboard' },
    [AppRoutes.DOCUMENTATION]:                { title: 'Documentation',              icon: 'description' },
    [AppRoutes.CONTACT]:                      { title: 'Contact',                    icon: 'mail' },
    [AppRoutes.SIGNUP]:                       { title: 'Sign up',                    icon: 'person_add' },
    [AppRoutes.CHART]:                        { title: 'Chart',                      icon: 'candlestick_chart' },
    [AppRoutes.SYNC_CHART]:                   { title: 'Sync Chart',                 icon: 'candlestick_chart' },
    [AppRoutes.RS_CHART]:                     { title: 'RS Chart',                   icon: 'candlestick_chart' },
    [AppRoutes.HISTORY]:                      { title: 'History',                    icon: 'history' },
    [AppRoutes.RS_TABLE]:                     { title: 'RS Table',                   icon: 'table' },
    [AppRoutes.POSITIONS_VIEW]:               { title: 'Positions',                  icon: 'inventory_2' },
    [AppRoutes.TRADE_JOURNAL]:                { title: 'Trade Journal',              icon: 'menu_book' },
    [AppRoutes.HEATMAP_VIEW]:                 { title: 'Heatmap',                    icon: 'grid_view' },
    [AppRoutes.HEATMAP_CHART]:                { title: 'Heatmap Chart',              icon: 'grid_on' },
    [AppRoutes.DECISION_BOARD]:               { title: 'Decision Board',             icon: 'view_kanban' },
    [AppRoutes.RUN_DASHBOARD]:                { title: 'Run Dashboard',              icon: 'view_list' },
    [AppRoutes.CHART_VIEW]:                   { title: 'Chart View',                 icon: 'candlestick_chart' },
    [AppRoutes.SIGNAL_REVIEW]:                { title: 'Signal Review',              icon: 'rate_review' },
    [AppRoutes.SYMBOL_REVIEW]:                { title: 'Symbol Review',              icon: 'checklist' },
    [AppRoutes.SIGNAL_ORDER]:                 { title: 'Signal Order',               icon: 'bolt' },
    [AppRoutes.RH_ACCOUNT_INQUIRY]:           { title: 'Account Inquiry',            icon: 'account_balance' },
    [AppRoutes.STRATEGY_BACKTEST]:            { title: 'Strategy Backtest',          icon: 'science' },
    [AppRoutes.STRATEGY_BACKTEST_ANALYSIS]:   { title: 'Analysis Results',           icon: 'analytics' },
    [AppRoutes.SIGNAL_HISTORY]:               { title: 'Signal History',             icon: 'manage_history' },
    [AppRoutes.OPTION_CHART]:                 { title: 'Option Chart',               icon: 'stacked_line_chart' },
    [AppRoutes.SPREAD_CHART]:                 { title: 'Spread Chart',               icon: 'show_chart' },
    [AppRoutes.OPTIONS_STRATEGY_DASHBOARD]:   { title: 'Options Strategy Dashboard', icon: 'analytics' },
    [AppRoutes.PAPER_TRADING]:                { title: 'Paper Trading',              icon: 'receipt_long' },
    [AppRoutes.TRADE_ANALYSIS]:               { title: 'Trade Analysis',             icon: 'science' },
    [AppRoutes.GALLERY]:                      { title: 'Signal Gallery',             icon: 'photo_library' },
    [AppRoutes.SCANNER]:                      { title: 'Scanner',                    icon: 'radar' },
    [AppRoutes.STRATEGY_MANAGE]:              { title: 'Strategy Manage',            icon: 'build' },
    [AppRoutes.PORTFOLIO_DASHBOARD]:          { title: 'Portfolio Dashboard',        icon: 'account_balance_wallet' },
    [AppRoutes.PORTFOLIO_ALLOCATION]:         { title: 'Portfolio Allocation',       icon: 'pie_chart' },
    [AppRoutes.PORTFOLIO_GALLERY_V2]:         { title: 'Portfolio (v2)',             icon: 'dashboard' },
    [AppRoutes.OPTION_CHAIN_PCT_CHANGE]:      { title: 'Option Chain % Change',      icon: 'percent' },
    [AppRoutes.OPTION_CHAIN]:                 { title: 'Option Chain',               icon: 'link' },
    [AppRoutes.IV_RANK]:                      { title: 'IV Rank',                    icon: 'stacked_bar_chart' },
    [AppRoutes.SWING_ANALYSIS]:               { title: 'Swing Analysis',             icon: 'query_stats' },
    [AppRoutes.FLEX_CHART_SANDBOX]:           { title: 'Flex Chart Sandbox',         icon: 'lab_profile' },
    [AppRoutes.DEV_GALLERY]:                  { title: 'Gallery (Dev)',              icon: 'photo_library' },
    [AppRoutes.SCREENSHOT_DEV]:               { title: 'Screenshot (Dev)',           icon: 'screenshot_monitor' },
    [AppRoutes.DS_GALLERY]:                   { title: 'DS Gallery (Dev)',           icon: 'style' },
    [AppRoutes.DS_ELEMENTS]:                  { title: 'DS Elements (Dev)',          icon: 'widgets' },
    [AppRoutes.TOPIC_VIEWER]:                 { title: 'Topic Viewer',               icon: 'account_tree' },
};

/** Longest-prefix identity lookup (#823). `joinedPath` is the route's
 *  `routeConfig.path` segments joined from root — NOT resolved URL
 *  segments — so param templates ('heatmap-chart/:baseline/:symbol')
 *  still key directly. A nested child with no own entry inherits its
 *  ancestor's identity; an unkeyed path resolves undefined. */
export function resolvePageInfo(joinedPath: string): PageInfo | undefined {
    // Drop empty segments — the pathFromRoot join includes the root '' route
    // ('/signals/review'), and empties can never be registry keys anyway.
    let p = joinedPath.split('/').filter(Boolean).join('/');
    while (!Object.hasOwn(PAGE_INFO, p) && p.includes('/')) {
        p = p.slice(0, p.lastIndexOf('/'));
    }
    return Object.hasOwn(PAGE_INFO, p) ? PAGE_INFO[p as AppRoutes] : undefined;
}

export const NUM_HEATMAP_MIDPOINTS = 11;

// =============================
// Firebase/Firestore constants
// =============================

/** Canonical callable function names used by the FE. */
export enum CallableName {
  GET_TRACKED_SYMBOLS = 'getTrackedSymbols',
  VALIDATE_AND_REGISTER_PAIRS = 'validateAndRegisterPairs',
  UNREGISTER_PAIRS = 'unregisterPairs',
  // RsSignalHistory
  GET_PAIR_SIGNALS = 'getPairSignals',
  GET_DAILY_SIGNALS = 'getDailySignals',
  GET_PNL_SUMMARY = 'getPnLSummary',
  UPDATE_POSITION_ACTUALS = 'updatePositionActuals',
  /** Diagnose and optionally auto-fix missing pair-day RS entries */
  DIAGNOSE_PAIR_DAYS = 'diagnosePairDays',
  /** RS chart: daily OHLCV bars via SavantAPI */
  GET_PAIR_DAILY_BARS = 'getPairDailyBars',
  /** Options contract viewer: historical time-series for a single contract */
  GET_HISTORICAL_OPTIONS_CONTRACT = 'getHistoricalOptionsContract',
  /** Options contract viewer: discover available contract IDs */
  LIST_OPTIONS_CONTRACTS = 'listOptionsContracts',
  /** Options contract viewer: fetch expiration/strike index from SA */
  GET_OPTIONS_CONTRACT_INDEX = 'getOptionsContractIndex',
  /** Options contract viewer: query contract catalog with metadata, filters, pagination */
  QUERY_CONTRACT_CATALOG = 'queryContractCatalog',
  /** Option group generator: contract availability for a symbol + axis bounds */
  QUERY_CONTRACT_AVAILABILITY = 'queryContractAvailability',
  /** Options chain snapshot: fetch full chain snapshot for a symbol+date */
  GET_HISTORICAL_OPTIONS_CHAIN = 'getHistoricalOptionsChain',
  /** Spread viewer: submit a batch of spreads for time series loading */
  SUBMIT_SPREAD_RUN = 'submitSpreadRun',
  /** Options strategy dashboard: list open/closed positions */
  LIST_STRATEGY_POSITIONS = 'listStrategyPositions',
  /** Paper trading: accept a signal/order ticket as paper trades */
  PAPER_SIGNAL_ORDER = 'paperSignalOrder',
  /** Paper trading: list trades with AND-combined filters */
  LIST_PAPER_TRADES = 'listPaperTrades',
  /** Paper trading: rollup stats for a scope, or all docs when omitted */
  GET_PAPER_STATS = 'getPaperStats',
  /** Paper trading: caller's paper account */
  GET_PAPER_ACCOUNT = 'getPaperAccount',
  /** Paper trading: exit-variant registry configs */
  LIST_EXIT_VARIANTS = 'listExitVariants',
  /** Paper trading: close an OPEN trade at the live quote (#553/#652) */
  CLOSE_PAPER_TRADE = 'closePaperTrade',
  /** Paper trading: cancel a PENDING trade before its fill pass (#553/#652) */
  CANCEL_PAPER_TRADE = 'cancelPaperTrade',
  /** Paper trading: symbol queue for the signal-review pane (#553/#1117) */
  GET_SIGNAL_REVIEW_QUEUE = 'getSignalReviewQueue',
  /** Paper trading: per-symbol occurrence bundle + openedAt stamp (#553/#1117).
   *  Retained — the callable stays deployed for compat, but post-#1759 the
   *  pane calls openSignalReview; no FE caller remains. */
  GET_SIGNAL_REVIEW_BUNDLE = 'getSignalReviewBundle',
  /** Paper trading: per-symbol open seam — stamps + curation claims +
   *  rejections, no st-signals read (#553/#1117, task #1765) */
  OPEN_SIGNAL_REVIEW = 'openSignalReview',
  /** Paper trading: set/clear an occurrence's rejection record
   *  (#553/#1117, task #1805) */
  SET_SIGNAL_REJECTION = 'setSignalRejection',
  /** Paper trading: mint PaperTrades from checked occurrences (#553/#1117) */
  GENERATE_PAPER_SIGNAL_TRADES = 'generatePaperSignalTrades',
  /** Paper trading: hard-delete unwanted curated signal trades (#553/#1117) */
  DELETE_PAPER_TRADES = 'deletePaperTrades',
  /** Paper trading analysis: enqueue dataset generation (#553/#1059) */
  GENERATE_TRADE_DATASET = 'generateTradeDataset',
  /** Paper trading analysis: server-side CSV read for the workbench (#553/#1059) */
  FETCH_DATASET_CSV = 'fetchDatasetCsv',
  /** Dev lifecycle viewer: GitHub issue-hierarchy tree for supported repos */
  GET_LIFECYCLE_TREE = 'getLifecycleTree',
  /** Dev lifecycle viewer: slim roots-only topic index (#1635) */
  GET_LIFECYCLE_TOPIC_INDEX = 'getLifecycleTopicIndex',
  /** Dev lifecycle viewer: one topic's populated subtree (#1636) */
  GET_LIFECYCLE_TOPIC_TREE = 'getLifecycleTopicTree',
  /** Dev lifecycle viewer: paged repo-label read (#1528) */
  LIST_REPO_LABELS = 'listRepoLabels',
  /** Dev lifecycle viewer: issue label attach/detach (#1529) */
  UPDATE_ISSUE_LABELS = 'updateIssueLabels',
  /** Dev lifecycle viewer: repo label create/update/delete (#1529) */
  MANAGE_REPO_LABEL = 'manageRepoLabel',
  /** Dev lifecycle viewer: issue number → Topic root via parent chain (#1695) */
  RESOLVE_LIFECYCLE_ISSUE = 'resolveLifecycleIssue',
  /** Screenshot capture: spec → SVG+PNG artifacts in the default bucket (#746) */
  CAPTURE_CHART_SNAPSHOT = 'captureChartSnapshot',
  /** SA IV data: per-symbol daily iv30 series (#1737/#1785) */
  GET_IV_METRICS = 'getIvMetrics',
  /** SA IV data: cross-symbol latest-rank snapshot (#1737/#1785) */
  GET_IV_RANK = 'getIvRank',
}

/** Top-level Firestore collections used by the FE. */
export enum Collection {
  TRACKED_SYMBOLS = 'tracked-symbols',
  PAIR_REGISTRY = 'pair-registry',
  PAIRS_DATA = 'pairs-data',
  USERS = 'users',
  ADMIN = 'admin',
  APP = 'app',
  POSITIONS = 'positions',
  SYMBOL_DATA = 'symbol-data',
  /** Screenshot-capture index — backend-written, FE read-only (#846). */
  ST_SCREENSHOTS = 'st-screenshots',
  SPREAD_RUNS = 'spread-runs',
  SPREAD_LISTS = 'spread-lists',
}

/** Known subcollection names under a user document. */
export enum Subcollection {
  LISTS = 'lists',
  REFRESH_STATUS = 'refresh-status',
  ITEMS = 'items',
  TRADES = 'trades',
}

/** Bucket document ids used under certain root collections (e.g., positions/open). */
export enum BucketDocId {
  OPEN = 'open',
}

// =============================
// Trade journal enums
// =============================

export enum TradeDirection {
  LONG = 'LONG',
  SHORT = 'SHORT',
}

export enum TradeStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  CANCELED = 'CANCELED',
  QUEUED = 'QUEUED',
  SETUP = 'SETUP',
}

/** Helper to produce the lists collection path for a user. */
export const userListsPath = (uid: string) => `${Collection.USERS}/${uid}/${Subcollection.LISTS}`;

