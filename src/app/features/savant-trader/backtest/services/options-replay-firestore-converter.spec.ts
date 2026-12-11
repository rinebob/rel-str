import { convertOptionsContractListDoc, convertOptionsReplayRunDoc } from './options-replay-firestore-converter';

const ts = (iso: string) => ({ toDate: () => new Date(iso) });

describe('options-replay-firestore-converter', () => {
  describe('convertOptionsReplayRunDoc', () => {
    it('maps a full single-symbol run doc (#1430)', () => {
      const ui = convertOptionsReplayRunDoc('run-1_SPY', {
        templateId: 'csp-45-20',
        symbol: 'spy',
        startDate: '2026-01-02',
        status: 'running',
        createdAt: ts('2026-10-28T15:00:00Z'),
        updatedAt: '2026-10-28T15:05:00Z',
      });

      expect(ui.runId).toBe('run-1_SPY');
      expect(ui.templateId).toBe('csp-45-20');
      expect(ui.symbol).toBe('SPY');
      expect(ui.startDate).toBe('2026-01-02');
      expect(ui.status).toBe('running');
      expect(ui.createdAtIso).toBe('2026-10-28T15:00:00.000Z');
      expect(ui.updatedAtIso).toBe('2026-10-28T15:05:00Z');
      expect(ui.completedAtIso).toBeUndefined();
      expect(ui.error).toBeUndefined();
    });

    it('fills defaults for a sparse doc', () => {
      const ui = convertOptionsReplayRunDoc('run-2_QQQ', {});
      expect(ui.status).toBe('pending');
      expect(ui.symbol).toBe('');
      expect(ui.createdAtIso).toBe('');
    });
  });

  describe('convertOptionsContractListDoc', () => {
    const META = {
      coordinate: { type: 'put', targetDelta: -0.2, expiry: { mode: 'nearestDte', dte: 45 } },
      gridVersion: 3,
      pickCount: 10,
      missCount: 2,
      firstDate: '2026-01-02',
      lastDate: '2026-01-15',
    };

    it('narrows a v1 doc to position rows + legMetas via the shared shim', () => {
      const rows = [
        {
          kind: 'pick',
          entryDate: '2026-01-02',
          contractId: 'SPY260220P00500000',
          side: 'short',
          repeatsPrevious: false,
          underlyingClose: 500,
          expiration: '2026-02-20',
          dte: 45,
          strike: 500,
          delta: -0.2,
          iv: 0.3,
          mark: 5,
          bid: 4.9,
          ask: 5.1,
          volume: 10,
          openInterest: 100,
        },
      ];
      const ui = convertOptionsContractListDoc('run-1_SPY', {
        runId: 'run-1',
        symbol: 'SPY',
        templateId: 'csp-45-20',
        status: 'success',
        rows,
        pickDocMeta: META,
        generatedAt: ts('2026-10-28T15:01:00Z'),
      });

      expect(ui.listId).toBe('run-1_SPY');
      expect(ui.status).toBe('success');
      expect(ui.rows).toEqual([
        {
          kind: 'position',
          entryDate: '2026-01-02',
          repeatsPrevious: false,
          legs: [
            expect.objectContaining({
              kind: 'option',
              side: 'short',
              contractId: 'SPY260220P00500000',
              coordinate: META.coordinate,
            }),
          ],
        },
      ]);
      expect(ui.legMetas).toEqual([META]);
      expect(ui.pickDocMeta?.pickCount).toBe(10);
      expect(ui.generatedAtIso).toBe('2026-10-28T15:01:00.000Z');
    });

    it('maps a v2 doc verbatim — position rows + legMetas + aggregate meta', () => {
      const rows = [
        {
          kind: 'position',
          entryDate: '2026-01-02',
          repeatsPrevious: false,
          legs: [
            { kind: 'option', side: 'long', contractId: 'QQQ261016C00710000', coordinate: META.coordinate, strike: 710 },
            { kind: 'option', side: 'short', contractId: 'QQQ261016C00720000', coordinate: META.coordinate, strike: 720 },
          ],
        },
      ];
      const metas = [
        META,
        { ...META, pickCount: 20, missCount: 4, firstDate: '2026-01-05', lastDate: '2026-01-20' },
      ];
      const ui = convertOptionsContractListDoc('run-2_QQQ', {
        runId: 'run-2',
        symbol: 'QQQ',
        templateId: 'pcs-30',
        status: 'success',
        schemaVersion: 2,
        rows,
        legMetas: metas,
      });

      expect(ui.rows).toEqual(rows);
      expect(ui.legMetas).toEqual(metas);
      // Aggregate meta: summed counts, unioned window, first leg's coordinate/grid.
      expect(ui.pickDocMeta).toEqual({
        coordinate: META.coordinate,
        gridVersion: 3,
        pickCount: 30,
        missCount: 6,
        firstDate: '2026-01-02',
        lastDate: '2026-01-20',
      });
    });

    it('maps a failed doc — rows/meta absent, error present', () => {
      const ui = convertOptionsContractListDoc('run-1_QQQ', {
        runId: 'run-1',
        symbol: 'QQQ',
        status: 'failed',
        error: 'pick doc not found for SPY-put-20-45',
      });

      expect(ui.status).toBe('failed');
      expect(ui.rows).toEqual([]);
      expect(ui.legMetas).toEqual([]);
      expect(ui.pickDocMeta).toBeUndefined();
      expect(ui.error).toBe('pick doc not found for SPY-put-20-45');
    });
  });
});
