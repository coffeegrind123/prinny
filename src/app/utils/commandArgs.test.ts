import { describe, expect, it } from 'vitest';
import { parseJumpDate, parseMsgArgs, parseVerifyArgs } from './commandArgs';

describe('parseJumpDate', () => {
  it('reads YYYY-MM-DD as local midnight, like the Jump to Time dialog', () => {
    expect(parseJumpDate('2026-12-19')).toBe(new Date(2026, 11, 19).getTime());
    expect(parseJumpDate('  2024-02-29 ')).toBe(new Date(2024, 1, 29).getTime());
  });

  it('refuses dates that do not exist instead of rolling them over', () => {
    expect(parseJumpDate('2026-02-31')).toBeUndefined();
    expect(parseJumpDate('2025-02-29')).toBeUndefined();
    expect(parseJumpDate('2026-13-01')).toBeUndefined();
    expect(parseJumpDate('2026-00-10')).toBeUndefined();
  });

  it('takes a date with a time as Date.parse reads it', () => {
    expect(parseJumpDate('2026-12-19T14:30')).toBe(Date.parse('2026-12-19T14:30'));
    expect(parseJumpDate('2026-12-19T14:30:00Z')).toBe(Date.UTC(2026, 11, 19, 14, 30));
  });

  it('refuses empty and unreadable input', () => {
    expect(parseJumpDate('')).toBeUndefined();
    expect(parseJumpDate('   ')).toBeUndefined();
    expect(parseJumpDate('yesterday')).toBeUndefined();
  });
});

describe('parseMsgArgs', () => {
  it('splits the user id from the message', () => {
    expect(parseMsgArgs('@bob:example.org hello there')).toEqual({
      userId: '@bob:example.org',
      message: 'hello there',
    });
  });

  it('keeps the message as typed, line breaks included', () => {
    expect(parseMsgArgs('@bob:example.org line one\n  line two')).toEqual({
      userId: '@bob:example.org',
      message: 'line one\n  line two',
    });
  });

  it('allows a user id with no message', () => {
    expect(parseMsgArgs('  @bob:example.org  ')).toEqual({
      userId: '@bob:example.org',
      message: '',
    });
  });

  it('gives an empty user id for empty input', () => {
    expect(parseMsgArgs('')).toEqual({ userId: '', message: '' });
  });
});

describe('parseVerifyArgs', () => {
  it('reads a device id and a fingerprint', () => {
    expect(parseVerifyArgs('ABCDEFGHIJ q9gK0kGbTRVf8nFu')).toEqual({
      deviceId: 'ABCDEFGHIJ',
      fingerprint: 'q9gK0kGbTRVf8nFu',
    });
  });

  it("drops the spaces of Element's grouped fingerprint display", () => {
    expect(parseVerifyArgs('ABCDEFGHIJ q9gK 0kGb TRVf 8nFu')).toEqual({
      deviceId: 'ABCDEFGHIJ',
      fingerprint: 'q9gK0kGbTRVf8nFu',
    });
  });

  it('refuses a device id alone', () => {
    expect(parseVerifyArgs('ABCDEFGHIJ')).toBeUndefined();
    expect(parseVerifyArgs('ABCDEFGHIJ   ')).toBeUndefined();
    expect(parseVerifyArgs('')).toBeUndefined();
  });
});
