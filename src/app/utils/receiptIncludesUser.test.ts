import { describe, expect, it } from 'vitest';
import { MatrixEvent } from 'matrix-js-sdk';
import { receiptIncludesUser } from './room';

const receipt = (content: Record<string, unknown>) =>
  new MatrixEvent({ type: 'm.receipt', content });

describe('receiptIncludesUser', () => {
  it('finds the user in a public or private receipt', () => {
    expect(
      receiptIncludesUser(receipt({ $e: { 'm.read': { '@me:x.org': { ts: 1 } } } }), '@me:x.org'),
    ).toBe(true);
    expect(
      receiptIncludesUser(
        receipt({ $e: { 'm.read.private': { '@me:x.org': { ts: 1 } } } }),
        '@me:x.org',
      ),
    ).toBe(true);
  });

  it("ignores other people's receipts", () => {
    expect(
      receiptIncludesUser(receipt({ $e: { 'm.read': { '@bob:x.org': { ts: 1 } } } }), '@me:x.org'),
    ).toBe(false);
  });

  it('ignores malformed content', () => {
    expect(receiptIncludesUser(receipt({ $e: 'x' }), '@me:x.org')).toBe(false);
    expect(receiptIncludesUser(receipt({ $e: { 'm.read': null } }), '@me:x.org')).toBe(false);
  });
});
