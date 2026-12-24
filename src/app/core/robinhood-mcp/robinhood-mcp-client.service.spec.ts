import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { RobinhoodMcpClient } from './robinhood-mcp-client.service';
import { RobinhoodMcpObservationService } from './robinhood-mcp-observation.service';
import {
  AccountInfo,
  PortfolioSnapshot,
  EquityPosition,
  OptionPosition,
  OptionChain,
  OptionInstrument,
  EquityQuote,
  OptionQuote,
  BrokerOrder,
  PnlTrade,
  PnlTradeHistory,
  RobinhoodMcpError,
} from './types/robinhood-mcp.types';
import { ToolExecutionErrorCategory, type ToolExecutionResult } from '@robinhood-mcp/contracts';
import type { ScanRecipe } from '@st/scanner';

describe('RobinhoodMcpClient', () => {
  let client: RobinhoodMcpClient;
  let mcp: { executeTool: jasmine.Spy; executeTools: jasmine.Spy };

  beforeEach(() => {
    mcp = {
      executeTool: jasmine.createSpy('executeTool'),
      executeTools: jasmine.createSpy('executeTools'),
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        RobinhoodMcpClient,
        { provide: RobinhoodMcpObservationService, useValue: mcp },
      ],
    });
    client = TestBed.inject(RobinhoodMcpClient);
  });

  // jest.spyOn mocks (console.warn & co.) restore between specs so a
  // failure can't leak a stubbed console into later tests.
  afterEach(() => jest.restoreAllMocks());

  /** Helper: make executeTool return a resolved ToolExecutionResult. */
  function mockResolve(result: ToolExecutionResult): void {
    mcp.executeTool.and.callFake(() => Promise.resolve(result));
  }

  /** Helper: make executeTool return a failure result. */
  function mockFailure(error: string, category: ToolExecutionErrorCategory = ToolExecutionErrorCategory.MCP): void {
    mockResolve({ success: false, error, category });
  }

  /** Helper: make every call in a batch return the same result — the `tool`
   *  stamp echoes the requested call, matching the wire contract. */
  function mockBatchResolve(result: ToolExecutionResult): void {
    mcp.executeTools.and.callFake((calls: { tool: string }[]) =>
      Promise.resolve(calls.map((c) => ({ ...result, tool: c.tool }))));
  }

  /** Helper: batch calls answer per-call via a dispatch fn. */
  function mockBatchDispatch(fn: (call: { tool: string; args: Record<string, unknown> }) => ToolExecutionResult): void {
    mcp.executeTools.and.callFake((calls: { tool: string; args: Record<string, unknown> }[]) =>
      Promise.resolve(calls.map(fn)));
  }

  // ===========================================================================
  // getAccounts
  // ===========================================================================

  describe('getAccounts', () => {
    it('returns all accounts from { data: { accounts: [...] } } shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            accounts: [
              { account_number: '123456789', type: 'brokerage', agentic_allowed: true, nickname: 'Main' },
              { account_number: '987654321', type: 'retirement', agentic_allowed: false },
              { account_number: '555444333', type: 'margin', agentic_allowed: true, nickname: 'Margin' },
            ],
          },
        },
        redacted: {},
        tool: 'get_accounts',
      });

      const accounts = await client.getAccounts();

      expect(accounts.length).toBe(3);
      expect(accounts[0]).toEqual({
        accountNumber: '123456789',
        accountName: 'Main',
        accountType: 'brokerage',
        agenticAllowed: true,
      } satisfies AccountInfo);
      expect(accounts[1]).toEqual({
        accountNumber: '987654321',
        accountName: 'Retirement',
        accountType: 'retirement',
        agenticAllowed: false,
      } satisfies AccountInfo);
      expect(accounts[2]).toEqual({
        accountNumber: '555444333',
        accountName: 'Margin',
        accountType: 'margin',
        agenticAllowed: true,
      } satisfies AccountInfo);
    });

    it('returns all accounts from { accounts: [...] } shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          accounts: [
            { account_number: '111222333', type: 'brokerage', agentic_allowed: true },
          ],
        },
        redacted: {},
        tool: 'get_accounts',
      });

      const accounts = await client.getAccounts();

      expect(accounts.length).toBe(1);
      expect(accounts[0].accountNumber).toBe('111222333');
      expect(accounts[0].accountName).toBe('Brokerage');
    });

    it('labels a nicknameless individual brokerage account "Investing" (RH app parity)', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            accounts: [
              { account_number: '1655', type: 'margin', brokerage_account_type: 'individual', agentic_allowed: false },
            ],
          },
        },
        redacted: {},
        tool: 'get_accounts',
      });

      const accounts = await client.getAccounts();

      expect(accounts[0].accountName).toBe('Investing');
    });

    it('returns all accounts from bare array shape', async () => {
      mockResolve({
        success: true,
        parsed: [
          { account_number: '444555666', type: 'brokerage', agentic_allowed: true, nickname: 'Acct' },
        ],
        redacted: {},
        tool: 'get_accounts',
      });

      const accounts = await client.getAccounts();

      expect(accounts.length).toBe(1);
      expect(accounts[0].accountNumber).toBe('444555666');
      expect(accounts[0].accountName).toBe('Acct');
    });

    it('returns accounts even when none are agentic-allowed', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            accounts: [
              { account_number: '123456789', type: 'retirement', agentic_allowed: false },
            ],
          },
        },
        redacted: {},
        tool: 'get_accounts',
      });

      const accounts = await client.getAccounts();

      expect(accounts.length).toBe(1);
      expect(accounts[0].agenticAllowed).toBe(false);
    });

    it('throws RobinhoodMcpError when MCP call fails', async () => {
      mockFailure('Auth failed', ToolExecutionErrorCategory.AUTH);

      try {
        await client.getAccounts();
        fail('Expected getAccounts to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).message).toBe('Auth failed');
        expect((err as RobinhoodMcpError).tool).toBe('get_accounts');
        expect((err as RobinhoodMcpError).category).toBe(ToolExecutionErrorCategory.AUTH);
      }
    });

    it('calls get_accounts with no args', async () => {
      mockResolve({
        success: true,
        parsed: { data: { accounts: [] } },
        redacted: {},
        tool: 'get_accounts',
      });

      await client.getAccounts();

      expect(mcp.executeTool).toHaveBeenCalledWith('get_accounts', {});
    });
  });

  // ===========================================================================
  // getAccounts session cache (#1409)
  // ===========================================================================

  describe('getAccounts session cache (#1409)', () => {
    const accountsPayload: ToolExecutionResult = {
      success: true,
      parsed: {
        data: {
          accounts: [
            { account_number: '111222333', type: 'brokerage', agentic_allowed: true },
          ],
        },
      },
      redacted: {},
      tool: 'get_accounts',
    };

    it('concurrent callers share one wire call', async () => {
      let resolveTool!: (r: ToolExecutionResult) => void;
      mcp.executeTool.and.callFake(
        () => new Promise<ToolExecutionResult>((r) => { resolveTool = r; }),
      );

      const p1 = client.getAccounts();
      const p2 = client.getAccounts();
      resolveTool(accountsPayload);
      const [a1, a2] = await Promise.all([p1, p2]);

      expect(mcp.executeTool).toHaveBeenCalledTimes(1);
      expect(a2).toBe(a1);
    });

    it('serves subsequent calls from cache — no second wire call', async () => {
      mockResolve(accountsPayload);

      await client.getAccounts();
      const again = await client.getAccounts();

      expect(mcp.executeTool).toHaveBeenCalledTimes(1);
      expect(again.length).toBe(1);
      expect(again[0].accountNumber).toBe('111222333');
    });

    it('clears the cache on failure — the next call retries', async () => {
      mockFailure('Auth failed', ToolExecutionErrorCategory.AUTH);
      await expect(client.getAccounts()).rejects.toBeInstanceOf(RobinhoodMcpError);

      mockResolve(accountsPayload);
      const accounts = await client.getAccounts();

      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      expect(accounts.length).toBe(1);
    });

    it('invalidateAccounts drops a resolved entry — the next call refetches', async () => {
      mockResolve(accountsPayload);
      await client.getAccounts();
      expect(mcp.executeTool).toHaveBeenCalledTimes(1);

      client.invalidateAccounts();
      const accounts = await client.getAccounts();

      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      expect(accounts[0].accountNumber).toBe('111222333');
    });
  });

  // ===========================================================================
  // getPortfolio
  // ===========================================================================

  describe('getPortfolio', () => {
    it('returns portfolio snapshot with value, exposure, cash, buying power', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            total_value: '24964.02642795',
            equity_value: '163.80642795',
            cash: '24800.22',
            buying_power: { buying_power: '24800.2200' },
          },
        },
        redacted: {},
        tool: 'get_portfolio',
      });

      const snapshot = await client.getPortfolio('123456789');

      expect(snapshot).toEqual({
        totalValue: 24964.02642795,
        equityValue: 163.80642795,
        cash: 24800.22,
        buyingPower: 24800.22,
        marginExposure: null,
      } satisfies PortfolioSnapshot);
    });

    it('extracts buying power from flat shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            total_value: '50000',
            equity_value: '30000',
            cash: '20000',
            buying_power: '18000',
          },
        },
        redacted: {},
        tool: 'get_portfolio',
      });

      const snapshot = await client.getPortfolio('123456789');

      expect(snapshot.buyingPower).toBe(18000);
    });

    it('returns null for missing numeric fields', async () => {
      mockResolve({
        success: true,
        parsed: { data: {} },
        redacted: {},
        tool: 'get_portfolio',
      });

      const snapshot = await client.getPortfolio('123456789');

      expect(snapshot.totalValue).toBeNull();
      expect(snapshot.equityValue).toBeNull();
      expect(snapshot.cash).toBeNull();
      expect(snapshot.buyingPower).toBeNull();
      expect(snapshot.marginExposure).toBeNull();
    });

    it('throws RobinhoodMcpError when MCP call fails', async () => {
      mockFailure('Account not found', ToolExecutionErrorCategory.MCP);

      try {
        await client.getPortfolio('999999999');
        fail('Expected getPortfolio to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_portfolio');
      }
    });

    it('calls get_portfolio with account_number arg', async () => {
      mockResolve({
        success: true,
        parsed: { data: { total_value: '0', equity_value: '0', cash: '0', buying_power: { buying_power: '0' } } },
        redacted: {},
        tool: 'get_portfolio',
      });

      await client.getPortfolio('123456789');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_portfolio', { args: { account_number: '123456789' } });
    });
  });

  // ===========================================================================
  // getEquityPositions
  // ===========================================================================

  describe('getEquityPositions', () => {
    it('returns equity positions from { data: { positions: [...] } } shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            positions: [
              { symbol: 'AAPL', quantity: '100', average_buy_price: '150.00', shares_held_for_sells: '0' },
              { symbol: 'NVDA', quantity: '50', average_buy_price: '800.00', shares_held_for_sells: '10' },
            ],
          },
        },
        redacted: {},
        tool: 'get_equity_positions',
      });

      const positions = await client.getEquityPositions('123456789');

      expect(positions.length).toBe(2);
      expect(positions[0]).toEqual({
        symbol: 'AAPL',
        quantity: 100,
        averageBuyPrice: 150,
        sharesHeldForSells: 0,
      } satisfies EquityPosition);
      expect(positions[1].sharesHeldForSells).toBe(10);
    });

    it('returns positions from { results: [...] } shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          results: [
            { symbol: 'GOOG', quantity: '25', average_buy_price: '140.00', shares_held_for_sells: '0' },
          ],
        },
        redacted: {},
        tool: 'get_equity_positions',
      });

      const positions = await client.getEquityPositions('123456789');

      expect(positions.length).toBe(1);
      expect(positions[0].symbol).toBe('GOOG');
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('Auth expired', ToolExecutionErrorCategory.AUTH);

      try {
        await client.getEquityPositions('123456789');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_equity_positions');
      }
    });
  });

  // ===========================================================================
  // getOptionPositions
  // ===========================================================================

  describe('getOptionPositions', () => {
    // Wire shape per docs/topics/657-rh-mcp/captures/opt-pos-open.json:
    // data.positions[] carrying option_id / chain_symbol / average_price /
    // type(long|short position side). Strike + call/put live on the
    // instrument — they join via get_option_instruments downstream (#1481).
    it('parses data.positions — wire option_id/average_price/type(side)', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            positions: [
              {
                option_id: 'opt-uuid-1',
                chain_id: 'chain-1',
                chain_symbol: 'AAPL',
                type: 'long',
                quantity: '2',
                average_price: '320.00',
                expiration_date: '2026-01-15',
                trade_value_multiplier: '100',
              },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_option_positions',
      });

      const positions = await client.getOptionPositions('123456789');

      expect(positions.length).toBe(1);
      expect(positions[0]).toEqual({
        instrumentId: 'opt-uuid-1',
        chainSymbol: 'AAPL',
        optionType: '',
        strikePrice: null,
        side: 'long',
        expirationDate: '2026-01-15',
        quantity: 2,
        // Wire average_price is contract dollars — per-share after /mult.
        averageCost: 3.2,
        multiplier: 100,
      } satisfies OptionPosition);
    });

    it('maps wire type=short to side — never into optionType', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            positions: [
              {
                option_id: 'opt-uuid-2',
                chain_symbol: 'NVDA',
                type: 'short',
                quantity: '1',
                average_price: '150.00',
                expiration_date: '2026-03-20',
              },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_positions',
      });

      const positions = await client.getOptionPositions('123456789');

      expect(positions[0].side).toBe('short');
      expect(positions[0].optionType).toBe('');
      // Wire quantity is unsigned; parse normalizes short → negative so
      // the codebase's qty<0=short convention holds downstream.
      expect(positions[0].quantity).toBe(-1);
    });

    it('passes nonzero=true when requested', async () => {
      mockResolve({
        success: true,
        parsed: { data: { positions: [] } },
        redacted: {},
        tool: 'get_option_positions',
      });

      await client.getOptionPositions('123456789', true);

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_positions', { args: { account_number: '123456789', nonzero: true } });
    });

    it('omits nonzero when not specified', async () => {
      mockResolve({
        success: true,
        parsed: { data: { positions: [] } },
        redacted: {},
        tool: 'get_option_positions',
      });

      await client.getOptionPositions('123456789');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_positions', { args: { account_number: '123456789' } });
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('MCP timeout', ToolExecutionErrorCategory.MCP);

      try {
        await client.getOptionPositions('123456789');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_option_positions');
      }
    });
  });

  // ===========================================================================
  // Positions pagination (#1474 — same latent truncation class as #1411/#1462
  // orders; the position endpoints accept cursor per the tool-discovery doc,
  // and a 100s-of-positions account is the stated use case)
  // ===========================================================================

  describe('positions pagination (#1474)', () => {
    it('getEquityPositions walks data.next to exhaustion — a position past page 1 still surfaces', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              positions: [
                cursor
                  ? { symbol: 'NVDA', quantity: '50', average_buy_price: '800.00', shares_held_for_sells: '0' }
                  : { symbol: 'AAPL', quantity: '100', average_buy_price: '150.00', shares_held_for_sells: '0' },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_equity_positions',
        } as ToolExecutionResult);
      });

      const positions = await client.getEquityPositions('123456789');

      expect(positions.map((p) => p.symbol)).toEqual(['AAPL', 'NVDA']);
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      // The prior page's `next` goes back verbatim as `cursor`.
      expect(mcp.executeTool.calls.mostRecent().args[1]).toEqual({
        args: { account_number: '123456789', cursor: 'CURSOR2' },
      });
    });

    it('getOptionPositions walks data.next to exhaustion', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              positions: [
                {
                  option_id: cursor ? 'opt-p2' : 'opt-p1',
                  chain_symbol: 'AAPL', type: 'long',
                  expiration_date: '2026-01-15', quantity: '2', average_price: '320.00',
                },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_option_positions',
        } as ToolExecutionResult);
      });

      const positions = await client.getOptionPositions('123456789');

      expect(positions.map((p) => p.instrumentId)).toEqual(['opt-p1', 'opt-p2']);
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
    });

    it('a mid-walk page failure rejects — no silent partial list', async () => {
      let call = 0;
      mcp.executeTool.and.callFake(() => {
        call++;
        return Promise.resolve(
          call === 1
            ? {
                success: true,
                parsed: { data: { positions: [{ symbol: 'AAPL', quantity: '1', average_buy_price: '1' }], next: 'CURSOR2' } },
                redacted: {},
                tool: 'get_equity_positions',
              } as ToolExecutionResult
            : ({ success: false, error: 'page 2 failed', category: ToolExecutionErrorCategory.MCP } as ToolExecutionResult),
        );
      });

      await expect(client.getEquityPositions('123456789')).rejects.toThrow('page 2 failed');
    });

    it('getEquityPositionsRaw returns verbatim wire records walked to exhaustion', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              positions: [
                cursor
                  ? { symbol: 'NVDA', quantity: '50', average_buy_price: '800.00', shares_held_for_sells: '10' }
                  : { symbol: 'AAPL', quantity: '0.049734', average_buy_price: '2010.700000', type: 'long' },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_equity_positions',
        } as ToolExecutionResult);
      });

      const positions = await client.getEquityPositionsRaw('123456789');

      // Verbatim — quantity stays a wire string (the typed model numbers it).
      expect(positions[0]).toEqual({
        symbol: 'AAPL', quantity: '0.049734', average_buy_price: '2010.700000', type: 'long',
      });
      expect(positions[1]['symbol']).toBe('NVDA');
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
    });

    it('getEquityPositionsRaw rejects when a mid-walk page fails', async () => {
      let call = 0;
      mcp.executeTool.and.callFake(() => {
        call++;
        return Promise.resolve(
          call === 1
            ? {
                success: true,
                parsed: { data: { positions: [{ symbol: 'AAPL' }], next: 'CURSOR2' } },
                redacted: {},
                tool: 'get_equity_positions',
              } as ToolExecutionResult
            : ({ success: false, error: 'page 2 failed', category: ToolExecutionErrorCategory.MCP } as ToolExecutionResult),
        );
      });

      await expect(client.getEquityPositionsRaw('123456789')).rejects.toThrow('page 2 failed');
    });

    it('equityPositionsPageSpec surfaces positions + next and passes cursor through', async () => {
      const spec = client.equityPositionsPageSpec('123456789', { cursor: 'CURSOR1' });
      expect(spec.args).toEqual({ account_number: '123456789', cursor: 'CURSOR1' });

      const page = spec.parse({
        success: true,
        parsed: {
          data: {
            positions: [{ symbol: 'AAPL', quantity: '100', average_buy_price: '150.00', shares_held_for_sells: '0' }],
            next: 'CURSOR2',
          },
        },
        redacted: {},
        tool: 'get_equity_positions',
      } as ToolExecutionResult);

      expect(page.positions[0].symbol).toBe('AAPL');
      expect(page.next).toBe('CURSOR2');
    });

    it('optionPositionsPageSpec passes nonzero + cursor and surfaces next', async () => {
      const spec = client.optionPositionsPageSpec('123456789', { nonzero: true, cursor: 'CURSOR1' });
      expect(spec.args).toEqual({ account_number: '123456789', nonzero: true, cursor: 'CURSOR1' });

      const page = spec.parse({
        success: true,
        parsed: {
          data: {
            positions: [
              { option_id: 'opt-1', chain_symbol: 'AAPL', type: 'short', expiration_date: '2026-01-15', quantity: '1', average_price: '200.00' },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_option_positions',
      } as ToolExecutionResult);

      expect(page.positions[0].instrumentId).toBe('opt-1');
      expect(page.next).toBeNull();
    });
  });

  // ===========================================================================
  // getOptionChains / getOptionInstruments (contract discovery, #960)
  // ===========================================================================

  describe('getOptionChains', () => {
    // Field names mirror the captured NFLX payload
    // (docs/topics/657-rh-mcp/captures/ro-opt-chains-01.json).
    it('parses chains from the { data: { chains: [...] } } envelope and sends underlying_symbol', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            chains: [
              { id: 'chain-1', symbol: 'NFLX', expiration_dates: ['2026-10-16', '2026-11-20'], settle_on_open: false },
              { id: 'chain-2', symbol: 'NFLX', expiration_dates: ['2026-10-16'], settle_on_open: true },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_chains',
      });

      const chains = await client.getOptionChains('NFLX');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_chains', { args: { underlying_symbol: 'NFLX' } });
      expect(chains).toEqual([
        { chainId: 'chain-1', symbol: 'NFLX', expirationDates: ['2026-10-16', '2026-11-20'], settleOnOpen: false } satisfies OptionChain,
        { chainId: 'chain-2', symbol: 'NFLX', expirationDates: ['2026-10-16'], settleOnOpen: true } satisfies OptionChain,
      ]);
    });

    it('omits settleOnOpen when the payload lacks it, and skips id-less chain entries', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            chains: [
              { symbol: 'AAPL', expiration_dates: ['2026-10-16'] },
              { id: 'chain-1', symbol: 'AAPL', expiration_dates: ['2026-10-16'], settle_on_open: null },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_chains',
      });

      const chains = await client.getOptionChains('AAPL');

      expect(chains).toEqual([
        { chainId: 'chain-1', symbol: 'AAPL', expirationDates: ['2026-10-16'] } satisfies OptionChain,
      ]);
      expect('settleOnOpen' in chains[0]).toBe(false);
    });

    it('sorts expiration_dates ascending regardless of payload order', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            chains: [{ id: 'chain-1', symbol: 'AAPL', expiration_dates: ['2027-01-15', '2026-06-19', '2026-10-16'] }],
          },
        },
        redacted: {},
        tool: 'get_option_chains',
      });

      const chains = await client.getOptionChains('AAPL');

      expect(chains[0].expirationDates).toEqual(['2026-06-19', '2026-10-16', '2027-01-15']);
    });

    it('returns [] for a malformed payload instead of throwing', async () => {
      mockResolve({ success: true, parsed: { data: { nope: true } }, redacted: {}, tool: 'get_option_chains' });

      expect(await client.getOptionChains('AAPL')).toEqual([]);
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('No such underlying', ToolExecutionErrorCategory.MCP);

      try {
        await client.getOptionChains('ZZZZ');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_option_chains');
      }
    });
  });

  describe('getOptionInstruments', () => {
    // Field names mirror the captured NFLX instruments page
    // (docs/topics/657-rh-mcp/captures/ro-opt-instr-02.json) — the payload
    // carries no OCC/rhs contract symbol; chain_symbol + expiration_date +
    // type + strike_price is the contract identity.
    it('parses instruments from the { data: { instruments: [...] } } envelope', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            instruments: [
              {
                id: 'instr-uuid-1',
                chain_id: 'chain-uuid-1',
                chain_symbol: 'NFLX',
                expiration_date: '2026-10-16',
                strike_price: '2.5000',
                type: 'call',
                state: 'active',
                tradability: 'tradable',
              },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_option_instruments',
      });

      const instruments = await client.getOptionInstruments({ chainSymbol: 'NFLX' });

      expect(instruments).toEqual([
        {
          instrumentId: 'instr-uuid-1',
          chainId: 'chain-uuid-1',
          chainSymbol: 'NFLX',
          expirationDate: '2026-10-16',
          strikePrice: 2.5,
          type: 'call',
        } satisfies OptionInstrument,
      ]);
    });

    it('sends the filters — expiration CSV, 4dp strike, type — without state/tradability pins', async () => {
      // state:'active' + tradability:'tradable' are the tool defaults, and
      // passing them explicitly makes the live tool return ZERO
      // instruments (verified live, #964) — they must stay off the wire.
      mockResolve({
        success: true,
        parsed: { data: { instruments: [] } },
        redacted: {},
        tool: 'get_option_instruments',
      });

      await client.getOptionInstruments({
        chainSymbol: 'AAPL',
        expirationDates: ['2026-10-16', '2026-11-20'],
        strikePrice: 150,
        type: 'put',
      });

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_instruments', {
        args: {
          chain_symbol: 'AAPL',
          expiration_dates: '2026-10-16,2026-11-20',
          strike_price: '150.0000',
          type: 'put',
        },
      });
    });

    it('omits optional filters when not provided', async () => {
      mockResolve({
        success: true,
        parsed: { data: { instruments: [] } },
        redacted: {},
        tool: 'get_option_instruments',
      });

      await client.getOptionInstruments({ chainSymbol: 'AAPL' });

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_instruments', {
        args: { chain_symbol: 'AAPL' },
      });
    });

    // Positions join path (#1481): option positions carry option_id, so
    // strike + call/put resolve via an ids lookup — no chain_symbol.
    it('sends ids CSV for instrument-id lookups — no chain_symbol', async () => {
      mockResolve({
        success: true,
        parsed: { data: { instruments: [] } },
        redacted: {},
        tool: 'get_option_instruments',
      });

      await client.getOptionInstruments({ ids: ['opt-uuid-1', 'opt-uuid-2'] });

      expect(mcp.executeTool).toHaveBeenCalledWith('get_option_instruments', {
        args: { ids: 'opt-uuid-1,opt-uuid-2' },
      });
    });

    it('rejects a filterless call locally — the tool requires one of three filters', async () => {
      await expect(client.getOptionInstruments({})).rejects.toThrow();
      expect(mcp.executeTool).not.toHaveBeenCalled();
    });

    // A held position's contract may be untradable/expired — an ids lookup
    // must keep it; the orderable-discovery filter applies only to
    // chain-symbol lookups.
    it('keeps expired/untradable instruments on ids lookups, drops them on discovery lookups', async () => {
      const instrument = (id: string, state: string, tradability: string) => ({
        id, chain_id: 'c', chain_symbol: 'SPY',
        expiration_date: '2026-10-16', strike_price: '500.0000', type: 'call',
        state, tradability,
      });
      mockResolve({
        success: true,
        parsed: {
          data: {
            instruments: [
              instrument('opt-live', 'active', 'tradable'),
              instrument('opt-dead', 'expired', 'untradable'),
            ],
          },
        },
        redacted: {},
        tool: 'get_option_instruments',
      });

      const byId = await client.getOptionInstruments({ ids: ['opt-live', 'opt-dead'] });
      expect(byId.map((i) => i.instrumentId)).toEqual(['opt-live', 'opt-dead']);

      const byDiscovery = await client.getOptionInstruments({ chainSymbol: 'SPY' });
      expect(byDiscovery.map((i) => i.instrumentId)).toEqual(['opt-live']);
    });

    it('omits a non-finite strike instead of sending NaN/Infinity verbatim', async () => {
      mockResolve({
        success: true,
        parsed: { data: { instruments: [] } },
        redacted: {},
        tool: 'get_option_instruments',
      });

      await client.getOptionInstruments({ chainSymbol: 'AAPL', strikePrice: NaN });
      await client.getOptionInstruments({ chainSymbol: 'AAPL', strikePrice: Infinity });

      for (const call of mcp.executeTool.calls.allArgs()) {
        expect('strike_price' in (call[1] as { args: Record<string, unknown> }).args).toBe(false);
      }
    });

    it('pages through data.next until exhausted — a single expiration can exceed one page', async () => {
      // dep-opt-instr-10 proves one expiration with no type filter can
      // exceed the ~100-instrument page (SPXW: 100 + next).
      const page = (id: string, next: string | null): ToolExecutionResult => ({
        success: true,
        parsed: {
          data: {
            instruments: [
              {
                id, chain_id: 'c', chain_symbol: 'SPXW',
                expiration_date: '2026-10-16', strike_price: '100.0000', type: 'call',
              },
            ],
            next,
          },
        },
        redacted: {},
        tool: 'get_option_instruments',
      });
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) =>
        Promise.resolve(page(req.args['cursor'] ? 'p2' : 'p1', req.args['cursor'] ? null : 'cursor-abc')),
      );

      const instruments = await client.getOptionInstruments({ chainSymbol: 'SPXW' });

      expect(instruments.map((i) => i.instrumentId)).toEqual(['p1', 'p2']);
      expect(mcp.executeTool.calls.count()).toBe(2);
      const secondArgs = (mcp.executeTool.calls.argsFor(1)[1] as { args: Record<string, unknown> }).args;
      expect(secondArgs['cursor']).toBe('cursor-abc');
    });

    it('stops at the page cap and warns rather than looping on a stuck cursor', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mcp.executeTool.and.callFake(() =>
        Promise.resolve({
          success: true,
          parsed: {
            data: {
              instruments: [
                { id: 'x', chain_symbol: 'AAPL', expiration_date: '2026-10-16', strike_price: '100.0000', type: 'call' },
              ],
              next: 'forever',
            },
          },
          redacted: {},
          tool: 'get_option_instruments',
        }),
      );

      const instruments = await client.getOptionInstruments({ chainSymbol: 'AAPL' });

      expect(mcp.executeTool.calls.count()).toBe(10);
      expect(instruments.length).toBe(10);
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });

    it('skips instruments with no instrument id instead of failing the list', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            instruments: [
              { chain_symbol: 'AAPL', expiration_date: '2026-10-16', strike_price: '150.0000', type: 'call' },
              { id: 'good-1', chain_symbol: 'AAPL', expiration_date: '2026-10-16', strike_price: '155.0000', type: 'call' },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_instruments',
      });

      const instruments = await client.getOptionInstruments({ chainSymbol: 'AAPL' });

      expect(instruments.length).toBe(1);
      expect(instruments[0].instrumentId).toBe('good-1');
    });

    it('returns [] for a malformed payload instead of throwing', async () => {
      mockResolve({ success: true, parsed: 'garbage', redacted: {}, tool: 'get_option_instruments' });

      expect(await client.getOptionInstruments({ chainSymbol: 'AAPL' })).toEqual([]);
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('MCP timeout', ToolExecutionErrorCategory.MCP);

      try {
        await client.getOptionInstruments({ chainSymbol: 'AAPL' });
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_option_instruments');
      }
    });
  });

  // ===========================================================================
  // getEquityOrders
  // ===========================================================================

  describe('getEquityOrders', () => {
    it('returns normalized equity orders', async () => {
      mockResolve({
        success: true,
        parsed: {
          results: [
            {
              id: 'order-1',
              side: 'buy',
              type: 'market',
              state: 'filled',
              quantity: '10',
              cumulative_quantity: '10',
              price: '150.00',
              average_price: '149.95',
              created_at: '2026-01-15T10:00:00Z',
              symbol: 'AAPL',
            },
          ],
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders.length).toBe(1);
      expect(orders[0]).toEqual({
        orderId: 'order-1',
        accountNumber: '123456789',
        instrumentType: 'equity',
        symbol: 'AAPL',
        side: 'buy',
        type: 'market',
        state: 'filled',
        quantity: 10,
        cumulativeQuantity: 10,
        price: 150,
        stopPrice: null,
        averageFillPrice: 149.95,
        createdAt: '2026-01-15T10:00:00Z',
      } satisfies BrokerOrder);
    });

    it('passes state filter when provided', async () => {
      mockResolve({ success: true, parsed: { results: [] }, redacted: {}, tool: 'get_equity_orders' });

      await client.getEquityOrders('123456789', { state: 'filled' });

      expect(mcp.executeTool).toHaveBeenCalledWith('get_equity_orders', { args: { account_number: '123456789', state: 'filled' } });
    });

    it('passes order_id for single-order lookup', async () => {
      mockResolve({ success: true, parsed: { results: [] }, redacted: {}, tool: 'get_equity_orders' });

      await client.getEquityOrders('123456789', { orderId: 'order-abc' });

      expect(mcp.executeTool).toHaveBeenCalledWith('get_equity_orders', { args: { account_number: '123456789', order_id: 'order-abc' } });
    });

    it('equityOrdersPageSpec passes symbol and cursor filters + surfaces next (#1413 fills walk)', () => {
      const spec = client.equityOrdersPageSpec('123456789', {
        symbol: 'QQQ',
        cursor: 'CURSOR1',
      });

      expect(spec.tool).toBe('get_equity_orders');
      expect(spec.args).toEqual({ account_number: '123456789', symbol: 'QQQ', cursor: 'CURSOR1' });
      const page = spec.parse({
        success: true,
        parsed: { data: { orders: [], next: 'CURSOR2' } },
        redacted: {},
        tool: 'get_equity_orders',
      } as ToolExecutionResult);
      expect(page.next).toBe('CURSOR2');
    });

    it('equityOrdersPageSpec surfaces orders + null next when the page is last', () => {
      const spec = client.equityOrdersPageSpec('123456789', { symbol: 'QQQ' });

      const page = spec.parse({
        success: true,
        parsed: {
          data: {
            orders: [
              {
                id: 'o-1',
                side: 'buy',
                type: 'market',
                state: 'filled',
                symbol: 'QQQ',
                quantity: '10',
                created_at: '2026-01-15T10:00:00Z',
              },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_equity_orders',
      } as ToolExecutionResult);

      expect(page.orders).toHaveLength(1);
      expect(page.orders[0].orderId).toBe('o-1');
      expect(page.next).toBeNull();
    });

    it('getEquityOrders walks next to completion — resting orders past page 1 are not dropped (#1411)', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              orders: [
                {
                  id: cursor ? 'o-deep' : 'o-page1',
                  side: 'buy', type: 'limit', state: 'confirmed',
                  symbol: 'NVDA', quantity: '10', price: '150',
                  created_at: '2026-10-01T10:00:00Z',
                },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_equity_orders',
        } as ToolExecutionResult);
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders.map((o) => o.orderId)).toEqual(['o-page1', 'o-deep']);
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      expect(mcp.executeTool.calls.mostRecent().args[1]).toEqual({
        args: { account_number: '123456789', cursor: 'CURSOR2' },
      });
    });

    it('getEquityOrders rejects when a mid-walk page fails — no silent partial list (#1411)', async () => {
      let call = 0;
      mcp.executeTool.and.callFake(() => {
        call++;
        return Promise.resolve(
          call === 1
            ? {
                success: true,
                parsed: {
                  data: {
                    orders: [
                      { id: 'o-p1', side: 'buy', type: 'limit', state: 'confirmed', symbol: 'QQQ', quantity: '1' },
                    ],
                    next: 'CURSOR2',
                  },
                },
                redacted: {},
                tool: 'get_equity_orders',
              } as ToolExecutionResult
            : ({ success: false, error: 'page 2 failed', category: ToolExecutionErrorCategory.MCP } as ToolExecutionResult),
        );
      });

      await expect(client.getEquityOrders('123456789')).rejects.toThrow('page 2 failed');
    });

    it('getEquityOrders stops at the page cap and warns rather than looping forever (#1411)', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockResolve({
        success: true,
        parsed: { data: { orders: [], next: 'MORE' } },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(mcp.executeTool.calls.count()).toBe(25);
      expect(warn).toHaveBeenCalled();
      expect(orders).toEqual([]);
    });

    it('normalizeOrders logs and skips a malformed order instead of silently dropping it (#1411)', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              { id: 'o-bad', side: 'frobnicate', state: 'filled', symbol: 'X' },
              { id: 'o-good', side: 'buy', type: 'market', state: 'filled', symbol: 'QQQ', quantity: '1' },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders.map((o) => o.orderId)).toEqual(['o-good']);
      expect(warn).toHaveBeenCalled();
      expect(warn.mock.calls.at(-1)!.join(' ')).toContain('o-bad');
    });

    it('parseOrderState logs the raw string when an unrecognized state arrives (#1411)', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              { id: 'o-weird', side: 'buy', type: 'limit', state: 'brand_new_state', symbol: 'QQQ', quantity: '1' },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders[0].state).toBe('unknown');
      expect(warn).toHaveBeenCalled();
      expect(warn.mock.calls.at(-1)!.join(' ')).toContain('brand_new_state');
    });

    it('normalizes partially_filled_rest_cancelled instead of collapsing to unknown', async () => {
      // RH terminal state when a partially-filled order's remainder is
      // cancelled — the update-stop confirmation relies on seeing it verbatim.
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              { id: 'o-1', side: 'sell', type: 'stop_loss', state: 'partially_filled_rest_cancelled', symbol: 'AAPL', quantity: '5' },
            ],
          },
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789', { orderId: 'o-1' });

      expect(orders[0].state).toBe('partially_filled_rest_cancelled');
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('Server error', ToolExecutionErrorCategory.MCP);

      try {
        await client.getEquityOrders('123456789');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_equity_orders');
      }
    });

    it('skips orders with invalid side instead of failing the entire list', async () => {
      mockResolve({
        success: true,
        parsed: {
          results: [
            { id: 'good-order', side: 'buy', type: 'market', state: 'filled', symbol: 'AAPL', quantity: '10' },
            { id: 'bad-order', side: 'invalid', type: 'market', state: 'filled', symbol: 'GOOG' },
            { id: 'good-order-2', side: 'sell', type: 'limit', state: 'cancelled', symbol: 'NVDA', quantity: '5' },
          ],
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders.length).toBe(2);
      expect(orders[0].orderId).toBe('good-order');
      expect(orders[1].orderId).toBe('good-order-2');
    });

    it('parses time_in_force and market_hours onto BrokerOrder', async () => {
      mockResolve({
        success: true,
        parsed: {
          results: [
            {
              id: 'stop-1', side: 'sell', type: 'stop_market', state: 'confirmed',
              symbol: 'CLMT', quantity: '2', stop_price: '51.95',
              time_in_force: 'gtc', market_hours: 'regular_hours',
            },
          ],
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders[0].timeInForce).toBe('gtc');
      expect(orders[0].marketHours).toBe('regular_hours');
    });

    it('leaves timeInForce/marketHours undefined when the raw order omits them', async () => {
      mockResolve({
        success: true,
        parsed: {
          results: [
            { id: 'o-1', side: 'buy', type: 'market', state: 'filled', symbol: 'AAPL', quantity: '10' },
          ],
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrders('123456789');

      expect(orders[0].timeInForce).toBeUndefined();
      expect(orders[0].marketHours).toBeUndefined();
    });
  });

  // ===========================================================================
  // getEquityOrdersRaw (#1462 — verbatim wire records for the signal-order
  // workspace; BrokerOrder drops trigger/fees/dollar_based_amount/
  // last_transaction_at/placed_agent, which BrokerOrderSnapshot needs)
  // ===========================================================================

  describe('getEquityOrdersRaw', () => {
    it('walks data.next to exhaustion — a stop pushed past page 1 still surfaces (#1462)', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              orders: [
                cursor
                  ? {
                      id: 'o-deep', side: 'sell', type: 'market', state: 'confirmed',
                      symbol: 'NVDA', trigger: 'stop', stop_price: '140.00',
                      last_transaction_at: '2026-10-02T00:00:00Z', placed_agent: 'agentic',
                    }
                  : { id: 'o-page1', side: 'buy', type: 'limit', state: 'confirmed', symbol: 'QQQ', quantity: '1' },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_equity_orders',
        } as ToolExecutionResult);
      });

      const orders = await client.getEquityOrdersRaw('123456789');

      expect(orders.map((o) => o['id'])).toEqual(['o-page1', 'o-deep']);
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      expect(mcp.executeTool.calls.mostRecent().args[1]).toEqual({
        args: { account_number: '123456789', cursor: 'CURSOR2' },
      });
    });

    it('returns verbatim wire records — trigger/last_transaction_at survive (#1462)', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              {
                id: 'o-1', side: 'sell', type: 'market', state: 'confirmed',
                symbol: 'AAPL', trigger: 'stop', stop_price: '140.00',
                fees: '0.01', dollar_based_amount: '500', placed_agent: 'agentic',
                last_transaction_at: '2026-10-01T00:00:00Z',
              },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_equity_orders',
      });

      const orders = await client.getEquityOrdersRaw('123456789');

      expect(orders[0]).toEqual({
        id: 'o-1', side: 'sell', type: 'market', state: 'confirmed',
        symbol: 'AAPL', trigger: 'stop', stop_price: '140.00',
        fees: '0.01', dollar_based_amount: '500', placed_agent: 'agentic',
        last_transaction_at: '2026-10-01T00:00:00Z',
      });
    });

    it('rejects when a mid-walk page fails — no silent partial list (#1462)', async () => {
      let call = 0;
      mcp.executeTool.and.callFake(() => {
        call++;
        return Promise.resolve(
          call === 1
            ? {
                success: true,
                parsed: { data: { orders: [{ id: 'o-p1' }], next: 'CURSOR2' } },
                redacted: {},
                tool: 'get_equity_orders',
              } as ToolExecutionResult
            : ({ success: false, error: 'page 2 failed', category: ToolExecutionErrorCategory.MCP } as ToolExecutionResult),
        );
      });

      await expect(client.getEquityOrdersRaw('123456789')).rejects.toThrow('page 2 failed');
    });
  });

  // ===========================================================================
  // getOptionOrders
  // ===========================================================================

  describe('getOptionOrders', () => {
    it('returns normalized option orders from the real wire shape — direction → side, leg executions (#1411)', async () => {
      // Wire reality (ro-opt-orders-01): NO top-level `side` — `direction`
      // (debit→buy, credit→sell) + per-leg side/position_effect; executions
      // live under legs, not top-level.
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              {
                id: 'opt-order-1',
                direction: 'credit',
                type: 'limit',
                state: 'confirmed',
                quantity: '1',
                processed_quantity: '0',
                price: '3.50',
                created_at: '2026-01-15T11:00:00Z',
                chain_symbol: 'AAPL',
                legs: [
                  {
                    side: 'sell',
                    option_id: 'opt-uuid-1',
                    ratio_quantity: 1,
                    position_effect: 'close',
                    executions: [{ price: '3.40', quantity: '1', timestamp: '2026-01-15T11:00:01Z' }],
                  },
                ],
              },
            ],
            next: null,
          },
        },
        redacted: {},
        tool: 'get_option_orders',
      });

      const orders = await client.getOptionOrders('123456789');

      expect(orders.length).toBe(1);
      expect(orders[0]).toEqual({
        orderId: 'opt-order-1',
        accountNumber: '123456789',
        instrumentType: 'option',
        symbol: 'AAPL',
        side: 'sell',
        type: 'limit',
        state: 'confirmed',
        quantity: 1,
        cumulativeQuantity: 0,
        price: 3.5,
        stopPrice: null,
        averageFillPrice: null,
        createdAt: '2026-01-15T11:00:00Z',
        legs: [{ side: 'sell', optionId: 'opt-uuid-1', quantity: 1, positionEffect: 'close', strikePrice: null, expirationDate: null, optionType: null }],
        executions: [{ price: 3.4, quantity: 1, timestamp: '2026-01-15T11:00:01Z' }],
      } satisfies BrokerOrder);
    });

    it('parses leg instrument ids from `option` URL form and tolerates missing effect', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              {
                id: 'opt-order-2',
                direction: 'debit',
                type: 'limit',
                state: 'filled',
                quantity: '2',
                chain_symbol: 'SPY',
                legs: [
                  { side: 'buy', option: 'https://api.robinhood.com/options/instruments/leg-uuid-2/', ratio_quantity: 1 },
                  { side: 'sell', option: 'https://api.robinhood.com/options/instruments/leg-uuid-3/', ratio_quantity: 1 },
                ],
              },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_orders',
      });

      const orders = await client.getOptionOrders('123456789');
      expect(orders[0].legs).toEqual([
        { side: 'buy', optionId: 'leg-uuid-2', quantity: 1, positionEffect: null, strikePrice: null, expirationDate: null, optionType: null },
        { side: 'sell', optionId: 'leg-uuid-3', quantity: 1, positionEffect: null, strikePrice: null, expirationDate: null, optionType: null },
      ]);
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('MCP error', ToolExecutionErrorCategory.MCP);

      try {
        await client.getOptionOrders('123456789');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_option_orders');
      }
    });

    it('skips orders with invalid side instead of failing the entire list', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            orders: [
              { id: 'good-opt', direction: 'debit', type: 'market', state: 'filled', chain_symbol: 'AAPL', quantity: '1' },
              // No side, no direction, no legs — nothing to derive from.
              { id: 'bad-opt', side: 'invalid', type: 'market', state: 'filled', chain_symbol: 'GOOG' },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_orders',
      });

      const orders = await client.getOptionOrders('123456789');

      expect(orders.length).toBe(1);
      expect(orders[0].orderId).toBe('good-opt');
      expect(orders[0].symbol).toBe('AAPL');
    });

    it('getOptionOrders walks next to completion — option orders past page 1 are not dropped (#1411)', async () => {
      mcp.executeTool.and.callFake((_tool: string, req: { args: Record<string, unknown> }) => {
        const cursor = req.args['cursor'];
        return Promise.resolve({
          success: true,
          parsed: {
            data: {
              orders: [
                {
                  id: cursor ? 'opt-deep' : 'opt-page1',
                  direction: 'debit', type: 'limit', state: 'confirmed',
                  chain_symbol: 'SPY', quantity: '1', price: '2.00',
                },
              ],
              next: cursor ? null : 'CURSOR2',
            },
          },
          redacted: {},
          tool: 'get_option_orders',
        } as ToolExecutionResult);
      });

      const orders = await client.getOptionOrders('123456789');

      expect(orders.map((o) => o.orderId)).toEqual(['opt-page1', 'opt-deep']);
      expect(mcp.executeTool).toHaveBeenCalledTimes(2);
      expect(mcp.executeTool.calls.mostRecent().args[1]).toEqual({
        args: { account_number: '123456789', cursor: 'CURSOR2' },
      });
    });
  });

  // ===========================================================================
  // getEquityQuotes
  // ===========================================================================

  describe('getEquityQuotes', () => {
    it('returns quotes keyed by symbol', async () => {
      mockBatchResolve({
        success: true,
        parsed: {
          data: {
            quotes: [
              { symbol: 'AAPL', last_trade_price: '155.00', previous_close: '150.00' },
              { symbol: 'NVDA', last_trade_price: '810.00', previous_close: '800.00' },
            ],
          },
        },
        redacted: {},
        tool: 'get_equity_quotes',
      });

      const quotes = await client.getEquityQuotes(['AAPL', 'NVDA']);

      expect(quotes.size).toBe(2);
      expect(quotes.get('AAPL')).toEqual({
        symbol: 'AAPL',
        lastTradePrice: 155,
        previousClose: 150,
      } satisfies EquityQuote);
      expect(quotes.get('NVDA')!.lastTradePrice).toBe(810);
    });

    it('deduplicates symbols before fetching', async () => {
      mockBatchResolve({
        success: true,
        parsed: { data: { quotes: [] } },
        redacted: {},
        tool: 'get_equity_quotes',
      });

      await client.getEquityQuotes(['AAPL', 'AAPL', 'NVDA']);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { args: { symbols: string[] } }[];
      expect(calls.length).toBe(1);
      expect(calls[0].args.symbols).toEqual(['AAPL', 'NVDA']);
    });

    it('sends all 20-symbol chunks as calls in one batch request', async () => {
      const symbols = Array.from({ length: 25 }, (_, i) => `SYM${i}`);
      mockBatchDispatch((call) => {
        const syms = call.args['symbols'] as string[];
        const quotes = syms.map((s) => ({ symbol: s, last_trade_price: '100.00', previous_close: '99.00' }));
        return { success: true, parsed: { data: { quotes } }, redacted: {}, tool: call.tool };
      });

      const quotes = await client.getEquityQuotes(symbols);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { args: { symbols: string[] } }[];
      expect(calls.length).toBe(2);
      expect(calls[0].args.symbols.length).toBe(20);
      expect(calls[1].args.symbols.length).toBe(5);
      expect(quotes.size).toBe(25);
    });

    it('handles quotes from { results: [...] } shape', async () => {
      mockBatchResolve({
        success: true,
        parsed: {
          results: [
            { symbol: 'TSLA', last_trade_price: '250.00', previous_close: '245.00' },
          ],
        },
        redacted: {},
        tool: 'get_equity_quotes',
      });

      const quotes = await client.getEquityQuotes(['TSLA']);

      expect(quotes.get('TSLA')!.lastTradePrice).toBe(250);
    });

    it('returns empty map for empty symbols array', async () => {
      const quotes = await client.getEquityQuotes([]);

      expect(quotes.size).toBe(0);
      expect(mcp.executeTools).not.toHaveBeenCalled();
    });

    it('parses nested quote objects ({ quote: { ... } })', async () => {
      mockBatchResolve({
        success: true,
        parsed: {
          data: {
            results: [
              { quote: { symbol: 'AAPL', last_trade_price: '155.00', previous_close: '150.00' } },
              { quote: { symbol: 'NVDA', last_trade_price: '810.00', previous_close: '800.00' } },
            ],
          },
        },
        redacted: {},
        tool: 'get_equity_quotes',
      });

      const quotes = await client.getEquityQuotes(['AAPL', 'NVDA']);

      expect(quotes.size).toBe(2);
      expect(quotes.get('AAPL')!.lastTradePrice).toBe(155);
      expect(quotes.get('NVDA')!.lastTradePrice).toBe(810);
    });

    it('throws RobinhoodMcpError when a batch fails', async () => {
      mockBatchResolve({
        success: false,
        error: 'Quote fetch failed',
        category: ToolExecutionErrorCategory.MCP,
      });

      try {
        await client.getEquityQuotes(['AAPL']);
        fail('Expected throw on batch failure');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_equity_quotes');
        expect((err as RobinhoodMcpError).message).toBe('Quote fetch failed');
      }
    });

    it('trims and filters empty symbols before fetching', async () => {
      mockBatchResolve({
        success: true,
        parsed: { data: { quotes: [] } },
        redacted: {},
        tool: 'get_equity_quotes',
      });

      await client.getEquityQuotes(['  AAPL  ', '', '  ', 'NVDA']);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { args: { symbols: string[] } }[];
      expect(calls[0].args.symbols).toEqual(['AAPL', 'NVDA']);
    });
  });

  // ===========================================================================
  // getOptionQuotes
  // ===========================================================================

  describe('getOptionQuotes', () => {
    it('returns quotes keyed by instrumentId', async () => {
      mockBatchResolve({
        success: true,
        parsed: {
          data: {
            quotes: [
              { instrument_id: 'opt-uuid-1', last_trade_price: '3.50', previous_close: '3.00' },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_quotes',
      });

      const quotes = await client.getOptionQuotes(['opt-uuid-1']);

      expect(quotes.size).toBe(1);
      expect(quotes.get('opt-uuid-1')).toEqual({
        instrumentId: 'opt-uuid-1',
        lastTradePrice: 3.5,
        markPrice: null,
        adjustedMarkPrice: null,
        previousClose: 3,
        bidPrice: null,
        askPrice: null,
        delta: null,
      } satisfies OptionQuote);
    });

    it('parses the live {results:[{quote,close}]} shape — mark_price is the current price', async () => {
      // Captured live (#964): entries pair quote.mark_price with the
      // official settled close at close.price; the equity-style
      // last_trade_price/previous_close fields are absent on the wire.
      mockBatchResolve({
        success: true,
        parsed: {
          data: {
            results: [
              {
                quote: {
                  instrument_id: 'opt-uuid-1',
                  mark_price: '193.350000',
                  previous_close_price: '192.550000',
                  bid_price: '193.00',
                  ask_price: '193.70',
                  delta: '0.452',
                },
                close: { instrument_id: 'opt-uuid-1', price: '192.55' },
              },
            ],
          },
        },
        redacted: {},
        tool: 'get_option_quotes',
      });

      const quotes = await client.getOptionQuotes(['opt-uuid-1']);

      expect(quotes.get('opt-uuid-1')).toEqual({
        instrumentId: 'opt-uuid-1',
        lastTradePrice: 193.35,
        markPrice: 193.35,
        adjustedMarkPrice: null,
        previousClose: 192.55,
        bidPrice: 193.0,
        askPrice: 193.7,
        delta: 0.452,
      } satisfies OptionQuote);
    });

    it('sends all 20-id chunks as calls in one batch request', async () => {
      const ids = Array.from({ length: 45 }, (_, i) => `opt-${i}`);
      mockBatchDispatch((call) => {
        const batchIds = call.args['instrument_ids'] as string[];
        const quotes = batchIds.map((id) => ({ instrument_id: id, last_trade_price: '1.00', previous_close: '1.00' }));
        return { success: true, parsed: { data: { quotes } }, redacted: {}, tool: call.tool };
      });

      const quotes = await client.getOptionQuotes(ids);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { args: { instrument_ids: string[] } }[];
      expect(calls.length).toBe(3);
      expect(quotes.size).toBe(45);
    });

    it('deduplicates instrument IDs before fetching', async () => {
      mockBatchResolve({
        success: true,
        parsed: { data: { quotes: [] } },
        redacted: {},
        tool: 'get_option_quotes',
      });

      await client.getOptionQuotes(['opt-1', 'opt-1', 'opt-2']);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { args: { instrument_ids: string[] } }[];
      expect(calls[0].args.instrument_ids).toEqual(['opt-1', 'opt-2']);
    });

    it('returns empty map for empty instrument IDs array', async () => {
      const quotes = await client.getOptionQuotes([]);

      expect(quotes.size).toBe(0);
      expect(mcp.executeTools).not.toHaveBeenCalled();
    });

    it('throws RobinhoodMcpError when a batch fails', async () => {
      mockBatchResolve({
        success: false,
        error: 'Option quote fetch failed',
        category: ToolExecutionErrorCategory.MCP,
      });

      try {
        await client.getOptionQuotes(['opt-uuid-1']);
        fail('Expected throw on batch failure');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_option_quotes');
      }
    });
  });

  // ===========================================================================
  // getPnlTradeHistory
  // ===========================================================================

  describe('getPnlTradeHistory', () => {
    it('returns normalized trade history from { data: { trades: [...] } } shape', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            account_number: '123456789',
            span: 'week',
            trades: [
              {
                timestamp: '2026-09-14T13:30:03Z',
                symbol: 'AAPL',
                side: 'sell',
                quantity: '10',
                price: '175.00',
                realized_gain: '250.00',
              },
              {
                timestamp: '2026-09-08T13:30:00Z',
                symbol: 'GOOG',
                side: 'sell',
                quantity: '5',
                price: '140.00',
                realized_gain: '-50.00',
              },
            ],
            next_cursor: '',
          },
        },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      const history = await client.getPnlTradeHistory('123456789');

      expect(history).toEqual({
        accountNumber: '123456789',
        span: 'week',
        trades: [
          {
            timestamp: '2026-09-14T13:30:03Z',
            symbol: 'AAPL',
            side: 'sell',
            quantity: 10,
            price: 175,
            realizedGain: 250,
          },
          {
            timestamp: '2026-09-08T13:30:00Z',
            symbol: 'GOOG',
            side: 'sell',
            quantity: 5,
            price: 140,
            realizedGain: -50,
          },
        ],
        nextCursor: '',
      } satisfies PnlTradeHistory);
    });

    it('returns empty trades array when no trades in window', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            account_number: '123456789',
            span: 'week',
            trades: [],
            next_cursor: '',
          },
        },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      const history = await client.getPnlTradeHistory('123456789');

      expect(history.trades).toEqual([]);
      expect(history.nextCursor).toBe('');
    });

    it('preserves next_cursor for pagination', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            account_number: '123456789',
            span: 'all',
            trades: [{ timestamp: '2026-01-01T00:00:00Z', symbol: 'AAPL', side: 'sell', quantity: '1', price: '100', realized_gain: '10' }],
            next_cursor: 'cursor-abc-123',
          },
        },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      const history = await client.getPnlTradeHistory('123456789', 'all');

      expect(history.nextCursor).toBe('cursor-abc-123');
    });

    it('passes span arg when provided', async () => {
      mockResolve({
        success: true,
        parsed: { data: { account_number: '123456789', span: '3month', trades: [], next_cursor: '' } },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      await client.getPnlTradeHistory('123456789', '3month');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_pnl_trade_history', { args: { account_number: '123456789', span: '3month' } });
    });

    it('omits span arg when not provided', async () => {
      mockResolve({
        success: true,
        parsed: { data: { account_number: '123456789', span: 'week', trades: [], next_cursor: '' } },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      await client.getPnlTradeHistory('123456789');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_pnl_trade_history', { args: { account_number: '123456789' } });
    });

    it('throws RobinhoodMcpError on failure', async () => {
      mockFailure('MCP error', ToolExecutionErrorCategory.MCP);

      try {
        await client.getPnlTradeHistory('123456789');
        fail('Expected throw');
      } catch (err) {
        expect(err).toBeInstanceOf(RobinhoodMcpError);
        expect((err as RobinhoodMcpError).tool).toBe('get_pnl_trade_history');
      }
    });

    it('handles missing trades array gracefully', async () => {
      mockResolve({
        success: true,
        parsed: { data: { account_number: '123456789', span: 'week' } },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      const history = await client.getPnlTradeHistory('123456789');

      expect(history.trades).toEqual([]);
      expect(history.nextCursor).toBe('');
    });

    it('handles empty-side trades (options assignments)', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            account_number: '123456789',
            span: 'all',
            trades: [
              { timestamp: '2026-01-01T00:00:00Z', symbol: 'AAPL', side: '', quantity: '10', price: '150', realized_gain: '0' },
            ],
            next_cursor: '',
          },
        },
        redacted: {},
        tool: 'get_pnl_trade_history',
      });

      const history = await client.getPnlTradeHistory('123456789');

      expect(history.trades.length).toBe(1);
      expect(history.trades[0].side).toBe('');
    });
  });

  // ===========================================================================
  // executeBatch — one /batch request, per-item settled results
  // ===========================================================================

  describe('executeBatch', () => {
    it('sends every spec as one executeTools call, in order', async () => {
      mockBatchResolve({ success: true, parsed: { data: {} }, redacted: {}, tool: 'x' });

      await client.executeBatch([
        client.portfolioSpec('111'),
        client.equityPositionsSpec('111'),
        client.optionPositionsSpec('111', false),
      ]);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as { tool: string; args: Record<string, unknown> }[];
      expect(calls.map((c) => c.tool)).toEqual([
        'get_portfolio',
        'get_equity_positions',
        'get_option_positions',
      ]);
      expect(calls[0].args).toEqual({ account_number: '111' });
      expect(calls[2].args).toEqual({ account_number: '111' });
    });

    it('returns ordered settled results — success items parse through their spec', async () => {
      mockBatchDispatch((call) => {
        if (call.tool === 'get_portfolio') {
          return {
            success: true,
            parsed: { data: { total_value: '100', cash: '5' } },
            redacted: {},
            tool: call.tool,
          };
        }
        return {
          success: true,
          parsed: { results: [{ symbol: 'AAPL', quantity: '1', average_buy_price: '1' }] },
          redacted: {},
          tool: call.tool,
        };
      });

      const [portfolioR, equityR] = await client.executeBatch([
        client.portfolioSpec('111'),
        client.equityPositionsSpec('111'),
      ]);

      expect(portfolioR.status).toBe('fulfilled');
      if (portfolioR.status === 'fulfilled') {
        expect(portfolioR.value.totalValue).toBe(100);
      }
      expect(equityR.status).toBe('fulfilled');
      if (equityR.status === 'fulfilled') {
        expect(equityR.value[0].symbol).toBe('AAPL');
      }
    });

    it('a failed item rejects its own slot — siblings still parse', async () => {
      mockBatchDispatch((call) =>
        call.tool === 'get_portfolio'
          ? { success: false, error: 'Portfolio down', category: ToolExecutionErrorCategory.MCP }
          : {
              success: true,
              parsed: { results: [{ symbol: 'NVDA', quantity: '2', average_buy_price: '10' }] },
              redacted: {},
              tool: call.tool,
            },
      );

      const [portfolioR, equityR] = await client.executeBatch([
        client.portfolioSpec('111'),
        client.equityPositionsSpec('111'),
      ]);

      expect(portfolioR.status).toBe('rejected');
      if (portfolioR.status === 'rejected') {
        expect(portfolioR.reason).toBeInstanceOf(RobinhoodMcpError);
        expect((portfolioR.reason as RobinhoodMcpError).tool).toBe('get_portfolio');
        expect((portfolioR.reason as RobinhoodMcpError).message).toBe('Portfolio down');
      }
      expect(equityR.status).toBe('fulfilled');
      if (equityR.status === 'fulfilled') {
        expect(equityR.value[0].symbol).toBe('NVDA');
      }
    });

    it('propagates a transport-level executeTools failure as a rejection', async () => {
      mcp.executeTools.and.callFake(() => Promise.reject(new Error('HTTP 401')));

      await expect(
        client.executeBatch([client.portfolioSpec('111')]),
      ).rejects.toThrow('HTTP 401');
    });

    it('rejects a slot whose tool stamp does not match the spec', async () => {
      mockBatchDispatch((call) => ({
        success: true,
        parsed: { data: { total_value: '1' } },
        redacted: {},
        // Simulates a reordered/misrouted result — wrong tool stamp.
        tool: call.tool === 'get_portfolio' ? 'get_equity_positions' : call.tool,
      }));

      const [portfolioR, equityR] = await client.executeBatch([
        client.portfolioSpec('111'),
        client.equityPositionsSpec('111'),
      ]);

      expect(portfolioR.status).toBe('rejected');
      if (portfolioR.status === 'rejected') {
        expect((portfolioR.reason as Error).message).toContain("expected 'get_portfolio'");
      }
      expect(equityR.status).toBe('fulfilled');
    });

    it('rejects a slot carrying an MCP envelope-level toolError', async () => {
      mockBatchDispatch((call) =>
        call.tool === 'get_portfolio'
          ? { success: true, parsed: { error: 'rate limited' }, redacted: {}, tool: call.tool, toolError: 'rate limited' }
          : {
              success: true,
              parsed: { results: [{ symbol: 'NVDA', quantity: '2', average_buy_price: '10' }] },
              redacted: {},
              tool: call.tool,
            },
      );

      const [portfolioR, equityR] = await client.executeBatch([
        client.portfolioSpec('111'),
        client.equityPositionsSpec('111'),
      ]);

      expect(portfolioR.status).toBe('rejected');
      if (portfolioR.status === 'rejected') {
        expect((portfolioR.reason as Error).message).toBe('rate limited');
      }
      expect(equityR.status).toBe('fulfilled');
    });

    it('rejects batches larger than the API call limit without a request', async () => {
      const specs = Array.from({ length: 21 }, () => client.portfolioSpec('111'));

      await expect(client.executeBatch(specs)).rejects.toThrow('at most 20 calls');
      expect(mcp.executeTools).not.toHaveBeenCalled();
    });

    it('order specs carry account + state args', async () => {
      mockBatchResolve({ success: true, parsed: { results: [] }, redacted: {}, tool: 'x' });

      await client.executeBatch([
        client.equityOrdersSpec('222', { state: 'filled' }),
        client.optionOrdersSpec('222'),
      ]);

      const calls = mcp.executeTools.calls.mostRecent().args[0] as { tool: string; args: Record<string, unknown> }[];
      expect(calls[0]).toEqual({ tool: 'get_equity_orders', args: { account_number: '222', state: 'filled' } });
      expect(calls[1]).toEqual({ tool: 'get_option_orders', args: { account_number: '222' } });
    });
  });

  // ===========================================================================
  // Scanner — preview_scan (#1136)
  // ===========================================================================

  describe('scanner', () => {
    const recipe = {
      id: 'quality-mega',
      title: 'Quality — Mega Cap',
      blurb: 'x',
      filters: [
        {
          expression: 'roe',
          predicate: 'PREDICATE_GREATER_THAN',
          values: ['0.15'],
        },
      ],
      columns: [{ display_name: 'ROE', expression: 'roe' }],
    } satisfies ScanRecipe;

    // Wire row shape from dep-prev-scan-01.json — all values stringified.
    const wireRow = (ticker: string) => ({
      ticker,
      instrument_id: `id-${ticker}`,
      instrument_type: 'EQUITY',
      columns: { Symbol: ticker, Name: ticker, 'Return on equity': '0.2' },
    });

    const scanPayload = (total: number, tickers: string[]): ToolExecutionResult => ({
      success: true,
      parsed: {
        data: {
          result: {
            total_items: total,
            results: tickers.map(wireRow),
          },
        },
      },
      redacted: {},
      tool: 'preview_scan',
    });

    it('previewScan parses data.result → { totalItems, rows }', async () => {
      mockResolve(scanPayload(2, ['BRK.A', 'NVR']));

      const result = await client.previewScan(recipe);

      expect(mcp.executeTool).toHaveBeenCalledWith('preview_scan', {
        args: { filters: recipe.filters, columns: recipe.columns },
      });
      expect(result.totalItems).toBe(2);
      expect(result.rows.map((r) => r.ticker)).toEqual(['BRK.A', 'NVR']);
      expect(result.rows[0].columns['Return on equity']).toBe('0.2');
    });

    it('previewScan throws RobinhoodMcpError on a failed result', async () => {
      mockFailure('scanner down');

      await expect(client.previewScan(recipe)).rejects.toBeInstanceOf(RobinhoodMcpError);
    });

    it('previewScan throws on a success result missing data.result — never a silent empty table', async () => {
      mockResolve({ success: true, parsed: { data: {} }, redacted: {}, tool: 'preview_scan' });

      await expect(client.previewScan(recipe)).rejects.toThrow('missing data.result');
    });

    it('previewScan throws on element-level drift — a null row must not reach aggregation', async () => {
      mockResolve({
        success: true,
        parsed: { data: { result: { total_items: 1, results: [null] } } },
        redacted: {},
        tool: 'preview_scan',
      });

      await expect(client.previewScan(recipe)).rejects.toBeInstanceOf(RobinhoodMcpError);
    });

    it('previewScan surfaces filters_applied + sorted_by', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            result: {
              total_items: 1,
              results: [wireRow('AAPL')],
              sorted_by: 'Last desc',
              filters_applied: [
                {
                  filter_type: 'Return on equity',
                  filter_type_enum: 'FILTER_TYPE_CUSTOM',
                  predicate: 'PREDICATE_GREATER_THAN',
                  values: ['0.15'],
                  expression: 'roe',
                },
              ],
            },
          },
        },
        redacted: {},
        tool: 'preview_scan',
      });

      const result = await client.previewScan(recipe);
      expect(result.sortedBy).toBe('Last desc');
      expect(result.filtersApplied[0].expression).toBe('roe');
    });

    it('previewScanRaw returns the un-flattened wire shape (#1198)', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            result: {
              total_items: 1,
              results: [wireRow('AAPL')],
              sorted_by: 'Last desc',
              filters_applied: [],
            },
          },
        },
        redacted: {},
        tool: 'preview_scan',
      });

      const result = await client.previewScanRaw(recipe);
      expect(mcp.executeTool).toHaveBeenCalledWith('preview_scan', {
        args: { filters: recipe.filters, columns: recipe.columns },
      });
      // Raw PreviewScanResult — snake_case keys, no camelCase flatten.
      expect(result.total_items).toBe(1);
      expect(result.sorted_by).toBe('Last desc');
      expect(result.results[0].ticker).toBe('AAPL');
      expect('rows' in result).toBe(false);
    });

    it('previewScanRaw throws RobinhoodMcpError on a failed result', async () => {
      mockFailure('scanner down');
      await expect(client.previewScanRaw(recipe)).rejects.toBeInstanceOf(RobinhoodMcpError);
    });

    it('evaluateUniverse chunks symbols ≤150/call over ONE /batch request', async () => {
      const symbols = Array.from({ length: 160 }, (_, i) => `S${i}`);
      mockBatchResolve(scanPayload(1, ['AAPL']));

      const out = await client.evaluateUniverse(recipe, symbols);

      expect(mcp.executeTools).toHaveBeenCalledTimes(1);
      const calls = mcp.executeTools.calls.mostRecent().args[0] as {
        tool: string;
        args: { filters: { expression?: string; predicate?: string; values?: string[] }[] };
      }[];
      expect(calls).toHaveLength(2);
      // The scope filter is appended as a symbol ANY_OF expression.
      const scope0 = calls[0].args.filters.at(-1)!;
      expect(scope0.expression).toBe('symbol');
      expect(scope0.predicate).toBe('ANY_OF');
      expect(scope0.values).toHaveLength(150);
      const scope1 = calls[1].args.filters.at(-1)!;
      expect(scope1.values).toEqual(['S150', 'S151', 'S152', 'S153', 'S154', 'S155', 'S156', 'S157', 'S158', 'S159']);
      // Recipe filters survive ahead of the scope.
      expect(calls[0].args.filters[0].expression).toBe('roe');
      // Both chunks returned 'AAPL' — dedupe by ticker collapses to one row.
      expect(out.rows.map((r) => r.ticker)).toEqual(['AAPL']);
      expect(out.unevaluated).toEqual([]);
    });

    it('evaluateUniverse replaces a baked-in symbol scope rather than stacking it', async () => {
      const scoped = {
        ...recipe,
        filters: [
          ...recipe.filters,
          { expression: 'symbol', predicate: 'ANY_OF', values: ['OLD1', 'OLD2'] },
        ],
      };
      mockBatchResolve(scanPayload(1, ['AAPL']));

      await client.evaluateUniverse(scoped, ['AAA', 'BBB']);

      const calls = mcp.executeTools.calls.mostRecent().args[0] as {
        args: { filters: { expression?: string; values?: string[] }[] };
      }[];
      const scopes = calls[0].args.filters.filter((f) => f.expression === 'symbol');
      expect(scopes).toHaveLength(1);
      expect(scopes[0].values).toEqual(['AAA', 'BBB']);
    });

    it('evaluateUniverse isolates a rejected chunk — its symbols land in unevaluated', async () => {
      const symbols = Array.from({ length: 160 }, (_, i) => `S${i}`);
      let callIdx = 0;
      mockBatchDispatch((call) => {
        callIdx += 1;
        // Reject only the second chunk's slot.
        return callIdx === 2
          ? { success: false, error: 'chunk blew up', category: ToolExecutionErrorCategory.MCP }
          : { ...scanPayload(1, ['AAPL']), tool: call.tool };
      });

      const out = await client.evaluateUniverse(recipe, symbols);

      expect(out.rows.map((r) => r.ticker)).toEqual(['AAPL']);
      expect(out.unevaluated).toEqual(symbols.slice(150));
    });

    it('evaluateUniverse dedupes duplicate tickers within a response (cross-chunk covered by the 160-symbol spec)', async () => {
      mockBatchResolve(scanPayload(2, ['AAPL', 'AAPL']));

      const out = await client.evaluateUniverse(recipe, ['AAA', 'BBB']);

      expect(out.rows.map((r) => r.ticker)).toEqual(['AAPL']);
    });

    it('evaluateUniverse with an empty universe makes no calls', async () => {
      const out = await client.evaluateUniverse(recipe, []);

      expect(out).toEqual({ rows: [], unevaluated: [], filtersApplied: [] });
      expect(mcp.executeTools).not.toHaveBeenCalled();
    });

    it('evaluateUniverse propagates a batch-level transport failure', async () => {
      mcp.executeTools.and.callFake(() => Promise.reject(new Error('HTTP 503')));

      await expect(client.evaluateUniverse(recipe, ['A', 'B'])).rejects.toThrow('HTTP 503');
    });

    it('evaluateUniverse splits >20 chunks into sequential /batch groups', async () => {
      // 3100 symbols → 21 chunks → two batch requests (20 + 1).
      const symbols = Array.from({ length: 3100 }, (_, i) => `S${i}`);
      mockBatchResolve(scanPayload(0, []));

      const out = await client.evaluateUniverse(recipe, symbols);

      expect(mcp.executeTools).toHaveBeenCalledTimes(2);
      const groups = mcp.executeTools.calls
        .allArgs()
        .map((a: unknown[]) => a[0] as { tool: string }[]);
      expect(groups[0].length).toBe(20);
      expect(groups[1].length).toBe(1);
      expect(out.unevaluated).toEqual([]);
    });

    it('evaluateUniverse reports progress per settled batch group (#1139)', async () => {
      // 3100 symbols → 21 chunks → two groups → ticks (20,21) then (21,21).
      const symbols = Array.from({ length: 3100 }, (_, i) => `S${i}`);
      mockBatchResolve(scanPayload(0, []));

      const ticks: [number, number][] = [];
      await client.evaluateUniverse(recipe, symbols, (d, t) => ticks.push([d, t]));

      expect(ticks).toEqual([[20, 21], [21, 21]]);
    });

    it('evaluateUniverse surfaces filters_applied from the first fulfilled chunk', async () => {
      let callIdx = 0;
      mockBatchDispatch((call) => {
        callIdx += 1;
        if (callIdx === 1) {
          return { success: false, error: 'chunk1 down', category: ToolExecutionErrorCategory.MCP };
        }
        return {
          success: true,
          parsed: {
            data: {
              result: {
                total_items: 0,
                results: [],
                filters_applied: [
                  {
                    filter_type: 'ROE',
                    filter_type_enum: 'FILTER_TYPE_CUSTOM',
                    predicate: '>',
                    values: ['0.15'],
                    expression: 'roe',
                  },
                ],
              },
            },
          },
          redacted: {},
          tool: call.tool,
        };
      });

      const out = await client.evaluateUniverse(recipe, ['A', 'B', ...Array.from({ length: 149 }, (_, i) => `C${i}`)]);

      // First chunk rejected → echo comes from chunk 2.
      expect(out.filtersApplied[0]?.expression).toBe('roe');
      expect(out.unevaluated).toHaveLength(150);
    });

    it('evaluateUniverse sanitizes input — dupes/blanks never reach the wire', async () => {
      mockBatchResolve(scanPayload(1, ['AAPL']));

      const out = await client.evaluateUniverse(recipe, [' AAPL ', 'AAPL', '', 'MSFT']);

      const calls = mcp.executeTools.calls.mostRecent().args[0] as {
        args: { filters: { values?: string[] }[] };
      }[];
      const scope = calls[0].args.filters.at(-1)!;
      expect(scope.values).toEqual(['AAPL', 'MSFT']);
      expect(out.unevaluated).toEqual([]);
    });
  });

  // ===========================================================================
  // getEquityHistoricals (#1259 — ephemeral charts for untracked symbols)
  // ===========================================================================

  describe('getEquityHistoricals', () => {
    const bar = (over: Partial<Record<string, unknown>> = {}) => ({
      begins_at: '2026-10-27T00:00:00Z',
      open_price: '120.5',
      close_price: '121.0',
      high_price: '122.3',
      low_price: '119.8',
      volume: 412300,
      session: 'reg',
      ...over,
    });
    const histPayload = {
      data: {
        results: [
          {
            symbol: 'LAMR',
            interval: 'day',
            bounds: 'regular',
            bars: [bar(), bar({ begins_at: '2026-10-28T00:00:00Z', interpolated: true })],
          },
        ],
      },
      guide: 'usage notes',
    };

    it('calls get_equity_historicals with symbols, start_time, interval, bounds + adjustment_type', async () => {
      mockResolve({ success: true, parsed: histPayload, redacted: {}, tool: 'get_equity_historicals' });

      await client.getEquityHistoricals(['LAMR'], 'day', '2016-10-28T00:00:00Z');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_equity_historicals', {
        args: {
          symbols: ['LAMR'],
          start_time: '2016-10-28T00:00:00Z',
          interval: 'day',
          bounds: 'regular',
          adjustment_type: 'split',
        },
      });
    });

    it('passes end_time through when provided', async () => {
      mockResolve({ success: true, parsed: histPayload, redacted: {}, tool: 'get_equity_historicals' });

      await client.getEquityHistoricals(['A', 'B'], 'week', '2016-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

      expect(mcp.executeTool).toHaveBeenCalledWith(
        'get_equity_historicals',
        expect.objectContaining({ args: expect.objectContaining({ end_time: '2026-01-01T00:00:00Z' }) }),
      );
    });

    it('returns the parsed data.results payload — bars preserved incl. interpolated', async () => {
      mockResolve({ success: true, parsed: histPayload, redacted: {}, tool: 'get_equity_historicals' });

      const out = await client.getEquityHistoricals(['LAMR'], 'day', '2016-10-28T00:00:00Z');

      expect(out.data.results).toHaveLength(1);
      expect(out.data.results[0].symbol).toBe('LAMR');
      expect(out.data.results[0].bars).toHaveLength(2);
      expect(out.data.results[0].bars[1].interpolated).toBe(true);
      expect(out.guide).toBe('usage notes');
    });

    it('throws RobinhoodMcpError when the tool call fails', async () => {
      mockFailure('upstream down');

      await expect(
        client.getEquityHistoricals(['LAMR'], 'day', '2016-10-28T00:00:00Z'),
      ).rejects.toThrow('upstream down');
    });

    it('throws when the payload is missing data.results', async () => {
      mockResolve({ success: true, parsed: { data: {} }, redacted: {}, tool: 'get_equity_historicals' });

      await expect(
        client.getEquityHistoricals(['LAMR'], 'day', '2016-10-28T00:00:00Z'),
      ).rejects.toThrow(RobinhoodMcpError);
    });
  });

  // ===========================================================================
  // getEarningsResults (#1797 — IV metrics UI earnings markers)
  // ===========================================================================

  describe('getEarningsResults (#1797)', () => {
    it('calls get_earnings_results with {symbol} and maps the results array', async () => {
      mockResolve({
        success: true,
        parsed: {
          data: {
            results: [
              {
                symbol: 'NFLX',
                year: 2025,
                quarter: 1,
                eps: { estimate: '0.572000', actual: '0.661000' },
                report: { date: '2025-04-17', timing: 'pm', verified: true },
              },
              {
                symbol: 'NFLX',
                year: 2025,
                quarter: 4,
                eps: { estimate: '0.900000', actual: null },
                report: { date: '2025-10-16', timing: 'am', verified: false },
              },
            ],
          },
        },
        redacted: {},
        tool: 'get_earnings_results',
      });

      const rows = await client.getEarningsResults('NFLX');

      expect(mcp.executeTool).toHaveBeenCalledWith('get_earnings_results', {
        args: { symbol: 'NFLX' },
      });
      expect(rows).toEqual([
        {
          symbol: 'NFLX',
          year: 2025,
          quarter: 1,
          eps: { estimate: 0.572, actual: 0.661 },
          report: { date: '2025-04-17', timing: 'pm', verified: true },
        },
        {
          symbol: 'NFLX',
          year: 2025,
          quarter: 4,
          eps: { estimate: 0.9, actual: null },
          report: { date: '2025-10-16', timing: 'am', verified: false },
        },
      ]);
    });

    it('returns [] when data.results is absent — a symbol with no earnings is not an error', async () => {
      mockResolve({ success: true, parsed: { data: {} }, redacted: {}, tool: 'get_earnings_results' });

      await expect(client.getEarningsResults('ZZZT')).resolves.toEqual([]);
    });

    it('throws RobinhoodMcpError on transport failure', async () => {
      mockFailure('upstream down');

      await expect(client.getEarningsResults('NFLX')).rejects.toThrow('upstream down');
    });

    it('throws RobinhoodMcpError on an MCP envelope toolError', async () => {
      mockResolve({
        success: true,
        toolError: 'symbol not found',
        parsed: {},
        redacted: {},
        tool: 'get_earnings_results',
      });

      await expect(client.getEarningsResults('NFLX')).rejects.toThrow('symbol not found');
    });

    it('skips malformed rows with a warn — a marker needs a real date and known timing', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockResolve({
        success: true,
        parsed: {
          data: {
            results: [
              // Missing report.date — cannot place the marker.
              { symbol: 'NFLX', year: 2025, quarter: 2, report: { timing: 'pm' } },
              // Unrecognized timing — placement would land on the wrong bar.
              {
                symbol: 'NFLX', year: 2025, quarter: 3,
                report: { date: '2025-07-17', timing: 'midday' },
              },
              // Missing year/quarter stay null — label data, not fabricated 0.
              {
                symbol: 'NFLX',
                report: { date: '2025-10-16', timing: 'am', verified: false },
              },
            ],
          },
        },
        redacted: {},
        tool: 'get_earnings_results',
      });

      const rows = await client.getEarningsResults('NFLX');

      expect(rows).toEqual([
        {
          symbol: 'NFLX',
          year: null,
          quarter: null,
          eps: { estimate: null, actual: null },
          report: { date: '2025-10-16', timing: 'am', verified: false },
        },
      ]);
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('missing report.date'));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("unrecognized report.timing 'midday'"));
      warn.mockRestore();
    });
  });
});
