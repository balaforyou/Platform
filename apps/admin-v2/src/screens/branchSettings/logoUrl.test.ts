import { describe, expect, it } from 'vitest';
import { logoInputError } from './logoUrl';

describe('logoInputError', () => {
  it('accepts an https URL, a site path, and empty (remove)', () => {
    expect(logoInputError('https://cdn.example.com/logo.png')).toBeNull();
    expect(logoInputError('/tenants/csc/logo-1.png')).toBeNull();
    expect(logoInputError('   ')).toBeNull();
  });
  it('refuses http, javascript:, data:, protocol-relative, relative and spaced values', () => {
    for (const bad of ['http://x.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', '//evil.com/a.png', 'logo.png', '/a b.png', 'https://']) {
      expect(logoInputError(bad), bad).not.toBeNull();
    }
  });
  it('refuses over-long values', () => {
    expect(logoInputError('/' + 'a'.repeat(500))).toMatch(/500/);
  });
});
