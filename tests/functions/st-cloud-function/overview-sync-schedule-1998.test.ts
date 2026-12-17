/**
 * @task #1998 — stOverviewSyncWeekly must fire AFTER SA's AV refresh
 *
 * SA's Alpha Vantage fundamentals refresh runs Sunday 5:00 AM ET
 * (09:00–10:00 UTC). A weekly pull scheduled before that reads
 * pre-refresh data and leaves st-symbol profiles a full cycle stale.
 * This spec pins the invariant on OVERVIEW_SYNC_WEEKLY_SCHEDULE rather
 * than the literal value: Sunday, and an hour that lands after the
 * refresh window with buffer (>= 11:00 UTC).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { OVERVIEW_SYNC_WEEKLY_SCHEDULE } from '../../../functions/src/st-cloud-function/overview-sync-orchestrator';

/** Latest plausible UTC hour for SA's 5 AM ET refresh (EST = UTC-5 → 10:00). */
const SA_REFRESH_LATEST_UTC_HOUR = 10;

function cronFields(expr: string) {
  const [minute, hour, dom, month, dow] = expr.trim().split(/\s+/);
  return { minute: Number(minute), hour: Number(hour), dom, month, dow: Number(dow) };
}

describe('OVERVIEW_SYNC_WEEKLY_SCHEDULE (#1998)', () => {
  const fields = cronFields(OVERVIEW_SYNC_WEEKLY_SCHEDULE);

  it('runs on Sunday', () => {
    assert.ok(fields.dow === 0 || fields.dow === 7, `dow=${fields.dow} is not Sunday`);
  });

  it('is a plain weekly cadence (dom/month unconstrained)', () => {
    assert.equal(fields.dom, '*', `dom='${fields.dom}' would narrow the cadence below weekly`);
    assert.equal(fields.month, '*', `month='${fields.month}' would narrow the cadence below weekly`);
  });

  it('fires after SA’s 5 AM ET refresh window (hour > 10:00 UTC)', () => {
    assert.ok(
      fields.hour > SA_REFRESH_LATEST_UTC_HOUR,
      `${OVERVIEW_SYNC_WEEKLY_SCHEDULE} fires at ${fields.hour}:xx UTC — on or before SA's refresh window`,
    );
  });
});
