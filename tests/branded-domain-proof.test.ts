import { describe, expect, it } from 'vitest';
import { defaultBrandFromDomain } from '../src/lib/server/branded';

describe('default brand derivation proof', () => {
  it('uses the registrable label for a simple public suffix', () => {
    expect(defaultBrandFromDomain('https://example.com/')).toBe('example');
  });

  it('uses the registrable label for a multi-level public suffix', () => {
    expect(defaultBrandFromDomain('https://example.co.uk/')).toBe('example');
  });
});
