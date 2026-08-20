import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from '../src/lib/server/db';
import { upsertAccount } from '../src/lib/server/accounts';
import { fetchDailyBreakdown, type SearchAnalyticsBody } from '../src/lib/server/google';

const FIXED_NOW = new Date('2026-08-20T12:00:00Z');
const SITE_URL = 'https://example.test/';

describe('dashboard date-window proof', () => {
  let directory: string;
  let database: Db;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
    directory = mkdtempSync(join(tmpdir(), 'gsc-dates-proof-'));
    database = openDb(join(directory, 'test.db'));
    upsertAccount(database, {
      id: 'account-1',
      email: 'owner@example.test',
      access_token: 'token',
      refresh_token: 'refresh',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      scope: 'scope'
    });
  });

  afterEach(() => {
    database.close();
    rmSync(directory, { recursive: true, force: true });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('requests two adjacent seven-day inclusive periods', async () => {
    const requests: SearchAnalyticsBody[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = String(input);
      if (url.endsWith('/sites')) {
        return new Response(JSON.stringify({
          siteEntry: [{ siteUrl: SITE_URL, permissionLevel: 'siteOwner' }]
        }), { status: 200 });
      }
      requests.push(JSON.parse(String(init?.body)) as SearchAnalyticsBody);
      return new Response(JSON.stringify({ rows: [] }), { status: 200 });
    }));

    await fetchDailyBreakdown(database, 7);

    expect(requests).toHaveLength(2);
    expect(requests.map(({ startDate, endDate }) => ({ startDate, endDate }))).toEqual([
      { startDate: '2026-08-14', endDate: '2026-08-20' },
      { startDate: '2026-08-07', endDate: '2026-08-13' }
    ]);
  });
});
