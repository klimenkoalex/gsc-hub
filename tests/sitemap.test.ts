import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractLocs, fetchSitemapUrls, isSitemapIndex } from '../src/lib/server/sitemap';

afterEach(() => vi.unstubAllGlobals());

describe('sitemap', () => {
  it('extractLocs pulls all <loc> values, trimming whitespace', () => {
    const xml = `<?xml version="1.0"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://a.com/</loc></url>
        <url><loc>  https://a.com/post-1  </loc><lastmod>2026-04-01</lastmod></url>
        <url><loc>https://a.com/post-2</loc></url>
      </urlset>`;
    expect(extractLocs(xml)).toEqual([
      'https://a.com/',
      'https://a.com/post-1',
      'https://a.com/post-2'
    ]);
  });

  it('isSitemapIndex detects index documents', () => {
    expect(isSitemapIndex('<?xml ?><sitemapindex xmlns="..."></sitemapindex>')).toBe(true);
    expect(isSitemapIndex('<urlset></urlset>')).toBe(false);
  });

  it('collects pages from every sitemap-index child until the limit', async () => {
    const docs: Record<string, string> = {
      'https://example.com/sitemap-index.xml': `
        <sitemapindex>
          <sitemap><loc>https://example.com/posts.xml</loc></sitemap>
          <sitemap><loc>https://example.com/pages.xml</loc></sitemap>
        </sitemapindex>`,
      'https://example.com/posts.xml': '<urlset><url><loc>https://example.com/post</loc></url></urlset>',
      'https://example.com/pages.xml': '<urlset><url><loc>https://example.com/about</loc></url></urlset>'
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => new Response(docs[input.toString()] ?? '', {
      status: docs[input.toString()] ? 200 : 404
    })));

    await expect(fetchSitemapUrls('https://example.com/sitemap-index.xml', 10)).resolves.toEqual([
      'https://example.com/post',
      'https://example.com/about'
    ]);
  });

  it('returns no URLs for an empty sitemap index', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<sitemapindex></sitemapindex>')));

    await expect(fetchSitemapUrls('https://example.com/sitemap-index.xml', 10)).resolves.toEqual([]);
  });

  it('honors the limit across sitemap-index children', async () => {
    const docs: Record<string, string> = {
      'https://example.com/sitemap-index.xml': `
        <sitemapindex>
          <sitemap><loc>https://example.com/posts.xml</loc></sitemap>
          <sitemap><loc>https://example.com/pages.xml</loc></sitemap>
        </sitemapindex>`,
      'https://example.com/posts.xml': '<urlset><url><loc>https://example.com/post</loc></url></urlset>',
      'https://example.com/pages.xml': '<urlset><url><loc>https://example.com/about</loc></url></urlset>'
    };
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => new Response(docs[input.toString()] ?? '', {
      status: docs[input.toString()] ? 200 : 404
    })));

    await expect(fetchSitemapUrls('https://example.com/sitemap-index.xml', 1)).resolves.toEqual([
      'https://example.com/post'
    ]);
  });

  it('returns URLs from a non-index sitemap', async () => {
    const fetchMock = vi.fn(async () => new Response(
      '<urlset><url><loc>https://example.com/only-page</loc></url></urlset>'
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchSitemapUrls('https://example.com/sitemap.xml', 10)).resolves.toEqual([
      'https://example.com/only-page'
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
