import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { assertProdWritesAllowed } from '../../functions/src/common/prod-write-guard';

// The bug (#1855): pass default seams resolved to prod Firestore wiring under
// `npx tsx --test` — parameterless initializeApp() picks up ADC and points at
// the prod project. Write boundaries must refuse outside a prod runtime.

const KEYS = ['K_SERVICE', 'FIRESTORE_EMULATOR_HOST', 'ALLOW_PROD_WRITES'] as const;

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('assertProdWritesAllowed', () => {
  it('throws outside a prod runtime with no opt-in', () => {
    assert.throws(
      () => assertProdWritesAllowed('test.seam'),
      /test\.seam.*prod Firestore write.*ALLOW_PROD_WRITES=1/s,
    );
  });

  it('passes on Cloud Run (K_SERVICE set)', () => {
    process.env.K_SERVICE = 'rel-str-functions';
    assert.doesNotThrow(() => assertProdWritesAllowed('test.seam'));
  });

  it('passes against the Firestore emulator', () => {
    process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
    assert.doesNotThrow(() => assertProdWritesAllowed('test.seam'));
  });

  it('passes with the explicit ALLOW_PROD_WRITES=1 opt-in', () => {
    process.env.ALLOW_PROD_WRITES = '1';
    assert.doesNotThrow(() => assertProdWritesAllowed('test.seam'));
  });

  it('accepts the true spelling for the opt-in', () => {
    process.env.ALLOW_PROD_WRITES = 'true';
    assert.doesNotThrow(() => assertProdWritesAllowed('test.seam'));
  });

  it('rejects unrecognized opt-in values', () => {
    process.env.ALLOW_PROD_WRITES = 'yes';
    assert.throws(() => assertProdWritesAllowed('test.seam'), /ALLOW_PROD_WRITES/);
  });
});
