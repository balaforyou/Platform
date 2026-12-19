import { describe, expect, it } from 'vitest';
import { validateCourtName } from './courtNames';

const sibs = [
  { id: 'a', name: 'Court 1' },
  { id: 'b', name: 'Court 2' },
];

describe('validateCourtName', () => {
  it('accepts a new name and the court\'s own current name', () => {
    expect(validateCourtName('Center Court', 'a', sibs)).toBeNull();
    expect(validateCourtName('Court 1', 'a', sibs)).toBeNull();
  });
  it('rejects blank and over-long names', () => {
    expect(validateCourtName('   ', 'a', sibs)).toMatch(/Enter a court name/);
    expect(validateCourtName('x'.repeat(61), 'a', sibs)).toMatch(/60 characters/);
    expect(validateCourtName(' ' + 'x'.repeat(60) + ' ', 'a', sibs)).toBeNull();
  });
  it('rejects another court\'s name ignoring case and surrounding spaces', () => {
    expect(validateCourtName(' court 2 ', 'a', sibs)).toMatch(/already has that name/);
  });
});
