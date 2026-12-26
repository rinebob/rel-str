/**
 * Contract tests for normalizeBarsWithReport (#2071) — the shared
 * normalize/classify/warn pipeline the three ingest surfaces (sds-worker,
 * symbol-data-backfill, symbol-fetch) delegate to.
 *
 *   - OhlcBar mode (default): raw SA bars -> normalized OhlcBar[] via
 *     normalizeBar; dropped bars + repair/flag entries warn-logged.
 *   - Raw mode (`raw: true`): no OhlcBar materialization — bars pass through
 *     untouched after a usable filter (real ac/c close OR intraday `ip`
 *     rescue); structural + flag entries computed on the c-preferred basis
 *     exactly as normalizeBar does.
 *
 * Warn payload shapes are per-surface: event names are caller-owned, and
 * extra/repairedExtra merge caller fields without the helper inventing new
 * keys.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizeBarsWithReport } from '../../functions/src/symbol-data-sync/symbol-data-bar-helpers';

const collectWarns = () => {
  const warns: Array<[string, any]> = [];
  const log = { warn: (tag: string, p: any) => { warns.push([tag, p]); } };
  return { warns, log };
};

const baseOpts = {
  symbol: 'TEST',
  interval: 'DAILY',
  droppedEvent: 'test_bars_dropped',
  repairedEvent: 'test_bars_repaired',
};

describe('normalizeBarsWithReport — OhlcBar mode (#2071)', () => {
  it('returns normalized OhlcBars and drops bars with no usable close', () => {
    const { warns, log } = collectWarns();
    const kept = normalizeBarsWithReport(
      [
        { d: '2026-01-05', o: 100, h: 105, l: 98, c: 102, v: 1000 },
        { d: '2026-01-06', o: 0, h: 0, l: 0, c: 0.0001 }, // SA placeholder
      ],
      { ...baseOpts, log, includeTotalInDropped: true },
    );
    assert.equal(kept.length, 1);
    assert.deepEqual(kept[0], { d: '2026-01-05', o: 100, h: 105, l: 98, c: 102, v: 1000 });

    const dropped = warns.find(([tag]) => tag === 'test_bars_dropped');
    assert.ok(dropped, 'expected dropped warn');
    assert.deepEqual(dropped[1], { symbol: 'TEST', interval: 'DAILY', dropped: 1, total: 2 });
  });

  it('rescues a placeholder c via a real ac — same basis rule as normalizeBar', () => {
    const { log } = collectWarns();
    const kept = normalizeBarsWithReport(
      [{ d: '2026-01-05', o: 100, h: 105, l: 98, c: 0.0001, ac: 99.5 }],
      { ...baseOpts, log },
    );
    assert.equal(kept.length, 1);
    assert.equal(kept[0].c, 99.5);
  });

  it('emits structural + flagged repair entries with repairedExtra merged', () => {
    const { warns, log } = collectWarns();
    normalizeBarsWithReport(
      [
        { d: '2026-01-05', o: 100, h: 90, l: 100, c: 100 },  // h < bodyMax -> :h structural
        { d: '2026-01-06', o: 100, h: 300, l: 100, c: 100 }, // 3x wick -> h-flag
      ],
      { ...baseOpts, log, repairedExtra: { runId: 'RUN-1', sequence: 'B' } },
    );
    const hit = warns.find(([tag]) => tag === 'test_bars_repaired');
    assert.ok(hit, 'expected repaired warn');
    assert.equal(hit[1].symbol, 'TEST');
    assert.equal(hit[1].interval, 'DAILY');
    assert.equal(hit[1].structural, 1);
    assert.equal(hit[1].flagged, 1);
    assert.ok(hit[1].entries.includes('2026-01-05:h'));
    assert.ok(hit[1].entries.includes('2026-01-06:h-flag@3.0x'));
    assert.equal(hit[1].runId, 'RUN-1');
    assert.equal(hit[1].sequence, 'B');
  });

  it('stays silent on clean bars — no warns at all', () => {
    const { warns, log } = collectWarns();
    const kept = normalizeBarsWithReport(
      [{ d: '2026-01-05', o: 100, h: 105, l: 98, c: 102 }],
      { ...baseOpts, log },
    );
    assert.equal(kept.length, 1);
    assert.equal(warns.length, 0);
  });

  it('truncates entries to 10 in the warn payload', () => {
    const { warns, log } = collectWarns();
    const bars = Array.from({ length: 15 }, (_, i) => ({
      d: `2026-01-${String(i + 1).padStart(2, '0')}`, o: 100, h: 90, l: 100, c: 100,
    }));
    normalizeBarsWithReport(bars, { ...baseOpts, log });
    const hit = warns.find(([tag]) => tag === 'test_bars_repaired');
    assert.ok(hit);
    assert.equal(hit[1].entries.length, 10);
    assert.equal(hit[1].structural, 15);
  });

  it('emits the dropped warn before the repaired warn when both fire', () => {
    const { warns, log } = collectWarns();
    normalizeBarsWithReport(
      [
        { d: '2026-01-05', o: 100, h: 90, l: 100, c: 100 },  // :h repair
        { d: '2026-01-06', c: 0.0001 },                     // dropped
      ],
      { ...baseOpts, log },
    );
    assert.deepEqual(warns.map(([tag]) => tag), ['test_bars_dropped', 'test_bars_repaired']);
  });
});

describe('normalizeBarsWithReport — raw mode (#2071)', () => {
  it('passes usable raw bars through untouched and drops placeholders', () => {
    const { warns, log } = collectWarns();
    const good = { d: '2026-01-05', o: 100, h: 105, l: 98, c: 102, cp: 1.5 };
    const placeholder = { d: '2026-01-06', c: 0.0001 };
    const kept = normalizeBarsWithReport([good, placeholder], {
      ...baseOpts, log, raw: true,
    });
    assert.equal(kept.length, 1);
    assert.equal(kept[0], good, 'raw mode returns the same bar objects — no materialization');

    const dropped = warns.find(([tag]) => tag === 'test_bars_dropped');
    assert.ok(dropped);
    assert.equal(dropped[1].dropped, 1);
    assert.equal(dropped[1].total, undefined, 'total only when includeTotalInDropped');
  });

  it('merges extra into the dropped payload too — from/to ride both warns', () => {
    const { warns, log } = collectWarns();
    normalizeBarsWithReport([{ d: '2026-01-05', c: 0.0001 }], {
      ...baseOpts, log, raw: true, extra: { from: '2026-01-01', to: '2026-01-31' },
    });
    const dropped = warns.find(([tag]) => tag === 'test_bars_dropped');
    assert.equal(dropped?.[1].from, '2026-01-01');
    assert.equal(dropped?.[1].to, '2026-01-31');
  });

  it('keeps a bar with an empty-string d but emits no entries for it', () => {
    const { warns, log } = collectWarns();
    // d:'' does not fall through to t — the bar stays usable but is
    // un-dateable, so it contributes no entries (symbol-fetch parity).
    const bar = { d: '', t: Date.UTC(2026, 0, 5), o: 100, h: 300, l: 100, c: 100 };
    const kept = normalizeBarsWithReport([bar], { ...baseOpts, log, raw: true });
    assert.equal(kept.length, 1);
    assert.ok(!warns.some(([tag]) => tag === 'test_bars_repaired'));
  });

  it('rescues a bar on a valid ip when ac and c are both placeholders', () => {
    const { warns, log } = collectWarns();
    const ipBar = { d: '2026-01-05', c: 0.0001, ac: 0.0001, ip: 42.5 };
    const kept = normalizeBarsWithReport([ipBar], { ...baseOpts, log, raw: true });
    assert.equal(kept.length, 1);
    assert.equal(kept[0], ipBar);
    // ip-rescued bar carries no usable close basis -> contributes no entries
    assert.ok(!warns.some(([tag]) => tag === 'test_bars_repaired'));
  });

  it('computes :h/:l structural + flag entries on the c-preferred basis', () => {
    const { warns, log } = collectWarns();
    normalizeBarsWithReport(
      [
        { d: '2026-01-05', o: 100, h: 90, l: 100, c: 100, ac: 100 },  // :h structural
        { d: '2026-01-06', o: 100, h: 300, l: 100, c: 100, ac: 100 }, // h-flag
      ],
      { ...baseOpts, log, raw: true, extra: { from: '2026-01-01', to: '2026-01-31' }, repairedExtra: { runId: 'RUN-9' } },
    );
    const hit = warns.find(([tag]) => tag === 'test_bars_repaired');
    assert.ok(hit);
    assert.equal(hit[1].structural, 1);
    assert.equal(hit[1].flagged, 1);
    assert.ok(hit[1].entries.includes('2026-01-05:h'));
    assert.ok(hit[1].entries.includes('2026-01-06:h-flag@3.0x'));
    assert.equal(hit[1].from, '2026-01-01');
    assert.equal(hit[1].to, '2026-01-31');
    assert.equal(hit[1].runId, 'RUN-9');
  });

  it('does not let a divergent ac drive entries — body anchored on raw c', () => {
    const { warns, log } = collectWarns();
    // ac=200 diverges from o/h/l basis; c-preferred body 100-100 -> clean.
    normalizeBarsWithReport(
      [{ d: '2026-01-05', o: 100, h: 110, l: 95, c: 100, ac: 200 }],
      { ...baseOpts, log, raw: true },
    );
    assert.ok(!warns.some(([tag]) => tag === 'test_bars_repaired'));
  });
});
