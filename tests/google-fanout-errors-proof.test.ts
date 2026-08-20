import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, type Db } from '../src/lib/server/db';
import { upsertAccount } from '../src/lib/server/accounts';
import { fetchPerSiteQueries } from '../src/lib/server/google';

const SITES_URL_SUFFIX = '/sites';
const HEALTHY_SITE = 'https://healthy.example/';
const FAILED_SITE = 'https://failed.example/';

function sitesResponse(): Response {
  return new Response(JSON.stringify({
    siteEntry: [
      { siteUrl: HEALTHY_SITE, permissionLevel: 'siteOwner' },
      { siteUrl: FAILED_SITE, permissionLevel: 'siteOwner' }
    ]
  }), { status: 200 });
}

function analyticsResponse(query: string): Response {
  return new Response(JSON.stringify({
    rows: [{
      keys: [query, 'https://example.test/page', 'usa'],
      clicks: 1,
      impressions: 10,
      ctr: 0.1,
      position: 2
    }]
  }), { status: 200 });
}

describe('per-site fan-out error proof', () => {
  let directory: string;
  let database: Db;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'gsc-fanout-proof-'));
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
    vi.unstubAllGlobals();
  });

  it('returns both sites when both analytics requests succeed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = String(input);
      if (url.endsWith(SITES_URL_SUFFIX)) return sitesResponse();
      return analyticsResponse(url.includes(encodeURIComponent(HEALTHY_SITE)) ? 'healthy' : 'other');
    }));

    const result = await fetchPerSiteQueries(database, 7);

    expect(result.entries).toHaveLength(2);
    expect(result.errors).toEqual([]);
  });

  it('reports a failed site instead of silently returning a partial result', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = String(input);
      if (url.endsWith(SITES_URL_SUFFIX)) return sitesResponse();
      if (url.includes(encodeURIComponent(FAILED_SITE))) {
        return new Response('temporary Google failure', { status: 500 });
      }
      return analyticsResponse('healthy');
    }));

    const result = await fetchPerSiteQueries(database, 7);

    expect(result.entries).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ accountId: 'account-1' });
  });
});
