/** @topic #108 — Options Position Strategy Engine | @topic #137 — Strategy Builder UI */
export enum AppRoutes {
	LOGIN = 'login',
	LOGOUT = 'logout',
	DASHBOARD = 'dashboard',
	DASHBOARD_V2 = 'dashboard-v2',
	DASHBOARD_V3 = 'dashboard-v3',
	DOCUMENTATION = 'documentation',
	CONTACT = 'contact',
	SIGNUP = 'signup',
	CHART = 'chart',
    SYNC_CHART = 'sync-chart',
    RS_CHART = 'rs-chart',
	HISTORY = 'history',
	RS_TABLE = 'rs-table',
	POSITIONS_VIEW = 'positions-view',
	TRADE_JOURNAL = 'trade-journal',
	HEATMAP_VIEW = 'heatmap-view',
	HEATMAP_CHART = 'heatmap-chart/:baseline/:symbol',
	DECISION_BOARD = 'decision-board',
	/** Run Dashboard — funnel root: pick a run (#660). */
	RUN_DASHBOARD = 'signals/runs',
	/** Chart View — generic symbol-list chart viewer (#1232/#1256). */
	CHART_VIEW = 'trading/chart-view',
	SIGNAL_REVIEW = 'signals/review',
	/** Paper-trading signal review — per-symbol occurrence pane (#553/#1117). */
	SYMBOL_REVIEW = 'signals/symbol-review',
	/** Signal Order — the live order ticket (#660). */
	SIGNAL_ORDER = 'trading/live',
	RH_ACCOUNT_INQUIRY = 'tools/account',
	STRATEGY_BACKTEST = 'options/strategy/backtest',
	/** Backtest analysis results — a contract list's exit-matrix page (#1238/#1376). */
	STRATEGY_BACKTEST_ANALYSIS = 'options/strategy/backtest/analysis/:listDocId',
	SIGNAL_HISTORY = 'signal-history',
	OPTION_CHART = 'options/chart',
	SPREAD_CHART = 'options/spread-chart',
	OPTIONS_STRATEGY_DASHBOARD = 'options/strategy-dashboard',
	/** Paper trading dashboard: paper ledger trades + stats (#553/#569). */
	PAPER_TRADING = 'trading/paper',
	/** Trade analysis workbench: dataset library + run-config (#553/#1059). */
	TRADE_ANALYSIS = 'trading/analysis',
	/** Order Ticket Gallery — primary signal review + order placement surface (#743/#762). */
	GALLERY = 'trading/gallery',
	/** RH Scanner — curated preview_scan recipes + tracked-universe compare (#1098/#1140). */
	SCANNER = 'trading/scanner',
	STRATEGY_MANAGE = 'options/strategy/manage',
	PORTFOLIO_DASHBOARD = 'portfolio',
	PORTFOLIO_ALLOCATION = 'portfolio/allocation',
	/** Position gallery — live equity positions as cards (#926). */
	PORTFOLIO_GALLERY_V2 = 'portfolio-v2',
	OPTION_CHAIN_PCT_CHANGE = 'options/pct-change',
	OPTION_CHAIN = 'options/chain',
	/** IV-rank snapshot table — SA daily getIvRank scoped to PRIMARY∪SECONDARY (#1737/#1798). */
	IV_RANK = 'options/iv-rank',
	SWING_ANALYSIS = 'analysis/swings',
	FLEX_CHART_SANDBOX = 'dev/flex-chart',
	/** Gallery View dev surface — canonical route is trading/gallery (#762/#743). */
	DEV_GALLERY = 'dev/gallery',
	/** Dev playground for captureChartSnapshot — spec form + artifact preview (#746/#770). */
	SCREENSHOT_DEV = 'dev/screenshot',
	/** Design-system element gallery — one card per savant-ds element group with provenance (#1024/#1041). */
	DS_GALLERY = 'dev/ds',
	/** Live element zoo — one specimen per archetype in use app-wide; de-materify testbed (#1024/#1348). */
	DS_ELEMENTS = 'dev/ds-elements',
	/** Topic Viewer: read-only GitHub issue-lifecycle tree (#619). */
	TOPIC_VIEWER = 'tools/topic-viewer',
}

export enum AuthLevel {
    OWNER = 'owner',
    ADMIN = 'admin',
    USER = 'user',
    UNKNOWN = 'unknown',
}

export interface ButtonMetadata {
	url: string;
	fragment?: string;
	text: string;
	authLevel?: AuthLevel;
}

/** One nav entry — `name` is the unique @for track key, `text` the label,
 *  `href` the canonical route path (relative to the root core route).
 *  An item with `children` is a submenu trigger — it renders a popup menu
 *  instead of navigating, and `href` is unused (''). */
export interface NavItem {
    name: string;
    text: string;
    href: string;
    children?: NavItem[];
}

/** Labeled group of nav items — the workflow-ordered sidenav unit (#660).
 *  An empty `label` renders as the unlabeled tail group. */
export interface NavSection {
    label: string;
    items: NavItem[];
}

/** Page identity for the global header (#823) — title text + Material
 *  Icons ligature name (the font index.html loads; not Material Symbols).
 *  Keyed by AppRoutes in PAGE_INFO. */
export interface PageInfo {
    title: string;
    icon: string;
}

export interface Equity {
    symbol: string;
    company?: string;
    exchange?: string;

}
