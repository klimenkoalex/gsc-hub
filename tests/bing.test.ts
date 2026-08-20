import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('getBing', () => {
  it('keeps healthy sites and reports a per-site traffic failure', async () => {
    vi.doMock('$env/dynamic/private', () => ({ env: { BING_API_KEY: 'test-key' } }));
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = new URL(input.toString());
      const method = url.pathname.split('/').at(-1);
      const siteUrl = url.searchParams.get('siteUrl');

      if (method === 'GetUserSites') {
        return new Response(JSON.stringify({ d: [{ Url: 'https://broken.example/' }, { Url: 'https://healthy.example/' }] }));
      }
      if (method === 'GetRankAndTrafficStats' && siteUrl === 'https://broken.example/') {
        return new Response('upstream failure', { status: 500 });
      }
      if (method === 'GetRankAndTrafficStats') {
        return new Response(JSON.stringify({ d: [{ Clicks: 7, Impressions: 70 }] }));
      }
      if (method === 'GetQueryStats' && siteUrl === 'https://broken.example/') {
        return new Response('query upstream failure', { status: 500 });
      }
      if (method === 'GetQueryStats') return new Response(JSON.stringify({ d: [] }));
      throw new Error(`Unexpected Bing method: ${method}`);
    }));

    const { getBing } = await import('../src/lib/server/bing');
    const result = await getBing();

    expect(result.traffic.get('healthy.example')).toEqual({ clicks: 7, impressions: 70 });
    expect(result.traffic.has('broken.example')).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ host: 'broken.example', operation: 'traffic', reason: expect.stringContaining('500') }),
      expect.objectContaining({ host: 'broken.example', operation: 'queries', reason: expect.stringContaining('500') })
    ]));
  });

  it('reports a failure to list Bing sites instead of silently returning no data', async () => {
    vi.doMock('$env/dynamic/private', () => ({ env: { BING_API_KEY: 'test-key' } }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unauthorized', { status: 401 })));

    const { getBing } = await import('../src/lib/server/bing');

    await expect(getBing()).resolves.toMatchObject({
      traffic: expect.any(Map),
      queries: [],
      errors: [expect.objectContaining({ host: 'all sites', operation: 'sites', reason: expect.stringContaining('401') })]
    });
  });

  it('treats an empty Bing site list as an empty successful response', async () => {
    vi.doMock('$env/dynamic/private', () => ({ env: { BING_API_KEY: 'test-key' } }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ d: null }))));

    const { getBing } = await import('../src/lib/server/bing');

    await expect(getBing()).resolves.toMatchObject({
      traffic: expect.any(Map),
      queries: [],
      errors: []
    });
  });
});
